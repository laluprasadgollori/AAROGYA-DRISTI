import mongoose from 'mongoose';
import PDFDocument from 'pdfkit';
import {
  AiConfiguration,
  Appointment,
  AuditLog,
  AuthSession,
  DoctorProfile,
  Hospital,
  NavigationTask,
  Patient,
  SlotBlock,
  SlotTemplate,
  User,
} from '../models/index.js';
import { env } from '../config/env.js';
import { adminPermissionMatrix } from '../config/adminPermissions.js';
import { resetSyntheticData, seedSyntheticData } from '../jobs/seedSyntheticData.js';
import { createStaffAccount } from '../services/authService.js';
import { getAvailableDoctorSlots, getIndiaDateString } from '../services/appointmentSlots.js';
import {
  acquireAppointmentScheduleLock,
  ensureAppointmentScheduleLocks,
} from '../services/appointmentScheduleLock.js';
import { getHealthStatus } from '../services/healthService.js';
import { writeAuditLog } from '../services/auditService.js';
import {
  sendNonSensitiveNotification,
  recordSimulatedReminder,
} from '../services/notificationTemplates.js';
import { getRecentSystemErrors } from '../services/systemErrorBuffer.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { HttpError } from '../utils/httpError.js';

function log(req, action, resourceType, resourceId, metadata = {}) {
  return writeAuditLog({
    req,
    actor: req.user,
    action,
    resourceType,
    resourceId,
    metadata,
  });
}

function hospitalId(req) {
  return String(req.user.hospitalRef);
}

function safeUser(user) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    phone: user.phone,
    role: user.role,
    doctorType: user.doctorType,
    hospitalRef: user.hospitalRef ? String(user.hospitalRef) : undefined,
    isActive: user.isActive,
    mfaEnabled: user.mfaEnabled,
    mustChangePassword: user.mustChangePassword,
  };
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function assertDoctorInHospital(doctorRef, targetHospital) {
  if (!doctorRef) return;
  const doctor = await User.findOne({
    _id: doctorRef,
    role: 'doctor',
    isActive: true,
    hospitalRef: targetHospital,
  }).select('_id');
  if (!doctor) {
    throw new HttpError(
      400,
      'Choose an active doctor at your hospital.',
      'INVALID_HOSPITAL_DOCTOR',
    );
  }
}

export const getHospitalProfile = asyncHandler(async (req, res) => {
  const hospital = await Hospital.findOne({ _id: hospitalId(req), isActive: true }).lean();
  if (!hospital) throw new HttpError(404, 'Your hospital profile is unavailable.', 'NOT_FOUND');
  await log(req, 'read', 'Hospital', hospital._id, { hospitalId: String(hospital._id) });
  res.json({ hospital });
});

export const updateHospitalProfile = asyncHandler(async (req, res) => {
  const hospital = await Hospital.findOneAndUpdate(
    { _id: hospitalId(req), isActive: true },
    { $set: req.body },
    { new: true, runValidators: true },
  );
  if (!hospital) throw new HttpError(404, 'Your hospital profile is unavailable.', 'NOT_FOUND');
  await log(req, 'update', 'Hospital', hospital._id, { hospitalId: String(hospital._id) });
  res.json({ hospital });
});

export const createHospitalDoctor = asyncHandler(async (req, res) => {
  const targetHospitalId =
    req.user.role === 'hospital_admin' ? hospitalId(req) : req.body.hospitalRef;
  if (!targetHospitalId) {
    throw new HttpError(400, 'Select an active hospital for the doctor.', 'INVALID_HOSPITAL');
  }
  const targetHospital = await Hospital.findOne({
    _id: targetHospitalId,
    isActive: true,
  }).select('departments');
  if (!targetHospital) {
    throw new HttpError(400, 'Select an active hospital for the doctor.', 'INVALID_HOSPITAL');
  }
  if (req.body.department && !targetHospital.departments.includes(req.body.department)) {
    throw new HttpError(
      400,
      'Choose a department listed for the selected hospital.',
      'INVALID_DEPARTMENT',
    );
  }
  const created = await createStaffAccount(
    {
      ...req.body,
      role: 'doctor',
      hospitalRef: req.user.role === 'hospital_admin' ? hospitalId(req) : req.body.hospitalRef,
    },
    req.user,
    req,
  );
  res.status(201).json(created);
});

