import { createHash } from 'node:crypto';
import mongoose from 'mongoose';
import {
  Appointment,
  CareAssignment,
  Consultation,
  DoctorProfile,
  HealthContent,
  Hospital,
  LearningProgress,
  Notification,
  Patient,
  Screening,
  SyncOperation,
  User,
} from '../models/index.js';
import { registerPatient } from '../services/authService.js';
import { registerScreeningPatient } from '../services/screeningRegistrationService.js';
import { writeAuditLog } from '../services/auditService.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { HttpError } from '../utils/httpError.js';
import { registerInputSchema } from '../validators/authValidators.js';
import { createAppointmentSchema, progressSchema } from '../validators/patientValidators.js';
import { registerScreeningPatientSchema } from '../validators/oralScreeningValidators.js';

function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

function hashPayload(type, payload) {
  return createHash('sha256').update(stableStringify({ type, payload })).digest('hex');
}

function failedResult(operation, error, status) {
  return {
    clientOpId: operation.clientOpId,
    status,
    reason: error.message,
    reasonCode: error.code || 'SYNC_OPERATION_FAILED',
  };
}

async function applyOperation(operation, req) {
  if (operation.type === 'patient_registration') {
    if (req.user) {
      if (req.user.role !== 'health_worker') {
        throw new HttpError(
          403,
          'Only a health worker can sync a community registration.',
          'FORBIDDEN',
        );
      }
      const parsed = registerScreeningPatientSchema.safeParse(operation.payload);
      if (!parsed.success) {
        throw new HttpError(
          400,
          'Registration details are invalid. Review the saved form and retry.',
          'VALIDATION_ERROR',
        );
      }
      const result = await registerScreeningPatient(parsed.data, req.user, req, {
        fromOfflineSync: true,
      });
      return {
        resourceType: 'Patient',
        resourceId: result.patient.id,
      };
    }
    const parsed = registerInputSchema.safeParse(operation.payload);
    if (!parsed.success) {
      throw new HttpError(
        400,
        'Registration details are invalid. Review the form and retry.',
        'VALIDATION_ERROR',
      );
    }
    const { user, patient } = await registerPatient(parsed.data, req);
    return { resourceType: 'Patient', resourceId: String(patient._id), actorRef: user._id };
  }

  if (!req.user) {
    throw new HttpError(401, 'Sign in to sync this saved item.', 'AUTHENTICATION_REQUIRED');
  }

  if (operation.type === 'appointment_request') {
    if (req.user.role !== 'patient') {
      throw new HttpError(403, 'Only patients can sync appointment requests.', 'FORBIDDEN');
    }
    const parsed = createAppointmentSchema.safeParse(operation.payload);
    if (!parsed.success) {
      throw new HttpError(400, 'Review the appointment details and retry.', 'VALIDATION_ERROR');
    }
    const patient = await Patient.findOne({ userRef: req.user._id }).select('_id isSynthetic');
    if (!patient) throw new HttpError(404, 'Patient profile not found.', 'PATIENT_NOT_FOUND');
    const { doctorId, hospitalId, department, startsAt, type, mode, notes } = parsed.data;
    const [doctor, profile, hospital] = await Promise.all([
      User.exists({ _id: doctorId, role: 'doctor', isActive: true }),
      DoctorProfile.exists({ userRef: doctorId, hospitalRef: hospitalId, isActive: true }),
      Hospital.findOne({ _id: hospitalId, isActive: true }).select('departments'),
    ]);
    if (!doctor || !profile || !hospital) {
      throw new HttpError(
        400,
        'Choose an active doctor at the selected hospital.',
        'INVALID_DOCTOR',
      );
    }
    if (department && !hospital.departments.includes(department)) {
      throw new HttpError(
        400,
        'Choose a department listed for the hospital.',
        'INVALID_DEPARTMENT',
      );
    }
    const start = new Date(startsAt);
    const indiaMinutes = (start.getUTCHours() * 60 + start.getUTCMinutes() + 330) % 1440;
    if (
      start <= new Date() ||
      start.getUTCSeconds() !== 0 ||
      start.getUTCMilliseconds() !== 0 ||
      indiaMinutes < 540 ||
      indiaMinutes >= 1020 ||
      indiaMinutes % 30 !== 0
    ) {
      throw new HttpError(400, 'Choose a valid future 30-minute slot.', 'INVALID_APPOINTMENT_SLOT');
    }
    const alreadyBooked = await Appointment.exists({
      doctorRef: doctorId,
      startsAt: start,
      status: { $in: ['requested', 'scheduled'] },
    });
    if (alreadyBooked) {
      throw new HttpError(
        409,
        'That slot is no longer available. Choose another slot.',
        'SLOT_UNAVAILABLE',
      );
    }
    const appointment = await Appointment.create({
      patientRef: patient._id,
      doctorRef: doctorId,
      hospitalRef: hospitalId,
      department,
      createdBy: req.user._id,
      startsAt: start,
      endsAt: new Date(start.getTime() + 30 * 60 * 1000),
      type,
      mode,
      status: 'requested',
      notes,
      isSynthetic: patient.isSynthetic,
    });
    await writeAuditLog({
      req,
      actor: req.user,
      action: 'create',
      resourceType: 'Appointment',
      resourceId: appointment._id,
      reasonCode: 'offline_sync',
    });
    return { resourceType: 'Appointment', resourceId: String(appointment._id) };
  }

  if (operation.type === 'learning_progress') {
    if (req.user.role !== 'patient') {
      throw new HttpError(403, 'Only patients can sync learning progress.', 'FORBIDDEN');
    }
    const parsed = progressSchema.safeParse({
      progressPercent: operation.payload.progressPercent,
    });
    const contentId = operation.payload.contentId;
    if (!parsed.success || typeof contentId !== 'string' || !mongoose.isValidObjectId(contentId)) {
      throw new HttpError(
        400,
        'Education progress is invalid. Review it and retry.',
        'VALIDATION_ERROR',
      );
    }
    const content = await HealthContent.findOne({ _id: contentId, status: 'published' }).select(
      '_id',
    );
    if (!content) throw new HttpError(404, 'Education item not found.', 'CONTENT_NOT_FOUND');
    const progress = await LearningProgress.findOneAndUpdate(
      { userRef: req.user._id, contentRef: content._id },
      {
        $max: { progressPercent: parsed.data.progressPercent },
        ...(parsed.data.progressPercent === 100 ? { $set: { completedAt: new Date() } } : {}),
        $setOnInsert: { startedAt: new Date() },
      },
      { new: true, upsert: true, runValidators: true },
    );
    await writeAuditLog({
      req,
      actor: req.user,
      action: 'update',
      resourceType: 'LearningProgress',
      resourceId: progress._id,
      reasonCode: 'offline_sync',
    });
    return { resourceType: 'LearningProgress', resourceId: String(progress._id) };
  }

  if (operation.type === 'consultation_note') {
    if (!['doctor', 'health_worker'].includes(req.user.role)) {
      throw new HttpError(
        403,
        'Only assigned care staff can sync consultation notes.',
        'FORBIDDEN',
      );
    }
    const { consultationId, note } = operation.payload;
    if (
      typeof consultationId !== 'string' ||
      !mongoose.isValidObjectId(consultationId) ||
      typeof note !== 'string' ||
      !note.trim() ||
      note.length > 5000
    ) {
      throw new HttpError(
        400,
        'The consultation note is invalid. Review it and retry.',
        'VALIDATION_ERROR',
      );
    }
    const consultation = await Consultation.findById(consultationId);
    if (!consultation) throw new HttpError(404, 'Consultation not found.', 'NOT_FOUND');
    const isOwnerDoctor =
      req.user.role === 'doctor' && String(consultation.doctorRef) === String(req.user._id);
    const assignment = isOwnerDoctor
      ? true
      : await CareAssignment.exists({
          patientRef: consultation.patientRef,
          assigneeRef: req.user._id,
          status: 'active',
        });
    if (!assignment) {
      throw new HttpError(403, 'You are not assigned to this patient.', 'FORBIDDEN');
    }
    if (!isOwnerDoctor) {
      throw new HttpError(403, 'Only the consultation doctor can edit this note.', 'FORBIDDEN');
    }
    consultation.clinicianNotes = [consultation.clinicianNotes, note.trim()]
      .filter(Boolean)
      .join('\n\n')
      .slice(-5000);
    await consultation.save();
    await writeAuditLog({
      req,
      actor: req.user,
      action: 'update',
      resourceType: 'Consultation',
      resourceId: consultation._id,
      reasonCode: 'offline_sync',
    });
    return { resourceType: 'Consultation', resourceId: String(consultation._id) };
  }

  if (operation.type === 'screening_draft') {
    if (!['doctor', 'health_worker'].includes(req.user.role)) {
      throw new HttpError(403, 'Only care staff can sync screening drafts.', 'FORBIDDEN');
    }
    const { patientId, notes, symptomsRecorded, followUpDueAt } = operation.payload;
    if (
      typeof patientId !== 'string' ||
      !mongoose.isValidObjectId(patientId) ||
      (notes !== undefined && (typeof notes !== 'string' || notes.length > 1500)) ||
      (symptomsRecorded !== undefined && typeof symptomsRecorded !== 'boolean') ||
      (followUpDueAt !== undefined && Number.isNaN(new Date(followUpDueAt).getTime()))
    ) {
      throw new HttpError(
        400,
        'The screening draft is invalid. Review it and retry.',
        'VALIDATION_ERROR',
      );
    }
    const patient = await Patient.findById(patientId).select('_id isSynthetic');
    if (!patient) throw new HttpError(404, 'Patient not found.', 'NOT_FOUND');
    if (
      !(await CareAssignment.exists({
        patientRef: patient._id,
        assigneeRef: req.user._id,
        status: 'active',
      }))
    ) {
      throw new HttpError(403, 'You are not assigned to this patient.', 'FORBIDDEN');
    }
    const screening = await Screening.create({
      patientRef: patient._id,
      screenedBy: req.user._id,
      status: 'scheduled',
      notes,
      symptomsRecorded: symptomsRecorded ?? false,
      followUpDueAt,
      isSynthetic: patient.isSynthetic,
    });
    await writeAuditLog({
      req,
      actor: req.user,
      action: 'create',
      resourceType: 'Screening',
      resourceId: screening._id,
      reasonCode: 'offline_sync',
    });
    return { resourceType: 'Screening', resourceId: String(screening._id) };
  }

  throw new HttpError(400, 'This saved item cannot be synced.', 'UNSUPPORTED_SYNC_OPERATION');
}

