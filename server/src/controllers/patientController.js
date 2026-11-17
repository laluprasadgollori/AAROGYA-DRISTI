import { createHash } from 'node:crypto';
import mongoose from 'mongoose';
import {
  Appointment,
  ClinicalReview,
  Consultation,
  DoctorProfile,
  HealthContent,
  Hospital,
  Investigation,
  LearningProgress,
  MedicineReminder,
  Notification,
  Patient,
  Prescription,
  Referral,
  ReminderLog,
  Report,
  Screening,
  User,
} from '../models/index.js';
import { writeAuditLog } from '../services/auditService.js';
import { getAvailableDoctorSlots, getIndiaDateString } from '../services/appointmentSlots.js';
import {
  acquireAppointmentScheduleLock,
  ensureAppointmentScheduleLocks,
} from '../services/appointmentScheduleLock.js';
import { explainReportTerms } from '../services/aiExplanationService.js';
import {
  encryptAndStoreReport,
  readEncryptedReport,
  removeEncryptedReport,
} from '../services/reportStorageService.js';
import { createPatientDuplicateHash } from '../models/Patient.js';
import {
  createReportDownloadToken,
  verifyReportDownloadToken,
} from '../utils/reportDownloadToken.js';
import { HttpError } from '../utils/httpError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { decryptData, encryptData } from '../services/encryptedDataService.js';
import { createPatientPhotoToken, verifyPatientPhotoToken } from '../utils/patientPhotoToken.js';

const notFound = (message = 'The requested record was not found.') =>
  new HttpError(404, message, 'NOT_FOUND');

async function getOwnPatient(user, _req) {
  const patient = await Patient.findOne({ userRef: user._id });
  if (!patient) throw notFound('Your patient profile is not available. Contact support.');
  return patient;
}

function emitAudit(req, action, resourceType, resourceId, metadata) {
  return writeAuditLog({ req, actor: req.user, action, resourceType, resourceId, metadata });
}

function safePatient(patient) {
  const result = patient.toObject();
  for (const field of ['allergies', 'medicalHistory']) {
    if (result[field]?.split('.').length === 3) result[field] = decryptData(result[field]);
  }
  delete result.duplicateDetectionHash;
  delete result.aadhaarLast4;
  delete result.hospitalRef;
  delete result.userRef;
  delete result.createdBy;
  delete result.__v;
  return result;
}

export const getPatientProfile = asyncHandler(async (req, res) => {
  const patient = await Patient.findOne({ userRef: req.user._id }).select('+profilePhotoObjectKey');
  if (!patient) throw notFound('Your patient profile is not available. Contact support.');
  const account = await User.findById(req.user._id).select('email').lean();
  await emitAudit(req, 'read', 'Patient', patient._id);
  res.json({ patient: presentOwnPatient(patient, req.user, account?.email) });
});

export const updatePatientProfile = asyncHandler(async (req, res) => {
  const patient = await Patient.findOne({ userRef: req.user._id }).select('+profilePhotoObjectKey');
  if (!patient) throw notFound('Your patient profile is not available. Contact support.');
  const updates = req.body;
  const persistedUpdates = { ...updates };
  for (const field of ['allergies', 'medicalHistory']) {
    if (typeof persistedUpdates[field] === 'string') {
      persistedUpdates[field] = persistedUpdates[field]
        ? encryptData(persistedUpdates[field])
        : undefined;
    }
  }
  Object.assign(patient, persistedUpdates);
  if (updates.name !== undefined) req.user.name = updates.name;
  if (updates.phone !== undefined) req.user.phone = updates.phone;
  if (updates.name !== undefined || updates.phone !== undefined) await req.user.save();
  if (['name', 'dob', 'age', 'village', 'phone'].some((key) => key in updates)) {
    patient.duplicateDetectionHash = createPatientDuplicateHash(patient);
  }
  await patient.save();
  await emitAudit(req, 'update', 'Patient', patient._id);
  const account = await User.findById(req.user._id).select('email').lean();
  res.json({ patient: presentOwnPatient(patient, req.user, account?.email) });
});