export const listHospitalDoctors = asyncHandler(async (req, res) => {
  const doctors = await User.find({
    hospitalRef: hospitalId(req),
    role: 'doctor',
    isActive: true,
  })
    .select('name email phone role doctorType hospitalRef mfaEnabled')
    .sort({ name: 1 })
    .lean();
  const profiles = await DoctorProfile.find({
    hospitalRef: hospitalId(req),
    userRef: { $in: doctors.map(({ _id }) => _id) },
  })
    .select('userRef qualification registrationNumber specialities')
    .lean();
  const profileByUser = new Map(profiles.map((profile) => [String(profile.userRef), profile]));
  await log(req, 'read', 'DoctorProfile', undefined, {
    hospitalId: hospitalId(req),
    recordsCount: doctors.length,
  });
  res.json({
    doctors: doctors.map((doctor) => ({
      ...safeUser(doctor),
      profile: profileByUser.get(String(doctor._id)) || null,
    })),
  });
});

export const deactivateHospitalDoctor = asyncHandler(async (req, res) => {
  const filter = { _id: req.params.id, role: 'doctor', isActive: true };
  if (req.user.role === 'hospital_admin') filter.hospitalRef = hospitalId(req);
  const doctor = await User.findOneAndUpdate(filter, { $set: { isActive: false } }, { new: true });
  if (!doctor)
    throw new HttpError(404, 'Active doctor was not found in the assigned scope.', 'NOT_FOUND');
  await DoctorProfile.updateOne(
    { userRef: doctor._id, hospitalRef: doctor.hospitalRef },
    { $set: { isActive: false } },
  );
  await AuthSession.updateMany(
    { userRef: doctor._id, revokedAt: null },
    { $set: { revokedAt: new Date(), revokeReason: 'account_deactivated' } },
  );
  await log(req, 'update', 'User', doctor._id, {
    reasonCode: 'doctor_deactivated',
    hospitalId: String(doctor.hospitalRef),
  });
  res.json({ doctor: safeUser(doctor) });
});

export const listSlotTemplates = asyncHandler(async (req, res) => {
  const templates = await SlotTemplate.find({ hospitalRef: hospitalId(req) })
    .populate('doctorRef', 'name doctorType')
    .sort({ department: 1, startTime: 1 })
    .lean();
  await log(req, 'read', 'SlotTemplate', undefined, {
    hospitalId: hospitalId(req),
    recordsCount: templates.length,
  });
  res.json({ templates });
});

export const createSlotTemplate = asyncHandler(async (req, res) => {
  await assertDoctorInHospital(req.body.doctorRef, hospitalId(req));
  const template = await SlotTemplate.create({ ...req.body, hospitalRef: hospitalId(req) });
  await log(req, 'create', 'SlotTemplate', template._id, { hospitalId: hospitalId(req) });
  res.status(201).json({ template });
});

export const updateSlotTemplate = asyncHandler(async (req, res) => {
  await assertDoctorInHospital(req.body.doctorRef, hospitalId(req));
  const template = await SlotTemplate.findOneAndUpdate(
    { _id: req.params.id, hospitalRef: hospitalId(req) },
    { $set: req.body },
    { new: true, runValidators: true },
  );
  if (!template)
    throw new HttpError(404, 'Slot template was not found at your hospital.', 'NOT_FOUND');
  await log(req, 'update', 'SlotTemplate', template._id, { hospitalId: hospitalId(req) });
  res.json({ template });
});

export const deactivateSlotTemplate = asyncHandler(async (req, res) => {
  const template = await SlotTemplate.findOneAndUpdate(
    { _id: req.params.id, hospitalRef: hospitalId(req), isActive: true },
    { $set: { isActive: false } },
    { new: true },
  );
  if (!template)
    throw new HttpError(404, 'Active slot template was not found at your hospital.', 'NOT_FOUND');
  await log(req, 'update', 'SlotTemplate', template._id, {
    hospitalId: hospitalId(req),
    reasonCode: 'slot_template_deactivated',
  });
  res.json({ template });
});