async function applyOne(operation, req) {
  const payloadHash = hashPayload(operation.type, operation.payload);
  let syncRecord;
  try {
    syncRecord = await SyncOperation.create({
      clientOpId: operation.clientOpId,
      actorRef: req.user?._id,
      operation:
        operation.type === 'learning_progress' || operation.type === 'consultation_note'
          ? 'update'
          : 'create',
      entityType: operation.type,
      payloadHash,
      status: 'processing',
      submittedAt: operation.createdAt,
      isSynthetic:
        operation.type === 'patient_registration' || operation.type === 'screening_draft'
          ? true
          : (req.user?.isSynthetic ?? false),
    });
  } catch (error) {
    if (error.code !== 11000) throw error;
    syncRecord = await SyncOperation.findOne({ clientOpId: operation.clientOpId });
    if (!syncRecord) throw error;
    if (
      operation.type !== 'patient_registration' &&
      String(syncRecord.actorRef || '') !== String(req.user?._id || '')
    ) {
      return {
        clientOpId: operation.clientOpId,
        status: 'conflict',
        reason: 'This operation ID is already in use. Keep the saved item and contact support.',
        reasonCode: 'IDEMPOTENCY_CONFLICT',
      };
    }
    if (syncRecord.payloadHash !== payloadHash || syncRecord.entityType !== operation.type) {
      return {
        clientOpId: operation.clientOpId,
        status: 'conflict',
        reason:
          'This operation ID was already used for different content. Keep both versions and choose which one to retry.',
        reasonCode: 'IDEMPOTENCY_CONFLICT',
      };
    }
    if (syncRecord.status === 'completed') {
      return {
        clientOpId: operation.clientOpId,
        status: 'duplicate',
        resourceType: syncRecord.resourceType,
        resourceId: syncRecord.resourceId,
      };
    }
    if (syncRecord.status === 'failed' || syncRecord.status === 'conflict') {
      return failedResult(
        operation,
        { message: syncRecord.failureMessage, code: syncRecord.failureCode },
        syncRecord.status,
      );
    }
    if (syncRecord.status === 'queued') {
      const claimed = await SyncOperation.findOneAndUpdate(
        { _id: syncRecord._id, status: 'queued' },
        {
          $set: { status: 'processing' },
          $unset: { failureCode: 1, failureMessage: 1 },
        },
        { new: true, runValidators: true },
      );
      if (claimed) {
        syncRecord = claimed;
      } else {
        return {
          clientOpId: operation.clientOpId,
          status: 'retry',
          reason: 'The operation is already being retried.',
        };
      }
    } else {
      return {
        clientOpId: operation.clientOpId,
        status: 'retry',
        reason: 'The operation is still being processed.',
      };
    }
  }

  try {
    const result = await applyOperation(operation, req);
    syncRecord.status = 'completed';
    syncRecord.completedAt = new Date();
    syncRecord.resourceType = result.resourceType;
    syncRecord.resourceId = result.resourceId;
    if (result.actorRef) syncRecord.actorRef = result.actorRef;
    await syncRecord.save();
    return { clientOpId: operation.clientOpId, status: 'completed', ...result };
  } catch (error) {
    const statusCode = error.statusCode || 500;
    const status =
      statusCode === 409
        ? 'conflict'
        : statusCode >= 500 || statusCode === 429
          ? 'retry'
          : 'failed';
    syncRecord.status = status === 'retry' ? 'queued' : status;
    syncRecord.failureCode = error.code || 'SYNC_OPERATION_FAILED';
    syncRecord.failureMessage =
      error.message || 'This item could not be synced. Review it and try again.';
    await syncRecord.save();
    return failedResult(operation, error, status);
  }
}

