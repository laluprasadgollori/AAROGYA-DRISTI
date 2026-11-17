import mongoose from 'mongoose';
import {
  Appointment,
  CareAssignment,
  Consultation,
  DoctorAccessConsent,
  DoctorProfile,
  Notification,
  Patient,
  Prescription,
  SlotTemplate,
} from '../models/index.js';
import { getDoctorAccessState } from '../services/doctorAccessService.js';
import { assertPatientDataAccess } from '../services/patientAccessService.js';
import { writeAuditLog } from '../services/auditService.js';
import { sendNonSensitiveNotification } from '../services/notificationTemplates.js';
import { decryptData, encryptData } from '../services/encryptedDataService.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { HttpError } from '../utils/httpError.js';

function audit(req, action, resourceType, resourceId, metadata = {}) {
  return writeAuditLog({
    req,
    actor: req.user,
    action,
    resourceType,
    resourceId,
    metadata,
  });
}

function latestByRequest(events) {
  const latest = new Map();
  for (const event of events) {
    if (!latest.has(String(event.requestId))) latest.set(String(event.requestId), event);
  }
  return [...latest.values()];
}

export const getDoctorDashboard = asyncHandler(async (req, res) => {
  const profile = await DoctorProfile.findOne({ userRef: req.user._id, isActive: true })
    .populate({ path: 'hospitalRef', select: 'name' })
    .lean();
  if (!profile) {
    throw new HttpError(
      404,
      'Your active doctor profile is unavailable. Contact your hospital administrator.',
      'DOCTOR_PROFILE_NOT_FOUND',
    );
  }

  const now = new Date();
  const patientIds = await CareAssignment.find({ assigneeRef: req.user._id, status: 'active' })
    .select('patientRef')
    .limit(50)
    .lean()
    .then((rows) => rows.map(({ patientRef }) => patientRef));
  const [appointments, consultationCount, prescriptionCount, availability, notificationCount] =
    await Promise.all([
      Appointment.find({
        doctorRef: req.user._id,
        startsAt: { $gte: new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000) },
      })
        .select('status startsAt')
        .sort({ startsAt: 1 })
        .limit(100)
        .lean(),
      Consultation.countDocuments({ doctorRef: req.user._id }),
      Prescription.countDocuments({ clinicianRef: req.user._id }),
      SlotTemplate.find({
        doctorRef: req.user._id,
        hospitalRef: profile.hospitalRef._id,
        isActive: true,
      })
        .select('department weekdays startTime endTime slotLengthMinutes')
        .sort({ department: 1, startTime: 1 })
        .limit(20)
        .lean(),
      Notification.countDocuments({ userRef: req.user._id, readAt: null }),
    ]);

  const patientCount = await Patient.countDocuments({
    _id: { $in: patientIds },
    hospitalRef: req.user.hospitalRef || null,
  });
  const currentAppointments = appointments.filter(
    ({ status, startsAt }) =>
      ['requested', 'scheduled'].includes(status) && new Date(startsAt) >= now,
  );
  await audit(req, 'read', 'DoctorDashboard', req.user._id, {
    recordsCount: patientCount + appointments.length + availability.length,
  });

  res.json({
    doctor: {
      id: String(req.user._id),
      doctorId: profile.registrationNumber || null,
      name: req.user.name,
      doctorType: req.user.doctorType,
      qualification: profile.qualification || null,
      specialization: profile.specialities || [],
      hospitalName: profile.hospitalRef.name,
      department: profile.department || availability[0]?.department || null,
      experienceYears: profile.experienceYears ?? null,
      availability,
    },
    overview: {
      assignedPatients: patientCount,
      appointmentRequests: currentAppointments.filter(({ status }) => status === 'requested').length,
      confirmedAppointments: currentAppointments.filter(({ status }) => status === 'scheduled').length,
      consultationHistory: consultationCount,
      prescriptions: prescriptionCount,
      unreadNotifications: notificationCount,
    },
  });
});

export const listDoctorPatients = asyncHandler(async (req, res) => {
  const assignments = await CareAssignment.find({ assigneeRef: req.user._id, status: 'active' })
    .select('patientRef')
    .limit(50)
    .lean();
  const patients = assignments.length
    ? await Patient.find({
        _id: { $in: assignments.map(({ patientRef }) => patientRef) },
        hospitalRef: req.user.hospitalRef || null,
      })
        .select('name patientCode village')
        .sort({ name: 1 })
        .lean()
    : [];
  const patientIds = patients.map(({ _id }) => _id);
  const events = patientIds.length
    ? await DoctorAccessConsent.find({
        patientRef: { $in: patientIds },
        doctorRef: req.user._id,
      })
        .sort({ createdAt: -1, version: -1 })
        .limit(500)
        .select('+purposeCiphertext')
        .lean()
    : [];
  const latest = latestByRequest(events);
  const byPatient = new Map();
  for (const event of latest) {
    const key = String(event.patientRef);
    if (!byPatient.has(key)) byPatient.set(key, []);
    byPatient.get(key).push({
      requestId: String(event.requestId),
      scope: event.scope,
      purpose: decryptData(event.purposeCiphertext),
      status: event.status,
      requestedAt: event.requestedAt,
      decidedAt: event.decidedAt || null,
      revokedAt: event.revokedAt || null,
    });
  }
  await audit(req, 'read', 'DoctorAssignedPatients', undefined, {
    recordsCount: patients.length,
  });
  res.json({
    patients: patients.map((patient) => ({
      id: String(patient._id),
      name: patient.name,
      patientCode: patient.patientCode,
      village: patient.village,
      access: byPatient.get(String(patient._id)) || [],
    })),
  });
});