export const listSlotBlocks = asyncHandler(async (req, res) => {
  const blocks = await SlotBlock.find({ hospitalRef: hospitalId(req) })
    .populate('doctorRef', 'name doctorType')
    .sort({ startsAt: 1 })
    .limit(50)
    .lean();
  await log(req, 'read', 'SlotBlock', undefined, {
    hospitalId: hospitalId(req),
    recordsCount: blocks.length,
  });
  res.json({ blocks });
});

export const createSlotBlock = asyncHandler(async (req, res) => {
  await assertDoctorInHospital(req.body.doctorRef, hospitalId(req));
  const block = await SlotBlock.create({
    ...req.body,
    hospitalRef: hospitalId(req),
    createdBy: req.user._id,
  });
  await log(req, 'create', 'SlotBlock', block._id, { hospitalId: hospitalId(req) });
  res.status(201).json({ block });
});

export const deleteSlotBlock = asyncHandler(async (req, res) => {
  const block = await SlotBlock.findOneAndDelete({
    _id: req.params.id,
    hospitalRef: hospitalId(req),
  });
  if (!block) throw new HttpError(404, 'Slot block was not found at your hospital.', 'NOT_FOUND');
  await log(req, 'update', 'SlotBlock', block._id, {
    hospitalId: hospitalId(req),
    reasonCode: 'slot_block_removed',
  });
  res.json({ removed: true });
});

export const listHospitalAppointments = asyncHandler(async (req, res) => {
  const filter = { hospitalRef: hospitalId(req) };
  if (req.query.from || req.query.to) {
    filter.startsAt = {};
    if (req.query.from) filter.startsAt.$gte = req.query.from;
    if (req.query.to) {
      filter.startsAt.$lte = new Date(req.query.to.getTime() + 24 * 60 * 60 * 1000 - 1);
    }
  }
  for (const key of ['department', 'doctorRef', 'status']) {
    if (req.query[key]) filter[key] = req.query[key];
  }
  const appointments = await Appointment.find(filter)
    .populate('patientRef', 'name patientCode')
    .populate('doctorRef', 'name doctorType')
    .sort({ startsAt: 1 })
    .limit(50)
    .lean();
  await log(req, 'read', 'Appointment', undefined, {
    hospitalId: hospitalId(req),
    recordsCount: appointments.length,
  });
  res.json({ appointments });
});

