import {
  AuditLog,
  AuthSession,
  BreakGlassAccess,
  CareAssignment,
  Consent,
  DataRequest,
  MediaAsset,
  Notification,
  Patient,
  Investigation,
  Report,
  RetentionPolicy,
  User,
} from '../models/index.js';
import { createPatientDuplicateHash } from '../models/Patient.js';
import { writeAuditLog } from '../services/auditService.js';
import { assertPatientDataAccess } from '../services/patientAccessService.js';
import { decryptData, encryptData } from '../services/encryptedDataService.js';
import { removeEncryptedReport } from '../services/reportStorageService.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { HttpError } from '../utils/httpError.js';

const BREAK_GLASS_DURATION_MS = 30 * 60 * 1000;

async function patientIdForUser(user) {
  const patient = await Patient.findOne({ userRef: user._id }).select('_id').lean();
  if (!patient) throw new HttpError(404, 'Your patient profile is unavailable.', 'NOT_FOUND');
  return String(patient._id);
}

async function assertConsentAccess(req, patientId) {
  return assertPatientDataAccess(req, patientId);
}

export const listConsents = asyncHandler(async (req, res) => {
  const patientId =
    req.query.patientId || (req.user.role === 'patient' ? await patientIdForUser(req.user) : null);
  if (!patientId)
    throw new HttpError(
      400,
      'Choose an assigned patient to view consent history.',
      'PATIENT_REQUIRED',
    );
  const { patient } = await assertConsentAccess(req, patientId);
  const consents = await Consent.find({ patientRef: patient._id })
    .select(
      'consentType status method grantedAt revokedAt recordedBy language version textVersion supersedesRef createdAt',
    )
    .sort({ createdAt: -1 })
    .limit(50)
    .populate('recordedBy', 'name role')
    .lean();
  await writeAuditLog({
    req,
    actor: req.user,
    action: 'read',
    resourceType: 'Consent',
    resourceId: patient._id,
    metadata: { patientId: String(patient._id), recordsCount: consents.length },
  });
  res.json({ consents });
});

export const grantConsent = asyncHandler(async (req, res) => {
  if (
    (req.user.role === 'patient' && req.body.method !== 'digital') ||
    (req.user.role !== 'patient' && req.body.method === 'digital')
  ) {
    throw new HttpError(
      400,
      'Patients record digital consent; staff record witnessed written or verbal consent.',
      'INVALID_CONSENT_METHOD',
    );
  }
  const patientId =
    req.body.patientId || (req.user.role === 'patient' ? await patientIdForUser(req.user) : null);
  if (!patientId)
    throw new HttpError(400, 'Choose an assigned patient to record consent.', 'PATIENT_REQUIRED');
  const { patient } = await assertConsentAccess(req, patientId);
  const previous = await Consent.findOne({
    patientRef: patient._id,
    consentType: req.body.consentType,
  })
    .sort({ createdAt: -1 })
    .select('_id status version');
  if (previous?.status === 'granted') {
    throw new HttpError(
      409,
      'This consent is already active. Withdraw it before recording a new version.',
      'CONSENT_ALREADY_ACTIVE',
    );
  }
  const consent = await Consent.create({
    patientRef: patient._id,
    consentType: req.body.consentType,
    status: 'granted',
    method: req.body.method,
    grantedAt: new Date(),
    recordedBy: req.user._id,
    language: req.body.language,
    textVersion: req.body.textVersion,
    version: (previous?.version || 0) + 1,
    supersedesRef: previous?._id,
    isSynthetic: patient.isSynthetic,
  });
  await writeAuditLog({
    req,
    actor: req.user,
    action: 'create',
    resourceType: 'Consent',
    resourceId: consent._id,
    metadata: {
      patientId: String(patient._id),
      consentType: consent.consentType,
      version: consent.version,
    },
  });
  res.status(201).json({ consent });
});