export const syncBatch = asyncHandler(async (req, res) => {
  const registrationOnly = req.body.operations.every(
    (operation) => operation.type === 'patient_registration',
  );
  if (registrationOnly && req.body.operations.length > 1) {
    throw new HttpError(400, 'Sync one registration at a time.', 'INVALID_SYNC_BATCH');
  }
  if (!registrationOnly && !req.user) {
    throw new HttpError(401, 'Sign in to sync saved items.', 'AUTHENTICATION_REQUIRED');
  }
  if (
    req.body.operations.some((operation) => operation.type === 'patient_registration') &&
    !registrationOnly
  ) {
    throw new HttpError(400, 'Registration must sync in its own batch.', 'INVALID_SYNC_BATCH');
  }

  const results = [];
  for (const operation of req.body.operations) {
    results.push(await applyOne(operation, req));
  }

  let refresh = { notifications: [], appointments: [] };
  if (req.user?.role === 'patient') {
    const patient = await Patient.findOne({ userRef: req.user._id }).select('_id');
    const [notifications, appointments] = await Promise.all([
      Notification.find({ userRef: req.user._id }).sort({ createdAt: -1 }).limit(50).lean(),
      patient
        ? Appointment.find({ patientRef: patient._id })
            .populate({ path: 'hospitalRef', select: 'name phone address' })
            .populate({ path: 'doctorRef', select: 'name' })
            .sort({ startsAt: -1 })
            .limit(50)
            .lean()
        : [],
    ]);
    if (patient) {
      await writeAuditLog({
        req,
        actor: req.user,
        action: 'read',
        resourceType: 'SyncRefresh',
        resourceId: patient._id,
        metadata: { recordsCount: notifications.length + appointments.length },
      });
    }
    refresh = { notifications, appointments };
  }
  res.json({ results, refresh, syncedAt: new Date().toISOString() });
});