export const updateHospitalAppointment = asyncHandler(async (req, res) => {
  const appointmentFilter = { _id: req.params.id };
  if (req.user.role === 'hospital_admin') appointmentFilter.hospitalRef = hospitalId(req);
  const appointment = await Appointment.findOne(appointmentFilter);
  if (!appointment)
    throw new HttpError(404, 'Appointment was not found at your hospital.', 'NOT_FOUND');
  const { action, startsAt, missedReason } = req.body;
  let appointmentSaved = false;
  if (action === 'confirm') {
    if (!['requested', 'scheduled'].includes(appointment.status)) {
      throw new HttpError(
        409,
        'Only requested appointments can be confirmed.',
        'APPOINTMENT_STATE_INVALID',
      );
    }
    appointment.status = 'scheduled';
    appointment.confirmedBy = req.user._id;
  } else if (action === 'reschedule') {
    if (!['requested', 'scheduled'].includes(appointment.status)) {
      throw new HttpError(
        409,
        'This appointment can no longer be rescheduled.',
        'APPOINTMENT_STATE_INVALID',
      );
    }
    const profile = await DoctorProfile.findOne({
      userRef: appointment.doctorRef,
      hospitalRef: appointment.hospitalRef,
      isActive: true,
    }).lean();
    if (!profile) {
      throw new HttpError(409, 'The assigned doctor is no longer available.', 'DOCTOR_UNAVAILABLE');
    }
    const lockEnd = new Date(startsAt.getTime() + 4 * 60 * 60 * 1000);
    await ensureAppointmentScheduleLocks(appointment.doctorRef, startsAt, lockEnd);
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        await acquireAppointmentScheduleLock(appointment.doctorRef, startsAt, lockEnd, session);
        const availableSlots = await getAvailableDoctorSlots(
          profile,
          getIndiaDateString(startsAt),
          session,
          appointment._id,
          appointment.department,
        );
        const selectedSlot = availableSlots.find(
          (slot) => new Date(slot.startsAt).getTime() === startsAt.getTime(),
        );
        if (!selectedSlot) {
          throw new HttpError(
            409,
            'Choose an available slot from the doctor’s current schedule.',
            'SLOT_UNAVAILABLE',
          );
        }
        appointment.startsAt = startsAt;
        appointment.endsAt = new Date(selectedSlot.endsAt);
        appointment.status = 'scheduled';
        await appointment.save({ session });
      });
      appointmentSaved = true;
    } catch (error) {
      if (error.code === 11000) {
        throw new HttpError(409, 'That slot is no longer available.', 'SLOT_UNAVAILABLE');
      }
      throw error;
    } finally {
      await session.endSession();
    }
  } else if (action === 'attended' || action === 'missed') {
    if (!['requested', 'scheduled'].includes(appointment.status)) {
      throw new HttpError(
        409,
        'Attendance has already been recorded for this appointment.',
        'APPOINTMENT_STATE_INVALID',
      );
    }
    appointment.status = action;
    appointment.missedReason = action === 'missed' ? missedReason : undefined;
    appointment.attendanceMarkedBy = req.user._id;
    appointment.attendanceMarkedAt = new Date();
  }
  let patient;
  let navigator;
  let followUpTask;
  if (action === 'missed') {
    patient = await Patient.findById(appointment.patientRef).select(
      'userRef preferredLanguage isSynthetic',
    );
    navigator = await User.findOne({
      role: 'navigator',
      isActive: true,
      hospitalRef: appointment.hospitalRef,
    }).select('_id');
  }
  try {
    if (action === 'missed') {
      const session = await mongoose.startSession();
      try {
        await session.withTransaction(async () => {
          await appointment.save({ session });
          [followUpTask] = await NavigationTask.create(
            [
              {
                patientRef: appointment.patientRef,
                appointmentRef: appointment._id,
                assignedTo: navigator?._id,
                scopeHospitalRef: appointment.hospitalRef,
                createdBy: req.user._id,
                type: 'appointment_follow_up',
                priority: 'priority',
                dueAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
                followUpDueAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
                notes: 'Contact the patient to arrange a follow-up appointment.',
                isSynthetic: patient?.isSynthetic || appointment.isSynthetic,
              },
            ],
            { session },
          );
        });
      } finally {
        await session.endSession();
      }
    } else if (!appointmentSaved) {
      await appointment.save();
    }
  } catch (error) {
    if (error?.code === 11000) {
      throw new HttpError(
        409,
        'That doctor already has an appointment at the selected time.',
        'SLOT_UNAVAILABLE',
      );
    }
    throw error;
  }
  await log(req, 'update', 'Appointment', appointment._id, {
    hospitalId: String(appointment.hospitalRef),
    appointmentId: String(appointment._id),
    status: appointment.status,
  });
  if (action !== 'missed') {
    patient = await Patient.findById(appointment.patientRef).select(
      'userRef preferredLanguage isSynthetic',
    );
  }
  if (patient?.userRef) {
    const templateByAction = {
      confirm: 'appointment_confirmation',
      reschedule: 'appointment_reschedule',
      missed: 'missed_visit',
    };
    const templateId = templateByAction[action];
    if (templateId) {
      await sendNonSensitiveNotification(
        patient.userRef,
        {
          confirm: 'consultation_confirmed',
          reschedule: 'consultation_rescheduled',
          missed: 'appointment_update',
        }[action],
        patient.preferredLanguage,
      );
      const simulatedMessages = await recordSimulatedReminder(
        patient.userRef,
        templateId,
        patient.preferredLanguage,
        patient.isSynthetic,
      );
      await Promise.all(
        simulatedMessages.map((message) =>
          log(req, 'create', 'SimulatedMessage', message._id, {
            templateId: message.templateId,
            channel: message.channel,
            language: message.language,
          }),
        ),
      );
    }
  }
  if (followUpTask) {
    await log(req, 'create', 'NavigationTask', followUpTask._id, {
      appointmentId: String(appointment._id),
      reasonCode: 'missed_appointment_follow_up',
    });
  }
  res.json({ appointment, ...(followUpTask ? { followUpTask } : {}) });
});