export const withdrawConsent = asyncHandler(async (req, res) => {
  const previous = await Consent.findById(req.params.id);
  if (!previous) throw new HttpError(404, 'Consent record was not found.', 'NOT_FOUND');
  const { patient } = await assertConsentAccess(req, previous.patientRef);
  const latest = await Consent.findOne({
    patientRef: patient._id,
    consentType: previous.consentType,
  })
    .sort({ createdAt: -1 })
    .select('_id status version');
  if (String(latest?._id) !== String(previous._id) || previous.status !== 'granted') {
    throw new HttpError(
      409,
      'Only the current active consent can be withdrawn.',
      'CONSENT_NOT_ACTIVE',
    );
  }
  const consent = await Consent.create({
    patientRef: patient._id,
    consentType: previous.consentType,
    status: 'revoked',
    method: previous.method,
    revokedAt: new Date(),
    recordedBy: req.user._id,
    language: previous.language,
    textVersion: previous.textVersion,
    version: previous.version + 1,
    supersedesRef: previous._id,
    isSynthetic: patient.isSynthetic,
  });
  await writeAuditLog({
    req,
    actor: req.user,
    action: 'update',
    resourceType: 'Consent',
    resourceId: consent._id,
    metadata: {
      patientId: String(patient._id),
      consentType: consent.consentType,
      version: consent.version,
      reasonCode: 'consent_withdrawn',
    },
  });
  res.json({ consent });
});

export const requestBreakGlass = asyncHandler(async (req, res) => {
  if (!['doctor', 'health_worker'].includes(req.user.role)) {
    throw new HttpError(
      403,
      'Only clinical staff can request emergency read-only access.',
      'FORBIDDEN',
    );
  }
  const patient = await Patient.findById(req.body.patientId).select('_id hospitalRef isSynthetic');
  if (
    !patient ||
    !req.user.hospitalRef ||
    String(patient.hospitalRef || '') !== String(req.user.hospitalRef)
  ) {
    throw new HttpError(404, 'Patient record was not found in your hospital scope.', 'NOT_FOUND');
  }
  const now = new Date();
  const access = await BreakGlassAccess.create({
    patientRef: patient._id,
    userRef: req.user._id,
    reasonCiphertext: encryptData(req.body.reason),
    grantedAt: now,
    expiresAt: new Date(now.getTime() + BREAK_GLASS_DURATION_MS),
    isSynthetic: patient.isSynthetic,
  });
  const assignments = await CareAssignment.find({
    patientRef: patient._id,
    status: 'active',
  })
    .populate({ path: 'assigneeRef', match: { role: 'doctor', isActive: true }, select: '_id' })
    .select('assigneeRef');
  const admins = await User.find({ role: 'super_admin', isActive: true }).select('_id');
  const recipientIds = new Set([
    ...admins.map(({ _id }) => String(_id)),
    ...assignments
      .filter(({ assigneeRef }) => assigneeRef)
      .map(({ assigneeRef }) => String(assigneeRef._id)),
  ]);
  await Promise.all(
    [...recipientIds].map((id) =>
      Notification.create({
        userRef: id,
        type: 'system',
        title: 'Emergency record access started',
        body: 'A clinician started temporary, read-only emergency access. Review the audit history.',
        language: 'en',
        isSynthetic: patient.isSynthetic,
      }),
    ),
  );
  await writeAuditLog({
    req,
    actor: req.user,
    action: 'break_glass',
    severity: 'high',
    resourceType: 'BreakGlassAccess',
    resourceId: access._id,
    metadata: {
      patientId: String(patient._id),
      expiresAt: access.expiresAt,
      notifiedRole: 'super_admin',
      reasonCode: 'emergency_read_only_access',
    },
  });
  res.status(201).json({
    access: { id: String(access._id), expiresAt: access.expiresAt, mode: 'read_only' },
  });
});

