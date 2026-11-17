import {
  Appointment,
  Consultation,
  Patient,
  SpecialistConsultationNote,
  VideoConsultationSession,
} from '../models/index.js';
import { getVideoProvider } from '../services/videoProviderService.js';
import { writeAuditLog } from '../services/auditService.js';
import { requireActiveConsent } from '../services/consentService.js';
import { requireDoctorAccess } from '../services/doctorAccessService.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { HttpError } from '../utils/httpError.js';

const JOIN_EARLY_MS = 15 * 60 * 1000;
const JOIN_GRACE_MS = 30 * 60 * 1000;

export function isVideoJoinAllowed(appointment, now = new Date()) {
  const startsAt = new Date(appointment.startsAt);
  const endsAt = new Date(appointment.endsAt || startsAt.getTime() + 30 * 60 * 1000);
  return (
    appointment.mode === 'video' &&
    appointment.status === 'scheduled' &&
    now >= new Date(startsAt.getTime() - JOIN_EARLY_MS) &&
    now <= new Date(endsAt.getTime() + JOIN_GRACE_MS)
  );
}

export function isVideoAppointmentParticipant(user, appointment, patientId) {
  const isDoctor = user.role === 'doctor' && String(appointment.doctorRef) === String(user._id);
  const isPatient =
    user.role === 'patient' && patientId && String(patientId) === String(appointment.patientRef);
  return { isDoctor, isPatient, allowed: Boolean(isDoctor || isPatient) };
}

async function getParticipantAppointment(req) {
  const appointment = await Appointment.findById(req.params.id);
  if (!appointment) {
    throw new HttpError(
      404,
      'Appointment not found. Return to your appointment list.',
      'NOT_FOUND',
    );
  }

  let patientId;
  if (req.user.role === 'patient') {
    const patient = await Patient.findOne({ userRef: req.user._id }).select('_id').lean();
    patientId = patient?._id;
  }
  const { allowed, isDoctor } = isVideoAppointmentParticipant(req.user, appointment, patientId);
  if (!allowed) {
    throw new HttpError(
      404,
      'Appointment not found. Return to your appointment list.',
      'NOT_FOUND',
    );
  }
  if (isDoctor) {
    await requireDoctorAccess(req, appointment.patientRef, 'consultations');
  }
  await requireActiveConsent(req, appointment.patientRef, 'data_processing');
  await requireActiveConsent(req, appointment.patientRef, 'teleconsultation');
  return { appointment, participantRole: isDoctor ? 'doctor' : 'patient' };
}

async function getOrCreateSession(appointment) {
  let session = await VideoConsultationSession.findOne({ appointmentRef: appointment._id });
  if (session) return session;

  const roomName = `ad-${appointment._id}`;
  const startsAt = new Date(appointment.startsAt);
  const endsAt = new Date(appointment.endsAt || startsAt.getTime() + 30 * 60 * 1000);
  const provider = getVideoProvider(process.env.VIDEO_PROVIDER || 'daily');
  const room = await provider.createRoom(
    roomName,
    new Date(startsAt.getTime() - JOIN_EARLY_MS),
    new Date(endsAt.getTime() + JOIN_GRACE_MS),
  );

  try {
    session = await VideoConsultationSession.create({
      appointmentRef: appointment._id,
      provider: provider.name || 'daily',
      providerRoomName: room.name,
      providerRoomUrl: room.url,
    });
  } catch (error) {
    if (error.code !== 11000) throw error;
    session = await VideoConsultationSession.findOne({ appointmentRef: appointment._id });
    if (!session) throw error;
  }
  return session;
}

export const listDoctorAppointments = asyncHandler(async (req, res) => {
  const appointments = await Appointment.find({
    doctorRef: req.user._id,
    startsAt: { $gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) },
  })
    .populate({ path: 'hospitalRef', select: 'name' })
    .populate({ path: 'patientRef', select: 'name patientCode' })
    .sort({ startsAt: 1 })
    .limit(50)
    .lean();
  await writeAuditLog({
    req,
    actor: req.user,
    action: 'read',
    resourceType: 'DoctorAppointments',
    metadata: { recordsCount: appointments.length },
  });
  res.json({ appointments });
});