export const getPatientDashboard = asyncHandler(async (req, res) => {
  const patient = await Patient.findOne({ userRef: req.user._id }).select('+profilePhotoObjectKey');
  if (!patient) throw notFound('Your patient profile is not available. Contact support.');

  const [account, appointments, reminders, notifications] = await Promise.all([
    User.findById(req.user._id).select('email').lean(),
    Appointment.find({ patientRef: patient._id })
      .populate({ path: 'hospitalRef', select: 'name phone address' })
      .populate({ path: 'doctorRef', select: 'name' })
      .sort({ startsAt: -1 })
      .limit(50)
      .lean(),
    MedicineReminder.find({ patientRef: patient._id, isActive: true })
      .sort({ startsAt: -1 })
      .limit(50)
      .lean(),
    Notification.find({ userRef: req.user._id }).sort({ createdAt: -1 }).limit(10).lean(),
  ]);
  const upcomingAppointment = appointments.find(
    (appointment) =>
      ['requested', 'scheduled'].includes(appointment.status) &&
      new Date(appointment.startsAt) >= new Date(),
  );
  await emitAudit(req, 'read', 'PatientDashboard', patient._id, {
    recordsCount: appointments.length + reminders.length + notifications.length + 1,
  });
  res.json({
    patient: presentOwnPatient(patient, req.user, account?.email),
    overview: {
      appointmentsCount: appointments.length,
      activeRemindersCount: reminders.length,
      unreadNotificationsCount: notifications.filter((item) => !item.readAt).length,
      upcomingAppointment,
      recentNotifications: notifications,
    },
  });
});

export const listPatientMedicalRecords = asyncHandler(async (req, res) => {
  const patient = await getOwnPatient(req.user, req);
  const [reports, investigations, reviews, consultations] = await Promise.all([
    Report.find({ patientRef: patient._id }).sort({ createdAt: -1 }).limit(50).lean(),
    Investigation.find({ patientRef: patient._id })
      .select(
        'type details state classification advisedAt reportReceivedAt clinicianReviewedAt nextAction',
      )
      .sort({ advisedAt: -1 })
      .limit(50)
      .lean(),
    ClinicalReview.find({ patientRef: patient._id })
      .select('decision conclusion notes nextSteps signedAt version')
      .sort({ signedAt: -1 })
      .limit(50)
      .lean(),
    Consultation.find({ patientRef: patient._id })
      .select('doctorRef startedAt mode status')
      .populate({ path: 'doctorRef', select: 'name' })
      .sort({ startedAt: -1 })
      .limit(50)
      .lean(),
  ]);
  const records = [
    ...reports.map((report) => ({
      id: String(report._id),
      type: 'report',
      title: report.title,
      occurredAt: report.createdAt,
      mimeType: report.mimeType,
      downloadUrl: presentReport(report, req.user._id).downloadUrl,
    })),
    ...investigations.map((item) => ({
      id: String(item._id),
      type: 'investigation',
      title: item.type,
      occurredAt: item.advisedAt,
      status: item.state,
      classification: item.classification,
      details: item.details,
      nextAction: item.nextAction,
    })),
    ...reviews.map((item) => ({
      id: String(item._id),
      type: 'clinician_review',
      title: item.decision,
      occurredAt: item.signedAt,
      conclusion: item.conclusion,
      notes: item.notes,
      nextSteps: item.nextSteps,
      version: item.version,
    })),
    ...consultations.map((item) => ({
      id: String(item._id),
      type: 'consultation',
      title: item.doctorRef?.name || null,
      occurredAt: item.startedAt,
      status: item.status,
      mode: item.mode,
    })),
  ].sort((first, second) => new Date(second.occurredAt) - new Date(first.occurredAt));
  await emitAudit(req, 'read', 'PatientMedicalRecords', patient._id, {
    recordsCount: records.length,
  });
  res.json({ records });
});

export const listPatientPrescriptions = asyncHandler(async (req, res) => {
  const patient = await getOwnPatient(req.user, req);
  const prescriptions = await Prescription.find({ patientRef: patient._id })
    .sort({ issuedAt: -1 })
    .limit(50)
    .lean();
  await emitAudit(req, 'read', 'Prescription', patient._id, {
    recordsCount: prescriptions.length,
  });
  res.json({ prescriptions });
});

export const uploadPatientPhoto = asyncHandler(async (req, res) => {
  const patient = await Patient.findOne({ userRef: req.user._id }).select('+profilePhotoObjectKey');
  if (!patient) throw notFound('Your patient profile is not available. Contact support.');
  if (!Buffer.isBuffer(req.body) || req.body.length < 1 || req.body.length > 5 * 1024 * 1024) {
    throw new HttpError(400, 'Choose a photo smaller than 5 MB and try again.', 'INVALID_PHOTO');
  }
  const mimeType = req.get('content-type')?.split(';')[0].trim();
  if (
    !['image/jpeg', 'image/png'].includes(mimeType) ||
    !hasExpectedFileSignature(req.body, mimeType)
  ) {
    throw new HttpError(415, 'Choose a valid JPG or PNG photo and try again.', 'INVALID_PHOTO');
  }
  const previousObjectKey = patient.profilePhotoObjectKey;
  patient.profilePhotoObjectKey = await encryptAndStoreReport(req.body);
  patient.profilePhotoMimeType = mimeType;
  patient.profilePhotoSha256 = createHash('sha256').update(req.body).digest('hex');
  await patient.save();
  if (previousObjectKey) {
    await removeEncryptedReport(previousObjectKey).catch((error) =>
      req.log?.error(
        { errorName: error.name },
        'Could not remove replaced encrypted profile photo',
      ),
    );
  }
  await emitAudit(req, 'update', 'PatientProfilePhoto', patient._id);
  res.json({ patient: presentOwnPatient(patient, req.user) });
});