export const requestDoctorAccess = asyncHandler(async (req, res) => {
  const { patient } = await assertPatientDataAccess(req, req.body.patientId);
  if (req.user.role !== 'doctor' || !req.user.hospitalRef) {
    throw new HttpError(403, 'Only an assigned doctor can request patient access.', 'FORBIDDEN');
  }
  const profile = await DoctorProfile.findOne({
    userRef: req.user._id,
    hospitalRef: req.user.hospitalRef,
    isActive: true,
  }).select('_id');
  if (!profile) {
    throw new HttpError(403, 'An active hospital doctor profile is required.', 'FORBIDDEN');
  }
  const current = await getDoctorAccessState(patient._id, req.user._id, req.body.scope);
  if (current.some(({ status }) => status === 'pending')) {
    throw new HttpError(
      409,
      'An access request for this information is already awaiting the patient.',
      'ACCESS_REQUEST_PENDING',
    );
  }
  if (current.some(({ status }) => status === 'approved')) {
    throw new HttpError(
      409,
      'You already have active patient approval for this information.',
      'ACCESS_ALREADY_APPROVED',
    );
  }

  const requestedAt = new Date();
  const accessRequest = await DoctorAccessConsent.create({
    requestId: new mongoose.Types.ObjectId(),
    patientRef: patient._id,
    doctorRef: req.user._id,
    hospitalRef: req.user.hospitalRef,
    scope: req.body.scope,
    purposeCiphertext: encryptData(req.body.purpose),
    status: 'pending',
    version: 1,
    recordedBy: req.user._id,
    requestedAt,
    language: req.body.language,
    isSynthetic: patient.isSynthetic,
  });
  await sendNonSensitiveNotification(patient.userRef, 'doctor_access_request', req.body.language);
  await audit(req, 'create', 'DoctorAccessConsent', accessRequest._id, {
    patientId: String(patient._id),
    requestType: 'doctor_access',
    consentType: accessRequest.scope,
  });
  res.status(201).json({
    request: {
      requestId: String(accessRequest.requestId),
      scope: accessRequest.scope,
      status: accessRequest.status,
      requestedAt: accessRequest.requestedAt,
    },
  });
});

export const listPatientDoctorAccess = asyncHandler(async (req, res) => {
  const patient = await Patient.findOne({ userRef: req.user._id }).select('_id');
  if (!patient) throw new HttpError(404, 'Your patient profile is unavailable.', 'NOT_FOUND');
  const events = await DoctorAccessConsent.find({ patientRef: patient._id })
    .sort({ createdAt: -1, version: -1 })
    .limit(500)
    .select('+purposeCiphertext')
    .populate({ path: 'doctorRef', select: 'name doctorType' })
    .populate({ path: 'hospitalRef', select: 'name' })
    .lean();
  const requests = latestByRequest(events).map((event) => ({
    id: String(event.requestId),
    doctor: event.doctorRef
      ? { name: event.doctorRef.name, doctorType: event.doctorRef.doctorType }
      : null,
    hospitalName: event.hospitalRef?.name || null,
    scope: event.scope,
    purpose: decryptData(event.purposeCiphertext),
    status: event.status,
    requestedAt: event.requestedAt,
    decidedAt: event.decidedAt || null,
    revokedAt: event.revokedAt || null,
  }));
  await audit(req, 'read', 'PatientDoctorAccessRequests', patient._id, {
    recordsCount: requests.length,
  });
  res.json({ requests });
});