export const getHospitalAppointmentSlip = asyncHandler(async (req, res) => {
  const filter = { _id: req.params.id };
  if (req.user.role === 'hospital_admin') filter.hospitalRef = hospitalId(req);
  const appointment = await Appointment.findOne(filter)
    .populate('patientRef', 'name patientCode')
    .populate('doctorRef', 'name doctorType')
    .populate('hospitalRef', 'name phone address')
    .lean();
  if (!appointment)
    throw new HttpError(404, 'Appointment was not found at your hospital.', 'NOT_FOUND');

  const chunks = [];
  const document = new PDFDocument({ size: 'A4', margin: 54 });
  document.on('data', (chunk) => chunks.push(chunk));
  const completed = new Promise((resolve, reject) => {
    document.on('end', resolve);
    document.on('error', reject);
  });
  document.fontSize(18).text('Aarogya Drishti - Appointment Slip', { align: 'center' });
  document.moveDown();
  document.fontSize(12).text(`Hospital: ${appointment.hospitalRef?.name || 'Hospital'}`);
  document.text(`Patient: ${appointment.patientRef?.name || 'Patient'}`);
  document.text(`Patient code: ${appointment.patientRef?.patientCode || '—'}`);
  document.text(`Doctor: ${appointment.doctorRef?.name || '—'}`);
  document.text(`Department: ${appointment.department || '—'}`);
  document.text(`Date and time: ${new Date(appointment.startsAt).toLocaleString('en-IN')}`);
  document.text(`Status: ${appointment.status}`);
  document.moveDown();
  document.fontSize(9).text('SIMULATION - NOT FOR CLINICAL USE');
  document.end();
  await completed;

  await log(req, 'export', 'Appointment', appointment._id, {
    hospitalId: String(appointment.hospitalRef?._id || appointment.hospitalRef),
    appointmentId: String(appointment._id),
    exportFormat: 'pdf',
  });
  res
    .set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': 'attachment; filename="appointment-slip.pdf"',
      'Cache-Control': 'no-store',
    })
    .send(Buffer.concat(chunks));
});

export const getHospitalStatistics = asyncHandler(async (req, res) => {
  const match = { hospitalRef: new mongoose.Types.ObjectId(hospitalId(req)) };
  const recentMatch = {
    ...match,
    startsAt: { $gte: new Date(Date.now() - 90 * 24 * 60 * 60 * 1000) },
  };
  const [byDay, byDepartment, byDoctor, missedReasons, totals] = await Promise.all([
    Appointment.aggregate([
      { $match: recentMatch },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$startsAt' } },
          bookings: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
      { $limit: 90 },
    ]),
    Appointment.aggregate([
      { $match: match },
      { $group: { _id: { $ifNull: ['$department', 'Unspecified'] }, bookings: { $sum: 1 } } },
      { $sort: { bookings: -1 } },
      { $limit: 50 },
    ]),
    Appointment.aggregate([
      { $match: match },
      { $group: { _id: '$doctorRef', bookings: { $sum: 1 } } },
      { $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'doctor' } },
      { $unwind: { path: '$doctor', preserveNullAndEmptyArrays: true } },
      { $project: { _id: 0, doctor: { $ifNull: ['$doctor.name', 'Unassigned'] }, bookings: 1 } },
      { $sort: { bookings: -1 } },
      { $limit: 50 },
    ]),
    Appointment.aggregate([
      { $match: { ...match, status: { $in: ['missed', 'no_show'] } } },
      { $group: { _id: { $ifNull: ['$missedReason', 'Not recorded'] }, visits: { $sum: 1 } } },
      { $sort: { visits: -1 } },
      { $limit: 50 },
    ]),
    Appointment.aggregate([
      { $match: match },
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          attended: {
            $sum: { $cond: [{ $in: ['$status', ['attended', 'completed']] }, 1, 0] },
          },
          missed: { $sum: { $cond: [{ $in: ['$status', ['missed', 'no_show']] }, 1, 0] } },
        },
      },
    ]),
  ]);
  const summary = totals[0] || { total: 0, attended: 0, missed: 0 };
  await log(req, 'read', 'HospitalStatistics', hospitalId(req), { hospitalId: hospitalId(req) });
  res.json({
    bookingsPerDay: byDay,
    bookingsByDepartment: byDepartment,
    bookingsByDoctor: byDoctor,
    missedVisitReasons: missedReasons,
    totalBookings: summary.total,
    attendanceRate:
      summary.attended + summary.missed
        ? Math.round((summary.attended / (summary.attended + summary.missed)) * 100)
        : 0,
    missedVisits: summary.missed,
  });
});