export const getPatientPhoto = asyncHandler(async (req, res) => {
  let claims;
  try {
    claims = verifyPatientPhotoToken(req.query.token);
  } catch {
    throw new HttpError(
      401,
      'This photo link expired. Refresh your profile and try again.',
      'INVALID_PHOTO_LINK',
    );
  }
  if (String(claims.pid) !== req.params.id) {
    throw new HttpError(
      403,
      'This link does not grant access to the requested photo.',
      'PHOTO_LINK_MISMATCH',
    );
  }
  const patient = await Patient.findOne({
    _id: claims.pid,
    userRef: claims.sub,
    profilePhotoObjectKey: { $exists: true },
  }).select('+profilePhotoObjectKey +profilePhotoSha256 profilePhotoMimeType');
  if (!patient) throw notFound('Profile photo not found.');
  const actor = await User.findById(claims.sub).select('_id role');
  if (!actor) throw notFound('The account linked to this photo is unavailable.');
  const contents = await readEncryptedReport(patient.profilePhotoObjectKey);
  if (createHash('sha256').update(contents).digest('hex') !== patient.profilePhotoSha256) {
    throw new HttpError(
      500,
      'The saved profile photo could not be verified. Upload it again or contact support.',
      'PHOTO_INTEGRITY_FAILURE',
    );
  }
  await writeAuditLog({
    req,
    actor,
    action: 'read',
    resourceType: 'PatientProfilePhoto',
    resourceId: patient._id,
  });
  res.set({
    'Content-Type': patient.profilePhotoMimeType,
    'Content-Length': String(contents.length),
    'Content-Disposition': 'inline',
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.send(contents);
});

export const getPatientTimeline = asyncHandler(async (req, res) => {
  const patient = await getOwnPatient(req.user, req);
  const [appointments, screenings, referrals, investigations, reviews] = await Promise.all([
    Appointment.find({ patientRef: patient._id }).select('startsAt status type createdAt').lean(),
    Screening.find({ patientRef: patient._id }).select('screenedAt status createdAt').lean(),
    Referral.find({ patientRef: patient._id }).select('referredAt status urgency').lean(),
    Investigation.find({ patientRef: patient._id }).select('advisedAt state classification').lean(),
    ClinicalReview.find({ patientRef: patient._id })
      .select('decision version signedAt conclusion nextSteps')
      .lean(),
  ]);
  const events = [
    ...appointments.map((item) => ({
      type: 'appointment',
      occurredAt: item.startsAt || item.createdAt,
      status: item.status,
      detail: item.type,
    })),
    ...screenings.map((item) => ({
      type: 'screening',
      occurredAt: item.screenedAt || item.createdAt,
      status: item.status,
    })),
    ...referrals.map((item) => ({
      type: 'referral',
      occurredAt: item.referredAt,
      status: item.status,
      urgency: item.urgency,
    })),
    ...investigations.map((item) => ({
      type: 'investigation',
      occurredAt: item.advisedAt,
      status: item.state,
      classification: item.classification,
    })),
    ...reviews.map((item) => ({
      type: 'clinical_review',
      occurredAt: item.signedAt || item.createdAt,
      status: item.decision,
      version: item.version,
      conclusion: item.conclusion,
      nextSteps: item.nextSteps,
    })),
  ].sort((a, b) => new Date(b.occurredAt) - new Date(a.occurredAt));
  await emitAudit(req, 'read', 'PatientTimeline', patient._id, { recordsCount: events.length });
  res.json({ events });
});

export const listHospitals = asyncHandler(async (req, res) => {
  const filter = { isActive: true };
  if (req.query.city) filter['address.city'] = new RegExp(`^${escapeRegex(req.query.city)}$`, 'i');
  if (req.query.department)
    filter.departments = new RegExp(`^${escapeRegex(req.query.department)}$`, 'i');
  if (req.query.query) filter.$text = { $search: req.query.query };
  const hospitals = await Hospital.find(filter)
    .select(
      'name code type phone contactEmail contactPerson facilities address openingHours departments location isVerified',
    )
    .sort({ name: 1 })
    .limit(50)
    .lean();
  await emitAudit(req, 'read', 'HospitalDirectory', undefined, { recordsCount: hospitals.length });
  res.json({ hospitals });
});

export const getHospital = asyncHandler(async (req, res) => {
  const hospital = await Hospital.findOne({ _id: req.params.id, isActive: true })
    .select(
      'name code type phone contactEmail contactPerson facilities address openingHours departments location isVerified',
    )
    .lean();
  if (!hospital) throw notFound('Hospital not found.');
  await emitAudit(req, 'read', 'Hospital', hospital._id);
  res.json({ hospital });
});

export const listHospitalDoctors = asyncHandler(async (req, res) => {
  const hospital = await Hospital.findOne({ _id: req.params.id, isActive: true })
    .select('_id')
    .lean();
  if (!hospital) throw notFound('Hospital not found.');
  const profiles = await DoctorProfile.find({ hospitalRef: hospital._id, isActive: true })
    .populate({
      path: 'userRef',
      match: { isActive: true, role: 'doctor' },
      select: 'name doctorType',
    })
    .select('userRef doctorType specialities languages department isVerified')
    .lean();
  const doctors = profiles
    .filter((profile) => profile.userRef)
    .map((profile) => ({
      id: profile.userRef._id,
      name: profile.userRef.name,
      doctorType: profile.doctorType,
      specialities: profile.specialities,
      languages: profile.languages,
      department: profile.department,
      isVerified: profile.isVerified,
    }));
  await emitAudit(req, 'read', 'HospitalDoctors', hospital._id, { recordsCount: doctors.length });
  res.json({ doctors });
});

export const getDoctorSlots = asyncHandler(async (req, res) => {
  const profile = await DoctorProfile.findOne({
    userRef: req.params.id,
    isActive: true,
    hospitalRef: { $exists: true },
  }).lean();
  if (
    !profile ||
    !(await User.exists({ _id: profile.userRef, role: 'doctor', isActive: true })) ||
    (req.user.role === 'hospital_admin' &&
      String(profile.hospitalRef) !== String(req.user.hospitalRef)) ||
    (req.user.role === 'doctor' && String(profile.userRef) !== String(req.user._id))
  ) {
    throw notFound('Doctor not found.');
  }

  const slots = await getAvailableDoctorSlots(profile, req.query.date);
  await emitAudit(req, 'read', 'DoctorSlots', profile.userRef, { recordsCount: slots.length });
  res.json({
    timezone: 'Asia/Kolkata',
    slots: slots.map(({ startsAt, localTime }) => ({ startsAt, localTime })),
  });
});

export const createAppointment = asyncHandler(async (req, res) => {
  const patient = await getOwnPatient(req.user, req);
  const doctorProfile = await DoctorProfile.findOne({
    userRef: req.body.doctorId,
    hospitalRef: req.body.hospitalId,
    isActive: true,
  });
  const [doctor, hospital] = await Promise.all([
    User.exists({ _id: req.body.doctorId, role: 'doctor', isActive: true }),
    Hospital.findOne({ _id: req.body.hospitalId, isActive: true }).select('departments'),
  ]);
  if (!doctorProfile || !doctor || !hospital) {
    throw new HttpError(400, 'Choose an active doctor at the selected hospital.', 'INVALID_DOCTOR');
  }
  if (req.body.department && !hospital.departments.includes(req.body.department)) {
    throw new HttpError(
      400,
      'Choose a department listed for the selected hospital.',
      'INVALID_DEPARTMENT',
    );
  }
  const start = new Date(req.body.startsAt);
  if (start <= new Date() || start.getUTCSeconds() !== 0 || start.getUTCMilliseconds() !== 0) {
    throw new HttpError(
      400,
      'Choose an available future appointment slot.',
      'INVALID_APPOINTMENT_SLOT',
    );
  }
  const date = getIndiaDateString(start);
  const lockEnd = new Date(start.getTime() + 4 * 60 * 60 * 1000);
  await ensureAppointmentScheduleLocks(doctorProfile.userRef, start, lockEnd);

  const session = await mongoose.startSession();
  let appointment;
  try {
    await session.withTransaction(
      async () => {
        await acquireAppointmentScheduleLock(doctorProfile.userRef, start, lockEnd, session);
        const availableSlots = await getAvailableDoctorSlots(
          doctorProfile,
          date,
          session,
          undefined,
          req.body.department,
        );
        const selectedSlot = availableSlots.find(
          (slot) => new Date(slot.startsAt).getTime() === start.getTime(),
        );
        if (!selectedSlot) {
          throw new HttpError(
            409,
            'Choose an available slot from the doctor’s current schedule.',
            'SLOT_UNAVAILABLE',
          );
        }
        [appointment] = await Appointment.create(
          [
            {
              patientRef: patient._id,
              doctorRef: req.body.doctorId,
              hospitalRef: req.body.hospitalId,
              department: req.body.department,
              createdBy: req.user._id,
              startsAt: start,
              endsAt: new Date(selectedSlot.endsAt),
              type: req.body.type,
              mode: req.body.mode,
              status: 'requested',
              notes: req.body.notes,
            },
          ],
          { session },
        );
        await writeAuditLog({
          req,
          actor: req.user,
          action: 'create',
          resourceType: 'Appointment',
          resourceId: appointment._id,
          session,
        });
      },
      { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } },
    );
  } catch (error) {
    if (error.code === 11000) {
      throw new HttpError(
        409,
        'That slot was just booked. Choose another available time.',
        'SLOT_UNAVAILABLE',
      );
    }
    if (/Transaction numbers are only allowed|replica set|mongos/i.test(error.message)) {
      throw new HttpError(
        503,
        'Appointment booking needs a database replica set. Contact support or try again later.',
        'BOOKING_UNAVAILABLE',
      );
    }
    throw error;
  } finally {
    await session.endSession();
  }
  res.status(201).json({ appointment });
});

export const listAppointments = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.user.role === 'patient') {
    const patient = await getOwnPatient(req.user, req);
    filter.patientRef = patient._id;
  } else if (req.user.role === 'doctor') {
    filter.doctorRef = req.user._id;
  } else if (req.user.role === 'hospital_admin') {
    filter.hospitalRef = req.user.hospitalRef;
  } else if (req.user.role !== 'super_admin') {
    throw new HttpError(403, 'You cannot view these appointments.', 'FORBIDDEN');
  }
  if (req.query.status) filter.status = req.query.status;
  if (req.query.department) filter.department = req.query.department;
  if (req.query.doctorRef && req.user.role !== 'doctor') filter.doctorRef = req.query.doctorRef;
  if (req.query.from || req.query.to) {
    filter.startsAt = {};
    if (req.query.from) filter.startsAt.$gte = req.query.from;
    if (req.query.to) filter.startsAt.$lte = req.query.to;
  }

  const appointments = await Appointment.find(filter)
    .populate({ path: 'hospitalRef', select: 'name phone address' })
    .populate({ path: 'doctorRef', select: 'name doctorType' })
    .populate({ path: 'patientRef', select: 'name patientCode' })
    .sort({ startsAt: -1 })
    .limit(50)
    .lean();
  await emitAudit(req, 'read', 'Appointment', undefined, { recordsCount: appointments.length });
  res.json({ appointments });
});