export const getOwnAccessHistory = asyncHandler(async (req, res) => {
  const patientId = await patientIdForUser(req.user);
  const entries = await AuditLog.find({
    $or: [{ resourceId: patientId }, { 'metadata.patientId': patientId }],
  })
    .select('actorRole action resourceType result occurredAt severity')
    .sort({ occurredAt: -1 })
    .limit(50)
    .lean();
  await writeAuditLog({
    req,
    actor: req.user,
    action: 'read',
    resourceType: 'PatientAccessHistory',
    resourceId: patientId,
    metadata: { patientId, recordsCount: entries.length },
  });
  res.json({ entries });
});

export const createDataRequest = asyncHandler(async (req, res) => {
  const patientId = await patientIdForUser(req.user);
  if (!patientId)
    throw new HttpError(400, 'Choose an assigned patient for this request.', 'PATIENT_REQUIRED');
  const { patient } = await assertPatientDataAccess(req, patientId);
  const pending = await DataRequest.exists({ patientRef: patient._id, status: 'pending' });
  if (pending)
    throw new HttpError(409, 'A data rights request is already being reviewed.', 'REQUEST_PENDING');
  const request = await DataRequest.create({
    patientRef: patient._id,
    requestedBy: req.user._id,
    requestType: req.body.requestType,
    ...(req.body.requestType === 'correction'
      ? { payloadCiphertext: encryptData(req.body.changes) }
      : {}),
    isSynthetic: patient.isSynthetic,
  });
  await writeAuditLog({
    req,
    actor: req.user,
    action: 'data_request',
    resourceType: 'PatientDataRequest',
    resourceId: request._id,
    metadata: {
      patientId: String(patient._id),
      requestType: request.requestType,
      fieldNames: Object.keys(req.body.changes || {}),
    },
  });
  res.status(201).json({
    request: { id: String(request._id), requestType: request.requestType, status: request.status },
  });
});

export const listOwnDataRequests = asyncHandler(async (req, res) => {
  const patientId = await patientIdForUser(req.user);
  const requests = await DataRequest.find({
    patientRef: patientId,
    requestedBy: req.user._id,
  })
    .select('requestType status decisionReason decidedAt completedAt createdAt')
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();
  await writeAuditLog({
    req,
    actor: req.user,
    action: 'read',
    resourceType: 'PatientDataRequest',
    resourceId: patientId,
    metadata: { patientId, recordsCount: requests.length },
  });
  res.json({ requests });
});

export const listDataRequests = asyncHandler(async (_req, res) => {
  const requests = await DataRequest.find()
    .select(
      'patientRef requestedBy requestType status decisionBy decidedAt decisionReason createdAt completedAt',
    )
    .populate('requestedBy', 'name role')
    .sort({ createdAt: 1 })
    .limit(50)
    .lean();
  await writeAuditLog({
    req: _req,
    actor: _req.user,
    action: 'read',
    resourceType: 'PatientDataRequest',
    metadata: { recordsCount: requests.length },
  });
  res.json({ requests });
});