export const listHospitals = asyncHandler(async (req, res) => {
  const hospitals = await Hospital.find().sort({ name: 1 }).limit(50).lean();
  await log(req, 'read', 'HospitalRegistry', undefined, { recordsCount: hospitals.length });
  res.json({ hospitals });
});

export const createHospital = asyncHandler(async (req, res) => {
  const hospital = await Hospital.create(req.body);
  await log(req, 'create', 'Hospital', hospital._id);
  res.status(201).json({ hospital });
});

export const updateHospital = asyncHandler(async (req, res) => {
  const hospital = await Hospital.findByIdAndUpdate(
    req.params.id,
    { $set: req.body },
    { new: true, runValidators: true },
  );
  if (!hospital) throw new HttpError(404, 'Hospital was not found.', 'NOT_FOUND');
  await log(req, 'update', 'Hospital', hospital._id);
  res.json({ hospital });
});

export const assignHospitalAdmin = asyncHandler(async (req, res) => {
  const hospital = await Hospital.findById(req.params.id).select('_id');
  if (!hospital) throw new HttpError(404, 'Hospital was not found.', 'NOT_FOUND');
  if (req.body.userRef) {
    const user = await User.findOne({
      _id: req.body.userRef,
      role: 'hospital_admin',
      isActive: true,
    });
    if (!user)
      throw new HttpError(
        400,
        'Choose an active hospital administrator account.',
        'INVALID_HOSPITAL_ADMIN',
      );
    user.hospitalRef = hospital._id;
    await user.save();
    await log(req, 'update', 'User', user._id, {
      reasonCode: 'hospital_admin_assigned',
      hospitalId: String(hospital._id),
    });
  } else {
    await User.updateMany(
      { role: 'hospital_admin', hospitalRef: hospital._id },
      { $unset: { hospitalRef: '' } },
    );
  }
  await log(req, 'update', 'Hospital', hospital._id, {
    reasonCode: 'hospital_admin_assigned',
    assigneeId: req.body.userRef ? String(req.body.userRef) : undefined,
  });
  res.json({ hospitalId: String(hospital._id), hospitalAdminRef: req.body.userRef });
});

export const listAdminUsers = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.role) filter.role = req.query.role;
  if (req.query.isActive) filter.isActive = req.query.isActive === 'true';
  if (req.query.hospitalRef) filter.hospitalRef = req.query.hospitalRef;
  if (req.query.search) {
    const search = new RegExp(escapeRegex(req.query.search), 'i');
    filter.$or = [{ name: search }, { email: search }, { phone: search }];
  }
  const users = await User.find(filter)
    .select('name email phone role doctorType hospitalRef isActive mfaEnabled mustChangePassword')
    .sort({ name: 1 })
    .limit(50)
    .lean();
  await log(req, 'read', 'User', undefined, { recordsCount: users.length });
  res.json({ users: users.map(safeUser) });
});