export const getVideoAppointment = asyncHandler(async (req, res) => {
  const { appointment, participantRole } = await getParticipantAppointment(req);
  const session = await VideoConsultationSession.findOne({
    appointmentRef: appointment._id,
  }).select('status consultationRef');
  const consultation = session?.consultationRef
    ? await Consultation.findOne({
        _id: session.consultationRef,
        doctorRef: req.user._id,
      })
        .select('clinicianNotes')
        .lean()
    : null;
  const activeProvider = getVideoProvider(process.env.VIDEO_PROVIDER || 'daily');
  const patient = await Patient.findById(appointment.patientRef)
    .select('name patientCode age village symptoms')
    .lean();
  await writeAuditLog({
    req,
    actor: req.user,
    action: 'read',
    resourceType: 'VideoAppointment',
    resourceId: appointment._id,
  });
  if (consultation) {
    await writeAuditLog({
      req,
      actor: req.user,
      action: 'read',
      resourceType: 'Consultation',
      resourceId: session.consultationRef,
    });
  }
  res.json({
    appointment: {
      id: String(appointment._id),
      startsAt: appointment.startsAt,
      endsAt: appointment.endsAt,
      status: appointment.status,
      mode: appointment.mode,
      canJoin:
        isVideoJoinAllowed(appointment) && !['ending', 'completed'].includes(session?.status),
      visitEnded: ['ending', 'completed'].includes(session?.status),
    },
    participantRole,
    providerAvailable: activeProvider.configured,
    caseSummary: patient
      ? {
          patientCode: patient.patientCode,
          age: patient.age,
          village: patient.village,
          symptoms: patient.symptoms || {},
        }
      : null,
    ...(consultation ? { consultationNotes: consultation.clinicianNotes || '' } : {}),
  });
});

export const confirmDoctorAppointment = asyncHandler(async (req, res) => {
  const appointment = await Appointment.findOneAndUpdate(
    {
      _id: req.params.id,
      doctorRef: req.user._id,
      status: 'requested',
      startsAt: { $gt: new Date() },
    },
    { $set: { status: 'scheduled' } },
    { new: true, runValidators: true },
  );
  if (!appointment) {
    throw new HttpError(
      404,
      'A pending appointment was not found. Refresh the appointment list and try again.',
      'NOT_FOUND',
    );
  }
  await writeAuditLog({
    req,
    actor: req.user,
    action: 'update',
    resourceType: 'Appointment',
    resourceId: appointment._id,
    reasonCode: 'doctor_confirmed',
  });
  res.json({ appointment });
});