export const decideDataRequest = asyncHandler(async (req, res) => {
  const request = await DataRequest.findOne({ _id: req.params.id, status: 'pending' }).select(
    '+payloadCiphertext',
  );
  if (!request) throw new HttpError(404, 'Pending data request was not found.', 'NOT_FOUND');
  const patient = await Patient.findById(request.patientRef);
  if (!patient) throw new HttpError(404, 'The related patient record is unavailable.', 'NOT_FOUND');
  request.decisionBy = req.user._id;
  request.decidedAt = new Date();
  request.decisionReason = req.body.reason;
  if (req.body.decision === 'reject') {
    request.status = 'rejected';
  } else if (request.requestType === 'correction') {
    const changes = decryptData(request.payloadCiphertext);
    Object.assign(patient, changes);
    if (['name', 'dob', 'age', 'village', 'phone'].some((field) => field in changes)) {
      patient.duplicateDetectionHash = createPatientDuplicateHash(patient);
    }
    await patient.save();
    request.status = 'completed';
    request.completedAt = new Date();
  } else {
    const assets = await MediaAsset.find({ patientRef: patient._id })
      .select('+objectKey storageProvider')
      .lean();
    if (assets.some(({ storageProvider }) => storageProvider !== 'local')) {
      throw new HttpError(
        503,
        'This record uses an external storage provider. Ask the storage administrator to complete the approved deletion workflow.',
        'EXTERNAL_STORAGE_ERASURE_REQUIRED',
      );
    }
    const investigations = await Investigation.find({ patientRef: patient._id })
      .select('+reportObjectKey')
      .lean();
    const reports = await Report.find({ patientRef: patient._id })
      .select('+encryptedObjectKey')
      .lean();
    await Promise.all([
      ...assets
        .filter(({ storageProvider, objectKey }) => storageProvider === 'local' && objectKey)
        .map(({ objectKey }) => removeEncryptedReport(objectKey)),
      ...investigations
        .filter(({ reportObjectKey }) => reportObjectKey)
        .map(({ reportObjectKey }) => removeEncryptedReport(reportObjectKey)),
      ...reports
        .filter(({ encryptedObjectKey }) => encryptedObjectKey)
        .map(({ encryptedObjectKey }) => removeEncryptedReport(encryptedObjectKey)),
    ]);
    await MediaAsset.deleteMany({ patientRef: patient._id });
    await Investigation.updateMany(
      { patientRef: patient._id },
      { $unset: { reportObjectKey: 1, reportFileName: 1, reportContentType: 1 } },
    );
    await Report.deleteMany({ patientRef: patient._id });
    patient.name = 'Deleted Patient';
    patient.phone = `+910000${String(patient._id).slice(-6)}`;
    patient.age = 0;
    patient.dob = undefined;
    patient.sex = 'unknown';
    patient.village = 'Removed';
    patient.habitation = undefined;
    patient.gramPanchayat = undefined;
    patient.mandal = undefined;
    patient.phc = undefined;
    patient.emergencyContact = undefined;
    patient.exposureHistory = undefined;
    patient.symptoms = undefined;
    patient.priorScreeningHistory = undefined;
    patient.priorReferralHistory = undefined;
    patient.userRef = undefined;
    patient.erasedAt = new Date();
    patient.isErased = true;
    patient.duplicateDetectionHash = createPatientDuplicateHash(patient);
    await patient.save();
    request.status = 'completed';
    request.completedAt = new Date();
    const erasedUser = await User.findOne({ _id: request.requestedBy, role: 'patient' });
    if (erasedUser) {
      erasedUser.name = 'Deleted User';
      erasedUser.email = `erased-${erasedUser._id}@invalid.local`;
      erasedUser.phone = undefined;
      erasedUser.isActive = false;
      await erasedUser.save();
      await AuthSession.updateMany(
        { userRef: erasedUser._id, revokedAt: null },
        { $set: { revokedAt: new Date(), revokeReason: 'erasure_request' } },
      );
    }
  }
  await request.save();
  await writeAuditLog({
    req,
    actor: req.user,
    action: 'data_request',
    resourceType: 'PatientDataRequest',
    resourceId: request._id,
    metadata: {
      patientId: String(patient._id),
      requestType: request.requestType,
      decision: req.body.decision === 'approve' ? 'completed' : 'rejected',
    },
  });
  res.json({ request: { id: String(request._id), status: request.status } });
});

export const getRetentionPolicy = asyncHandler(async (_req, res) => {
  const policy =
    (await RetentionPolicy.findOne({ key: 'global' }).lean()) || new RetentionPolicy().toObject();
  await writeAuditLog({
    req: _req,
    actor: _req.user,
    action: 'read',
    resourceType: 'RetentionPolicy',
  });
  res.json({ policy });
});

export const updateRetentionPolicy = asyncHandler(async (req, res) => {
  const policy = await RetentionPolicy.findOneAndUpdate(
    { key: 'global' },
    { $set: { periods: req.body.periods, updatedBy: String(req.user._id) } },
    { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true },
  );
  await writeAuditLog({
    req,
    actor: req.user,
    action: 'update',
    resourceType: 'RetentionPolicy',
    resourceId: policy._id,
  });
  res.json({ policy });
});