export const updateAdminUser = asyncHandler(async (req, res) => {
  const target = await User.findById(req.params.id);
  if (!target) throw new HttpError(404, 'User was not found.', 'NOT_FOUND');
  const { action } = req.body;

  if (action === 'set_role') {
    if (target._id.equals(req.user._id) && req.body.role !== 'super_admin') {
      throw new HttpError(
        400,
        'You cannot remove your own platform administrator role.',
        'SELF_ROLE_CHANGE_FORBIDDEN',
      );
    }
    if (req.body.role === 'patient') {
      throw new HttpError(
        400,
        'Patient accounts must be created through patient registration.',
        'PATIENT_ROLE_REQUIRES_REGISTRATION',
      );
    }
    const previousRole = target.role;
    const previousHospital = String(target.hospitalRef || '');
    target.role = req.body.role;
    target.doctorType = req.body.role === 'doctor' ? req.body.doctorType : undefined;
    target.hospitalRef = ['hospital_admin', 'doctor', 'health_worker'].includes(req.body.role)
      ? req.body.hospitalRef
      : undefined;
    if (previousRole !== target.role || previousHospital !== String(target.hospitalRef || '')) {
      await AuthSession.updateMany(
        { userRef: target._id, revokedAt: null },
        { $set: { revokedAt: new Date(), revokeReason: 'role_or_hospital_changed' } },
      );
    }
    await target.save();
    if (req.body.role === 'doctor') {
      await DoctorProfile.findOneAndUpdate(
        { userRef: target._id },
        {
          $set: {
            doctorType: target.doctorType,
            hospitalRef: target.hospitalRef,
            isActive: target.isActive,
          },
        },
        { upsert: true, new: true, setDefaultsOnInsert: true },
      );
    } else {
      await DoctorProfile.deleteOne({ userRef: target._id });
    }
    await log(req, 'role_change', 'User', target._id, {
      targetRole: target.role,
      previousRole,
      reasonCode: 'role_or_hospital_changed',
    });
  } else if (action === 'disable' || action === 'enable') {
    if (action === 'disable' && target._id.equals(req.user._id)) {
      throw new HttpError(
        400,
        'You cannot disable your own administrator account.',
        'SELF_DISABLE_FORBIDDEN',
      );
    }
    target.isActive = action === 'enable';
    await target.save();
    if (action === 'disable') {
      await AuthSession.updateMany(
        { userRef: target._id, revokedAt: null },
        { $set: { revokedAt: new Date(), revokeReason: 'account_deactivated' } },
      );
    }
    await log(req, 'update', 'User', target._id, { reasonCode: `account_${action}` });
  } else if (action === 'force_password_reset') {
    target.mustChangePassword = true;
    await target.save();
    await log(req, 'update', 'User', target._id, { reasonCode: 'forced_password_reset' });
  } else if (action === 'unlock') {
    target.failedLoginAttempts = 0;
    target.lockUntil = undefined;
    await target.save();
    await log(req, 'update', 'User', target._id, { reasonCode: 'account_unlocked' });
  } else if (action === 'reset_mfa') {
    target.mfaEnabled = false;
    target.mfaSecret = undefined;
    target.pendingMfaSecret = undefined;
    target.mfaBackupCodeHashes = [];
    await target.save();
    await AuthSession.updateMany(
      { userRef: target._id, revokedAt: null },
      { $set: { revokedAt: new Date(), revokeReason: 'mfa_reset' } },
    );
    await log(req, 'update', 'User', target._id, { reasonCode: 'mfa_reset' });
  }
  res.json({ user: safeUser(target) });
});

export const getAdminSettings = asyncHandler(async (req, res) => {
  const configuration = await AiConfiguration.findOne({ key: 'global' }).lean();
  await log(req, 'read', 'AiConfiguration', configuration?._id);
  const current = configuration || {
    provider: env.AI_PROVIDER,
    modelName: env.AI_MODEL,
    enabledLanguages: ['en', 'te'],
    safetyText:
      'AI is an assistant, not a human doctor. It cannot diagnose, prescribe, or replace a clinician.',
    disclaimerText:
      'Informational only. Not a medical diagnosis or a substitute for clinical care.',
    avatarProviderEnabled: false,
    emergencyNumber: '112',
    urgentReferralSlaHours: 24,
    featureFlags: {
      patient: true,
      screening: true,
      aiDoctor: true,
      teleconsultation: true,
      offlineSync: true,
    },
    safetyVersion: 1,
    safetyHistory: [],
  };
  res.json({ ...current, configuration: current });
});

export const updateAdminSettings = asyncHandler(async (req, res) => {
  let configuration = await AiConfiguration.findOne({ key: 'global' });
  if (!configuration) configuration = new AiConfiguration({ key: 'global' });
  const safetyChanged =
    configuration.safetyText !== req.body.safetyText ||
    configuration.disclaimerText !== req.body.disclaimerText;
  if (safetyChanged) {
    const version = (configuration.safetyVersion || 0) + 1;
    configuration.safetyVersion = version;
    if (configuration.safetyHistory.length >= 50) configuration.safetyHistory.shift();
    configuration.safetyHistory.push({
      version,
      safetyText: req.body.safetyText,
      disclaimerText: req.body.disclaimerText,
      changedBy: String(req.user._id),
      changedAt: new Date(),
    });
  }
  Object.assign(configuration, req.body, { updatedBy: String(req.user._id) });
  await configuration.save();
  await log(req, 'update', 'AiConfiguration', configuration._id, {
    reasonCode: safetyChanged ? 'versioned_safety_text_update' : 'admin_settings_update',
    version: configuration.safetyVersion,
  });
  res.json({ configuration });
});