export const cancelAppointment = asyncHandler(async (req, res) => {
  const patient = await getOwnPatient(req.user, req);
  const appointment = await Appointment.findOneAndUpdate(
    {
      _id: req.params.id,
      patientRef: patient._id,
      status: { $in: ['requested', 'scheduled'] },
      startsAt: { $gt: new Date() },
    },
    { $set: { status: 'cancelled' } },
    { new: true, runValidators: true },
  );
  if (!appointment)
    throw notFound('Upcoming appointment not found. Refresh your appointments and try again.');
  await emitAudit(req, 'update', 'Appointment', appointment._id, {
    reasonCode: 'patient_cancelled',
  });
  res.json({ appointment });
});

export const rescheduleAppointment = asyncHandler(async (req, res) => {
  const patient = await getOwnPatient(req.user, req);
  const appointment = await Appointment.findOne({
    _id: req.params.id,
    patientRef: patient._id,
    status: { $in: ['requested', 'scheduled'] },
    startsAt: { $gt: new Date() },
  });
  if (!appointment)
    throw notFound('Upcoming appointment not found. Refresh your appointments and try again.');
  const start = new Date(req.body.startsAt);
  if (
    Number.isNaN(start.getTime()) ||
    start <= new Date() ||
    start.getUTCSeconds() !== 0 ||
    start.getUTCMilliseconds() !== 0
  ) {
    throw new HttpError(
      400,
      'Choose an available future appointment slot.',
      'INVALID_APPOINTMENT_SLOT',
    );
  }
  const date = getIndiaDateString(start);
  const lockEnd = new Date(start.getTime() + 4 * 60 * 60 * 1000);
  await ensureAppointmentScheduleLocks(appointment.doctorRef, start, lockEnd);
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(
      async () => {
        await acquireAppointmentScheduleLock(appointment.doctorRef, start, lockEnd, session);
        const [profile] = await DoctorProfile.find({
          userRef: appointment.doctorRef,
          hospitalRef: appointment.hospitalRef,
          isActive: true,
        })
          .session(session)
          .limit(1);
        if (!profile) throw notFound('The assigned doctor is no longer available.');
        const availableSlots = await getAvailableDoctorSlots(
          profile,
          date,
          session,
          appointment._id,
          appointment.department,
        );
        const selectedSlot = availableSlots.find(
          (slot) => new Date(slot.startsAt).getTime() === start.getTime(),
        );
        if (!selectedSlot) {
          throw new HttpError(
            409,
            'Choose an available slot from the doctor’s current schedule.',
            'SLOT_UNAVAILABLE',
          );
        }
        appointment.startsAt = start;
        appointment.endsAt = new Date(selectedSlot.endsAt);
        await appointment.save({ session });
        await writeAuditLog({
          req,
          actor: req.user,
          action: 'update',
          resourceType: 'Appointment',
          resourceId: appointment._id,
          reasonCode: 'patient_rescheduled',
          session,
        });
      },
      { writeConcern: { w: 'majority' } },
    );
  } catch (error) {
    if (error.code === 11000)
      throw new HttpError(
        409,
        'That slot was just booked. Choose another available time.',
        'SLOT_UNAVAILABLE',
      );
    if (/Transaction numbers are only allowed|replica set|mongos/i.test(error.message)) {
      throw new HttpError(
        503,
        'Appointment changes need a database replica set. Contact support or try again later.',
        'BOOKING_UNAVAILABLE',
      );
    }
    throw error;
  } finally {
    await session.endSession();
  }
  res.json({ appointment });
});