export const joinVideoAppointment = asyncHandler(async (req, res) => {
  const { appointment, participantRole } = await getParticipantAppointment(req);
  if (!isVideoJoinAllowed(appointment)) {
    throw new HttpError(
      409,
      'This video visit is not confirmed or is outside its join time. Check the appointment details or contact the clinic.',
      'VIDEO_VISIT_NOT_JOINABLE',
    );
  }

  const session = await getOrCreateSession(appointment);
  if (session.status === 'ending' || session.status === 'completed') {
    throw new HttpError(
      409,
      'This video visit has ended. Contact the clinic if you need help.',
      'VIDEO_VISIT_ENDED',
    );
  }

  const now = new Date();
  const startsAt = new Date(appointment.startsAt);
  const endsAt = new Date(appointment.endsAt || startsAt.getTime() + 30 * 60 * 1000);
  const tokenExpiry = new Date(endsAt.getTime() + JOIN_GRACE_MS);
  const activeProvider = getVideoProvider(
    session.provider || process.env.VIDEO_PROVIDER || 'daily',
  );
  const token = await activeProvider.createMeetingToken({
    roomName: session.providerRoomName,
    displayName: participantRole === 'doctor' ? 'Clinician' : 'Patient',
    userId: req.user._id,
    isDoctor: participantRole === 'doctor',
    notBefore: new Date(startsAt.getTime() - JOIN_EARLY_MS),
    expiresAt: tokenExpiry,
  });

  let consultation;
  try {
    consultation = await Consultation.findOneAndUpdate(
      { appointmentRef: appointment._id, mode: 'video' },
      {
        $setOnInsert: {
          patientRef: appointment.patientRef,
          doctorRef: appointment.doctorRef,
          appointmentRef: appointment._id,
          hospitalRef: appointment.hospitalRef,
          startedAt: now,
          mode: 'video',
          status: 'in_progress',
          isSynthetic: appointment.isSynthetic,
        },
      },
      { new: true, upsert: true, runValidators: true },
    );
  } catch (error) {
    if (error.code !== 11000) throw error;
    consultation = await Consultation.findOne({
      appointmentRef: appointment._id,
      mode: 'video',
    });
    if (!consultation) throw error;
  }

  const participantFilter = {
    _id: session._id,
    'participants.userRef': req.user._id,
  };
  const participantUpdate = {
    $set: {
      'participants.$.consentedAt': now,
      'participants.$.lastJoinedAt': now,
      'participants.$.lastLeftAt': null,
      consultationRef: consultation._id,
      status: 'in_progress',
    },
    $min: { startedAt: now },
  };
  let updateResult = await VideoConsultationSession.updateOne(participantFilter, participantUpdate);
  if (!updateResult.matchedCount) {
    updateResult = await VideoConsultationSession.updateOne(
      { _id: session._id, 'participants.userRef': { $ne: req.user._id } },
      {
        $push: {
          participants: {
            userRef: req.user._id,
            consentedAt: now,
            lastJoinedAt: now,
          },
        },
        $set: { consultationRef: consultation._id, status: 'in_progress' },
        $min: { startedAt: now },
      },
    );
  }
  if (!updateResult.matchedCount) {
    await VideoConsultationSession.updateOne(participantFilter, participantUpdate);
  }
  const activeSession = await VideoConsultationSession.findById(session._id);

  await writeAuditLog({
    req,
    actor: req.user,
    action: 'create',
    resourceType: 'VideoConsultationSession',
    resourceId: activeSession._id,
    reasonCode: 'explicit_video_consent',
    metadata: { appointmentId: String(appointment._id), provider: activeProvider.name },
  });
  res.json({
    session: {
      status: activeSession.status,
      startsAt: activeSession.startedAt,
      expiresAt: tokenExpiry,
    },
    provider: { name: activeProvider.name, url: session.providerRoomUrl },
    token,
    participantRole,
  });
});

export const leaveVideoAppointment = asyncHandler(async (req, res) => {
  const { appointment } = await getParticipantAppointment(req);
  const session = await VideoConsultationSession.findOne({ appointmentRef: appointment._id });
  if (!session) {
    throw new HttpError(
      404,
      'Video visit not found. Return to your appointment list.',
      'NOT_FOUND',
    );
  }
  const participant = session.participants.find(
    (item) => String(item.userRef) === String(req.user._id),
  );
  if (participant) participant.lastLeftAt = new Date();
  await session.save();
  await writeAuditLog({
    req,
    actor: req.user,
    action: 'update',
    resourceType: 'VideoConsultationSession',
    resourceId: session._id,
    reasonCode: 'participant_left',
    metadata: { appointmentId: String(appointment._id) },
  });
  res.json({ status: session.status });
});