export const getAdminSystemHealth = asyncHandler(async (req, res) => {
  const storageConfigured = Boolean(env.STORAGE_ENDPOINT && env.STORAGE_BUCKET);
  const health = getHealthStatus({
    databaseState: mongoose.connection.readyState,
    storageConfigured: storageConfigured || Boolean(env.REPORT_STORAGE_DIR),
  });
  const ai =
    env.AI_PROVIDER === 'disabled'
      ? 'disabled'
      : env.AI_API_KEY && env.AI_API_URL
        ? 'configured_unverified'
        : 'not_configured';
  const video = env.DAILY_API_KEY && env.DAILY_DOMAIN ? 'configured_unverified' : 'not_configured';
  await log(req, 'read', 'SystemHealth');
  res.json({
    services: {
      ...health.services,
      storage: env.REPORT_STORAGE_DIR ? 'local_configured_unverified' : health.services.storage,
      ai,
      video,
    },
    recentErrors: getRecentSystemErrors(50),
  });
});

function auditFilter(query) {
  const filter = {};
  if (query.userRef) filter.actorRef = query.userRef;
  if (query.action) filter.action = query.action;
  if (query.from || query.to) {
    filter.occurredAt = {};
    if (query.from) filter.occurredAt.$gte = query.from;
    if (query.to) filter.occurredAt.$lte = query.to;
  }
  if (query.patientRef) {
    filter.$or = [
      { resourceId: query.patientRef },
      { 'metadata.patientId': query.patientRef },
      { 'metadata.patientIds': query.patientRef },
    ];
  }
  return filter;
}

export const listAuditLogs = asyncHandler(async (req, res) => {
  const filter = auditFilter(req.query);
  const [entries, total] = await Promise.all([
    AuditLog.find(filter)
      .sort({ occurredAt: -1 })
      .skip((req.query.page - 1) * req.query.limit)
      .limit(req.query.limit)
      .lean(),
    AuditLog.countDocuments(filter),
  ]);
  await log(req, 'read', 'AuditLog', undefined, { recordsCount: entries.length });
  res.json({ entries, page: req.query.page, limit: req.query.limit, total });
});

export const exportAuditLogs = asyncHandler(async (req, res) => {
  const filter = auditFilter(req.query);
  const entries = await AuditLog.find(filter).sort({ occurredAt: -1 }).limit(50).lean();
  await log(req, 'export', 'AuditLog', undefined, {
    recordsCount: entries.length,
    exportFormat: 'csv',
  });
  const columns = [
    'occurredAt',
    'actorRef',
    'actorRole',
    'action',
    'resourceType',
    'resourceId',
    'result',
    'severity',
    'ipAddress',
    'userAgent',
  ];
  const escapeCsv = (value) => {
    const text = String(value ?? '');
    const safeText = /^[\s]*[=+\-@]/.test(text) ? `'${text}` : text;
    return `"${safeText.replaceAll('"', '""')}"`;
  };
  const csv = [
    columns.join(','),
    ...entries.map((entry) => columns.map((column) => escapeCsv(entry[column])).join(',')),
  ].join('\r\n');
  res
    .type('text/csv')
    .set('Cache-Control', 'no-store')
    .set('Content-Disposition', 'attachment; filename="audit-log.csv"')
    .send(csv);
});

export const resetDemoData = asyncHandler(async (req, res) => {
  await log(req, 'update', 'SyntheticDemoData', undefined, {
    reasonCode: 'synthetic_reset_requested',
  });
  await resetSyntheticData();
  const summary = await seedSyntheticData();
  await log(req, 'update', 'SyntheticDemoData', undefined, {
    reasonCode: 'synthetic_reset_reseed',
  });
  res.set('Cache-Control', 'no-store').json({ demoMode: true, summary });
});

export const getAdminPermissionMatrix = asyncHandler(async (req, res) => {
  await log(req, 'read', 'AdminPermissionMatrix');
  res.json({ permissions: adminPermissionMatrix });
});