export const uploadReport = asyncHandler(async (req, res) => {
  const patient = await getOwnPatient(req.user, req);
  if (!Buffer.isBuffer(req.body) || req.body.length < 1 || req.body.length > 10 * 1024 * 1024) {
    throw new HttpError(
      400,
      'Choose a report file smaller than 10 MB and try again.',
      'INVALID_REPORT_FILE',
    );
  }
  const mimeType = req.get('content-type')?.split(';')[0].trim();
  if (!['application/pdf', 'image/jpeg', 'image/png'].includes(mimeType)) {
    throw new HttpError(415, 'Upload a PDF, JPG, or PNG report file.', 'UNSUPPORTED_REPORT_TYPE');
  }
  if (!hasExpectedFileSignature(req.body, mimeType)) {
    throw new HttpError(
      415,
      'The file contents do not match the selected file type. Choose a valid PDF, JPG, or PNG.',
      'INVALID_REPORT_FILE',
    );
  }
  const title = req.get('x-report-title')?.trim();
  const originalName = req.get('x-report-filename')?.trim();
  if (
    !title ||
    title.length > 180 ||
    !originalName ||
    originalName.length > 180 ||
    /[\\/\r\n]/.test(originalName)
  ) {
    throw new HttpError(
      400,
      'Add a short report title and a valid filename, then try again.',
      'INVALID_REPORT_METADATA',
    );
  }
  const objectKey = await encryptAndStoreReport(req.body);
  const session = await mongoose.startSession();
  let report;
  try {
    await session.withTransaction(async () => {
      [report] = await Report.create(
        [
          {
            patientRef: patient._id,
            uploadedBy: req.user._id,
            title,
            originalName,
            mimeType,
            sizeBytes: req.body.length,
            encryptedObjectKey: objectKey,
            sha256: createHash('sha256').update(req.body).digest('hex'),
          },
        ],
        { session },
      );
      await writeAuditLog({
        req,
        actor: req.user,
        action: 'create',
        resourceType: 'Report',
        resourceId: report._id,
        session,
      });
    });
  } catch (error) {
    try {
      await removeEncryptedReport(objectKey);
    } catch (cleanupError) {
      req.log?.error(
        { err: cleanupError, objectKey },
        'Failed to remove report file after upload failure',
      );
    }
    if (/Transaction numbers are only allowed|replica set|mongos/i.test(error.message)) {
      throw new HttpError(
        503,
        'Secure report uploads need a database replica set. Contact support or try again later.',
        'REPORT_UPLOAD_UNAVAILABLE',
      );
    }
    throw error;
  } finally {
    await session.endSession();
  }
  res.status(201).json({ report: presentReport(report, req.user._id) });
});