export const listDoctorAccess = asyncHandler(async (req, res) => {
  const doctorProfile = await DoctorProfile.findOne({
    userRef: req.user._id,
    isActive: true,
  }).select('_id');
  if (!doctorProfile) throw new HttpError(404, 'Doctor profile was not found.', 'NOT_FOUND');
  const assignments = await CareAssignment.find({ assigneeRef: req.user._id, status: 'active' })
    .select('patientRef')
    .limit(50)
    .lean();
  const assignedIds = assignments.map(({ patientRef }) => patientRef);
  const events = assignedIds.length
    ? await DoctorAccessConsent.find({ doctorRef: req.user._id, patientRef: { $in: assignedIds } })
    .sort({ createdAt: -1, version: -1 })
    .limit(500)
    .select('+purposeCiphertext')
    .populate({ path: 'patientRef', select: 'name patientCode' })
    .populate({ path: 'hospitalRef', select: 'name' })
    .lean()
    : [];
  const requests = latestByRequest(events)
    .filter((event) => event.patientRef)
    .map((event) => ({
      id: String(event.requestId),
      patient: {
        id: String(event.patientRef._id),
        name: event.patientRef.name,
        patientCode: event.patientRef.patientCode,
      },
      hospitalName: event.hospitalRef?.name || null,
      scope: event.scope,
      purpose: decryptData(event.purposeCiphertext),
      status: event.status,
      requestedAt: event.requestedAt,
      decidedAt: event.decidedAt || null,
      revokedAt: event.revokedAt || null,
    }));
  await audit(req, 'read', 'DoctorAccessRequests', req.user._id, {
    recordsCount: requests.length,
  });
  res.json({ requests });
});

async function decidePatientAccess(req, status) {
  const latest = await DoctorAccessConsent.findOne({ requestId: req.params.id })
    .sort({ version: -1, createdAt: -1 })
    .select('+purposeCiphertext')
    .populate({ path: 'patientRef', select: 'userRef isSynthetic' });
  if (!latest || String(latest.patientRef?.userRef) !== String(req.user._id)) {
    throw new HttpError(404, 'Access request was not found.', 'NOT_FOUND');
  }
  if (latest.status !== 'pending') {
    throw new HttpError(
      409,
      'This request has already been decided. Refresh the consent centre.',
      'ACCESS_REQUEST_ALREADY_DECIDED',
    );
  }
  const decidedAt = new Date();
  const event = await DoctorAccessConsent.create({
    requestId: latest.requestId,
    patientRef: latest.patientRef._id,
    doctorRef: latest.doctorRef,
    hospitalRef: latest.hospitalRef,
    scope: latest.scope,
    purposeCiphertext: latest.purposeCiphertext,
    status,
    version: latest.version + 1,
    recordedBy: req.user._id,
    requestedAt: latest.requestedAt,
    decidedAt,
    language: latest.language,
    supersedesRef: latest._id,
    isSynthetic: latest.patientRef.isSynthetic,
  });
  await sendNonSensitiveNotification(
    latest.doctorRef,
    status === 'approved' ? 'doctor_access_approved' : 'doctor_access_rejected',
    latest.language,
  );
  await audit(req, 'update', 'DoctorAccessConsent', event._id, {
    requestType: 'doctor_access',
    consentType: event.scope,
    decision: status,
  });
  return event;
}

export const approveDoctorAccess = asyncHandler(async (req, res) => {
  res.json({ consent: presentDecision(await decidePatientAccess(req, 'approved')) });
});

export const rejectDoctorAccess = asyncHandler(async (req, res) => {
  res.json({ consent: presentDecision(await decidePatientAccess(req, 'rejected')) });
});

export const revokeDoctorAccess = asyncHandler(async (req, res) => {
  const latest = await DoctorAccessConsent.findOne({ requestId: req.params.id })
    .sort({ version: -1, createdAt: -1 })
    .select('+purposeCiphertext')
    .populate({ path: 'patientRef', select: 'userRef isSynthetic' });
  if (!latest || String(latest.patientRef?.userRef) !== String(req.user._id)) {
    throw new HttpError(404, 'Access approval was not found.', 'NOT_FOUND');
  }
  if (latest.status !== 'approved') {
    throw new HttpError(
      409,
      'Only active patient approval can be revoked.',
      'ACCESS_APPROVAL_NOT_ACTIVE',
    );
  }
  const revokedAt = new Date();
  const event = await DoctorAccessConsent.create({
    requestId: latest.requestId,
    patientRef: latest.patientRef._id,
    doctorRef: latest.doctorRef,
    hospitalRef: latest.hospitalRef,
    scope: latest.scope,
    purposeCiphertext: latest.purposeCiphertext,
    status: 'revoked',
    version: latest.version + 1,
    recordedBy: req.user._id,
    requestedAt: latest.requestedAt,
    decidedAt: latest.decidedAt,
    revokedAt,
    language: latest.language,
    supersedesRef: latest._id,
    isSynthetic: latest.patientRef.isSynthetic,
  });
  await sendNonSensitiveNotification(latest.doctorRef, 'doctor_access_revoked', latest.language);
  await audit(req, 'update', 'DoctorAccessConsent', event._id, {
    requestType: 'doctor_access',
    consentType: event.scope,
    reasonCode: 'patient_revoked_access',
  });
  res.json({ consent: presentDecision(event) });
});

function presentDecision(event) {
  return {
    requestId: String(event.requestId),
    scope: event.scope,
    status: event.status,
    version: event.version,
    requestedAt: event.requestedAt,
    decidedAt: event.decidedAt || null,
    revokedAt: event.revokedAt || null,
  };
}