export const endVideoAppointment = asyncHandler(async (req, res) => {
  const appointment = await Appointment.findOne({
    _id: req.params.id,
    doctorRef: req.user._id,
    mode: 'video',
  });
  if (!appointment) {
    throw new HttpError(
      404,
      'Video visit not found. Return to your appointment list.',
      'NOT_FOUND',
    );
  }
  const session = await VideoConsultationSession.findOne({ appointmentRef: appointment._id });
  if (!session) {
    throw new HttpError(404, 'An active video visit was not found.', 'NOT_FOUND');
  }
  if (session.status === 'completed') {
    return res.json({ status: session.status, endedAt: session.endedAt });
  }

  if (session.status !== 'ending') {
    const updatedSession = await VideoConsultationSession.findOneAndUpdate(
      { _id: session._id, status: { $in: ['ready', 'in_progress'] } },
      { $set: { status: 'ending' } },
      { new: true, runValidators: true },
    );
    if (!updatedSession) {
      const currentSession = await VideoConsultationSession.findById(session._id);
      if (currentSession?.status === 'completed') {
        return res.json({ status: currentSession.status, endedAt: currentSession.endedAt });
      }
      if (currentSession?.status !== 'ending') {
        throw new HttpError(
          409,
          'The video visit changed state. Refresh and try ending it again.',
          'VIDEO_VISIT_STATE_CHANGED',
        );
      }
    }
  }
  try {
    const activeProvider = getVideoProvider(session.provider || 'daily');
    await activeProvider.deleteRoom(session.providerRoomName);
  } catch {
    // Best-effort cleanup
  }
  const endedAt = new Date();
  await Promise.all([
    session.consultationRef
      ? Consultation.updateOne(
          { _id: session.consultationRef, doctorRef: req.user._id },
          { $set: { status: 'completed', endedAt } },
        )
      : Promise.resolve(),
    Appointment.updateOne(
      { _id: appointment._id, status: 'scheduled' },
      { $set: { status: 'completed' } },
    ),
  ]);
  const completedSession = await VideoConsultationSession.findOneAndUpdate(
    { _id: session._id, status: 'ending' },
    { $set: { status: 'completed', endedAt } },
    { new: true, runValidators: true },
  );
  if (!completedSession) {
    const currentSession = await VideoConsultationSession.findById(session._id);
    if (currentSession?.status === 'completed') {
      return res.json({ status: currentSession.status, endedAt: currentSession.endedAt });
    }
    throw new HttpError(
      409,
      'The video room is closed, but visit status could not be saved. Retry ending the visit.',
      'VIDEO_VISIT_FINALIZATION_FAILED',
    );
  }
  await writeAuditLog({
    req,
    actor: req.user,
    action: 'update',
    resourceType: 'VideoConsultationSession',
    resourceId: completedSession._id,
    reasonCode: 'doctor_ended_visit',
    metadata: { appointmentId: String(appointment._id) },
  });
  res.json({ status: completedSession.status, endedAt });
});

export const saveVideoConsultationNotes = asyncHandler(async (req, res) => {
  const appointment = await Appointment.findOne({
    _id: req.params.id,
    doctorRef: req.user._id,
    mode: 'video',
  });
  if (!appointment) {
    throw new HttpError(
      404,
      'Video visit not found. Return to your appointment list.',
      'NOT_FOUND',
    );
  }
  const session = await VideoConsultationSession.findOne({ appointmentRef: appointment._id });
  if (!session?.consultationRef) {
    throw new HttpError(
      409,
      'Join the video visit before adding clinical notes.',
      'VIDEO_VISIT_NOT_STARTED',
    );
  }
  const consultation = await Consultation.findOne({
    _id: session.consultationRef,
    doctorRef: req.user._id,
  }).select('_id patientRef clinicianNotes isSynthetic');
  if (!consultation) {
    throw new HttpError(404, 'Consultation not found. Refresh and try again.', 'NOT_FOUND');
  }
  await requireDoctorAccess(req, consultation.patientRef, 'consultations');

  if (req.user.doctorType === 'specialist') {
    const specialistNote = await SpecialistConsultationNote.create({
      consultationRef: consultation._id,
      patientRef: consultation.patientRef,
      clinicianRef: req.user._id,
      date: new Date(),
      notes: req.body.notes,
      isSynthetic: consultation.isSynthetic || false,
    });
    await writeAuditLog({
      req,
      actor: req.user,
      action: 'create',
      resourceType: 'SpecialistConsultationNote',
      resourceId: specialistNote._id,
      reasonCode: 'video_visit_notes_saved',
      metadata: {
        appointmentId: String(appointment._id),
        consultationId: String(consultation._id),
      },
    });
    return res.json({
      consultation: { _id: consultation._id },
      specialistNote: { id: specialistNote._id, date: specialistNote.date },
    });
  }

  consultation.clinicianNotes = req.body.notes;
  await consultation.save();
  await writeAuditLog({
    req,
    actor: req.user,
    action: 'update',
    resourceType: 'Consultation',
    resourceId: consultation._id,
    reasonCode: 'video_visit_notes_saved',
    metadata: { appointmentId: String(appointment._id) },
  });
  res.json({ consultation });
});