export const listReports = asyncHandler(async (req, res) => {
  const patient = await getOwnPatient(req.user, req);
  const reports = await Report.find({ patientRef: patient._id }).sort({ createdAt: -1 }).limit(50);
  await emitAudit(req, 'read', 'Report', undefined, { recordsCount: reports.length });
  res.json({ reports: reports.map((report) => presentReport(report, req.user._id)) });
});

export const explainReport = asyncHandler(async (req, res) => {
  const patient = await getOwnPatient(req.user, req);
  const report = await Report.findOne({ _id: req.params.id, patientRef: patient._id }).select(
    '_id',
  );
  if (!report) throw notFound('Report not found.');
  const result = await explainReportTerms(req.body.terms, req.body.language);
  await emitAudit(req, 'read', 'ReportExplanation', report._id, {
    recordsCount: req.body.terms.length,
  });
  res.json(result);
});

export const downloadReport = asyncHandler(async (req, res) => {
  let claims;
  try {
    claims = verifyReportDownloadToken(req.query.token);
  } catch {
    throw new HttpError(
      401,
      'This report link has expired or is invalid. Open your reports and request a new link.',
      'INVALID_DOWNLOAD_LINK',
    );
  }
  if (claims.rid !== req.params.id) {
    throw new HttpError(
      403,
      'This link does not grant access to the requested report.',
      'DOWNLOAD_LINK_MISMATCH',
    );
  }
  const report = await Report.findOne({ _id: claims.rid, patientRef: { $exists: true } }).select(
    '+encryptedObjectKey +sha256',
  );
  if (!report || String(report.uploadedBy) !== claims.sub) throw notFound('Report not found.');
  const contents = await readEncryptedReport(report.encryptedObjectKey);
  if (createHash('sha256').update(contents).digest('hex') !== report.sha256) {
    throw new HttpError(
      500,
      'The saved report could not be verified. Contact support before trying again.',
      'REPORT_INTEGRITY_FAILURE',
    );
  }
  const actor = await User.findById(claims.sub).select('_id role');
  if (!actor) throw notFound('The account linked to this report is no longer available.');
  await writeAuditLog({
    req,
    actor,
    action: 'export',
    resourceType: 'Report',
    resourceId: report._id,
    metadata: { exportFormat: report.mimeType },
  });
  res.set({
    'Content-Type': report.mimeType,
    'Content-Length': String(contents.length),
    'Content-Disposition': `attachment; filename="${encodeURIComponent(report.originalName)}"`,
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.send(contents);
});

export const createReminder = asyncHandler(async (req, res) => {
  const patient = await getOwnPatient(req.user, req);
  const reminder = await MedicineReminder.create({
    ...req.body,
    patientRef: patient._id,
    createdBy: req.user._id,
  });
  await emitAudit(req, 'create', 'MedicineReminder', reminder._id);
  res.status(201).json({ reminder });
});

export const listReminders = asyncHandler(async (req, res) => {
  const patient = await getOwnPatient(req.user, req);
  const reminders = await MedicineReminder.find({ patientRef: patient._id })
    .sort({ startsAt: -1 })
    .lean();
  const history = await ReminderLog.find({ patientRef: patient._id })
    .sort({ recordedAt: -1 })
    .limit(50)
    .lean();
  await emitAudit(req, 'read', 'MedicineReminder', undefined, {
    recordsCount: reminders.length + history.length,
  });
  res.json({ reminders, history });
});

export const updateReminder = asyncHandler(async (req, res) => {
  const patient = await getOwnPatient(req.user, req);
  const reminder = await MedicineReminder.findOneAndUpdate(
    { _id: req.params.id, patientRef: patient._id },
    { $set: req.body },
    { new: true, runValidators: true },
  );
  if (!reminder) throw notFound('Reminder not found.');
  await emitAudit(req, 'update', 'MedicineReminder', reminder._id);
  res.json({ reminder });
});

export const deleteReminder = asyncHandler(async (req, res) => {
  const patient = await getOwnPatient(req.user, req);
  const reminder = await MedicineReminder.findOneAndUpdate(
    { _id: req.params.id, patientRef: patient._id, isActive: true },
    { $set: { isActive: false } },
    { new: true },
  );
  if (!reminder) throw notFound('Active reminder not found.');
  await emitAudit(req, 'update', 'MedicineReminder', reminder._id, {
    reasonCode: 'patient_deactivated',
  });
  res.json({ reminder });
});

export const recordReminderStatus = asyncHandler(async (req, res) => {
  const patient = await getOwnPatient(req.user, req);
  const reminder = await MedicineReminder.findOne({ _id: req.params.id, patientRef: patient._id });
  if (!reminder) throw notFound('Reminder not found.');
  const log = await ReminderLog.create({
    patientRef: patient._id,
    reminderRef: reminder._id,
    scheduledFor: req.body.scheduledFor,
    status: req.body.status,
  });
  await emitAudit(req, 'create', 'ReminderLog', log._id);
  res.status(201).json({ log });
});

function departmentContentFilter(department) {
  if (!department) return {};
  const match = new RegExp(`^${escapeRegex(department)}$`, 'i');
  return {
    $or: [{ department: match }, { department: null }, { department: { $exists: false } }],
  };
}

function educationContentQuery(query) {
  return {
    status: 'published',
    language: query.language,
    ...(query.topic ? { category: query.topic } : {}),
    ...departmentContentFilter(query.department),
  };
}

export const listDepartments = asyncHandler(async (req, res) => {
  const [hospitalDepartments, contentDepartments] = await Promise.all([
    Hospital.distinct('departments', {
      isActive: true,
      isVerified: true,
      isSynthetic: { $ne: true },
    }),
    HealthContent.distinct('department', { status: 'published' }),
  ]);
  const departments = [
    ...new Set(
      [...hospitalDepartments, ...contentDepartments]
        .filter((department) => typeof department === 'string' && department.trim())
        .map((department) => department.trim()),
    ),
  ].sort((left, right) => left.localeCompare(right));
  await emitAudit(req, 'read', 'DepartmentDirectory', undefined, {
    recordsCount: departments.length,
  });
  res.json({ departments });
});

export const listHealthContent = asyncHandler(async (req, res) => {
  const items = await HealthContent.find(educationContentQuery(req.query))
    .select('slug language title body mediaUrl captions department category publishedAt')
    .sort({ publishedAt: -1 })
    .limit(50)
    .lean();
  await emitAudit(req, 'read', 'HealthContent', undefined, { recordsCount: items.length });
  res.json({ items });
});

export const listEducationVideos = asyncHandler(async (req, res) => {
  const videos = await HealthContent.find({
    ...educationContentQuery(req.query),
    mediaUrl: { $type: 'string', $ne: '' },
  })
    .select('slug language title body mediaUrl captions department category publishedAt')
    .sort({ publishedAt: -1 })
    .limit(50)
    .lean();
  await emitAudit(req, 'read', 'HealthEducationVideo', undefined, {
    recordsCount: videos.length,
  });
  res.json({ videos });
});

export const listEducationProgress = asyncHandler(async (req, res) => {
  const entries = await LearningProgress.find({ userRef: req.user._id })
    .populate({ path: 'contentRef', match: { status: 'published' }, select: '_id' })
    .sort({ updatedAt: -1 })
    .limit(200)
    .lean();
  const progress = entries
    .filter(({ contentRef }) => contentRef)
    .map(({ contentRef, progressPercent }) => ({
      contentId: String(contentRef._id),
      progressPercent,
    }));
  await emitAudit(req, 'read', 'LearningProgress', undefined, { recordsCount: progress.length });
  res.json({ progress });
});

async function saveContentProgress(req, res, contentId) {
  const item = await HealthContent.findOne({ _id: contentId, status: 'published' }).select('_id');
  if (!item) throw notFound('Education item not found.');
  const update = {
    progressPercent: req.body.progressPercent,
    ...(req.body.progressPercent === 100 ? { completedAt: new Date() } : {}),
  };
  const updateOperation = {
    $set: update,
    $setOnInsert: { startedAt: new Date() },
    ...(req.body.progressPercent < 100 ? { $unset: { completedAt: 1 } } : {}),
  };
  const progress = await LearningProgress.findOneAndUpdate(
    { userRef: req.user._id, contentRef: item._id },
    updateOperation,
    { new: true, upsert: true, runValidators: true },
  );
  await emitAudit(req, 'update', 'LearningProgress', progress._id);
  res.json({ progress });
}

export const updateContentProgress = asyncHandler(async (req, res) => {
  await saveContentProgress(req, res, req.params.id);
});

export const updateEducationProgress = asyncHandler(async (req, res) => {
  await saveContentProgress(req, res, req.body.contentId);
});

export const listNotifications = asyncHandler(async (req, res) => {
  const notifications = await Notification.find({ userRef: req.user._id })
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();
  await emitAudit(req, 'read', 'Notification', undefined, { recordsCount: notifications.length });
  res.json({ notifications });
});

export const markNotificationRead = asyncHandler(async (req, res) => {
  const notification = await Notification.findOneAndUpdate(
    { _id: req.params.id, userRef: req.user._id },
    { $set: { readAt: new Date() } },
    { new: true },
  );
  if (!notification) throw notFound('Notification not found.');
  await emitAudit(req, 'update', 'Notification', notification._id);
  res.json({ notification });
});

function presentOwnPatient(patient, user, email = user.email) {
  const result = safePatient(patient);
  result.email = email;
  result.profilePhotoUrl = patient.profilePhotoObjectKey
    ? `/api/v1/patients/${patient._id}/profile/photo?token=${encodeURIComponent(
        createPatientPhotoToken(user._id, patient._id),
      )}`
    : null;
  return result;
}

function presentReport(report, userId) {
  const token = createReportDownloadToken(userId, report._id);
  return {
    id: report._id,
    title: report.title,
    originalName: report.originalName,
    mimeType: report.mimeType,
    sizeBytes: report.sizeBytes,
    createdAt: report.createdAt,
    downloadUrl: `/api/v1/reports/${report._id}/download?token=${encodeURIComponent(token)}`,
  };
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function hasExpectedFileSignature(contents, mimeType) {
  if (mimeType === 'application/pdf') return contents.subarray(0, 5).toString() === '%PDF-';
  if (mimeType === 'image/jpeg')
    return contents[0] === 0xff && contents[1] === 0xd8 && contents[2] === 0xff;
  return contents
    .subarray(0, 8)
    .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
}
