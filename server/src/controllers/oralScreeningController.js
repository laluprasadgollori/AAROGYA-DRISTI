import { createHash } from 'node:crypto';
import {
  AiOutput,
  Appointment,
  CareAssignment,
  ClinicalReview,
  Consent,
  Consultation,
  Investigation,
  MediaAsset,
  NavigationTask,
  Patient,
  Referral,
  Screening,
  User,
} from '../models/index.js';
import { env } from '../config/env.js';
import { createMediaAccessUrl } from '../services/mediaAccessService.js';
import { encryptAndStoreReport } from '../services/reportStorageService.js';
import { writeAuditLog } from '../services/auditService.js';
import { requireActiveConsent } from '../services/consentService.js';
import {
  getDoctorAuthorizedPatientIds,
  requireDoctorAccess,
} from '../services/doctorAccessService.js';
import {
  findScreeningPatientDuplicates,
  registerScreeningPatient as registerScreeningPatientRecord,
} from '../services/screeningRegistrationService.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { HttpError } from '../utils/httpError.js';

const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const REPORT_TYPES = new Set(['application/pdf', 'image/jpeg', 'image/png']);

function audit(req, action, resourceType, resourceId, metadata = {}) {
  return writeAuditLog({ req, actor: req.user, action, resourceType, resourceId, metadata });
}

async function assertAssignedPatient(patientId, req) {
  const { user } = req;
  const [patient, assignment] = await Promise.all([
    Patient.findOne({
      _id: patientId,
      hospitalRef: user.hospitalRef || null,
      isSynthetic: true,
    })
      .select('_id isSynthetic hospitalRef createdAt priorScreeningHistory priorReferralHistory')
      .lean(),
    CareAssignment.exists({
      patientRef: patientId,
      assigneeRef: user._id,
      status: 'active',
    }),
  ]);
  if (!patient || !assignment) {
    throw new HttpError(404, 'Case was not found in your active care assignments.', 'NOT_FOUND');
  }
  if (user.role === 'doctor') {
    await requireDoctorAccess(req, patient._id, 'clinical_case');
  }
  return patient;
}

async function assertAssignedScreening(screeningId, req) {
  const screening = await Screening.findById(screeningId);
  if (!screening)
    throw new HttpError(404, 'Screening was not found in your care assignments.', 'NOT_FOUND');
  await assertAssignedPatient(screening.patientRef, req);
  return screening;
}

function validateImage(buffer, contentType) {
  if (!IMAGE_TYPES.has(contentType) || !Buffer.isBuffer(buffer) || buffer.length < 16) {
    throw new HttpError(415, 'Upload a valid JPEG, PNG, or WebP image.', 'UNSUPPORTED_MEDIA_TYPE');
  }
  if (buffer.length > 10 * 1024 * 1024) {
    throw new HttpError(
      413,
      'The image is too large. Choose an image under 10 MB.',
      'FILE_TOO_LARGE',
    );
  }
  const isJpeg =
    contentType === 'image/jpeg' && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isPng =
    contentType === 'image/png' &&
    buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const isWebp =
    contentType === 'image/webp' &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP';
  if (!isJpeg && !isPng && !isWebp) {
    throw new HttpError(
      415,
      'The image contents do not match the selected file type.',
      'INVALID_MEDIA_CONTENT',
    );
  }
}

function validateReport(buffer, contentType) {
  if (!REPORT_TYPES.has(contentType) || !Buffer.isBuffer(buffer) || buffer.length < 16) {
    throw new HttpError(415, 'Upload a PDF, JPG, or PNG report.', 'UNSUPPORTED_MEDIA_TYPE');
  }
  if (buffer.length > 10 * 1024 * 1024) {
    throw new HttpError(
      413,
      'The report is too large. Choose a file under 10 MB.',
      'FILE_TOO_LARGE',
    );
  }
  const isPdf = contentType === 'application/pdf' && buffer.toString('ascii', 0, 5) === '%PDF-';
  const isJpeg =
    contentType === 'image/jpeg' && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isPng =
    contentType === 'image/png' &&
    buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (!isPdf && !isJpeg && !isPng) {
    throw new HttpError(
      415,
      'The report contents do not match the selected file type.',
      'INVALID_MEDIA_CONTENT',
    );
  }
}

export const findRegistrationDuplicates = asyncHandler(async (req, res) => {
  const matches = await findScreeningPatientDuplicates(req.body, req.user);
  await audit(req, 'read', 'PatientDuplicateCheck', undefined, {
    matches: matches.length,
    patientIds: matches.map(({ _id }) => String(_id)),
  });
  res.json({ matches });
});

export const registerScreeningPatient = asyncHandler(async (req, res) => {
  const result = await registerScreeningPatientRecord(req.body, req.user, req);
  res.status(result.created ? 201 : 200).json(result);
});

export const getScreeningImagingConsent = asyncHandler(async (req, res) => {
  const screening = await assertAssignedScreening(req.params.id, req);
  const consent = await Consent.findOne({
    patientRef: screening.patientRef,
    consentType: 'imaging',
  })
    .sort({ createdAt: -1 })
    .select('_id status')
    .lean();
  await audit(req, 'read', 'Consent', consent?._id, {
    patientId: String(screening.patientRef),
    screeningId: String(screening._id),
    consentType: 'imaging',
  });
  res.json({ granted: consent?.status === 'granted' });
});

export const uploadScreeningImage = asyncHandler(async (req, res) => {
  const screening = await assertAssignedScreening(req.params.id, req);
  await requireActiveConsent(req, screening.patientRef, 'data_processing');
  validateImage(req.body, req.get('content-type'));
  const bodySite = req.get('x-body-site');
  if (
    !['tongue', 'left_cheek', 'right_cheek', 'palate', 'gums', 'floor_of_mouth'].includes(bodySite)
  ) {
    throw new HttpError(
      400,
      'Choose the mouth area shown in the camera guide.',
      'INVALID_BODY_SITE',
    );
  }
  const imagingConsent = await Consent.findOne({
    patientRef: screening.patientRef,
    consentType: 'imaging',
  })
    .sort({ createdAt: -1 })
    .select('_id status')
    .lean();
  if (!imagingConsent || imagingConsent.status !== 'granted') {
    throw new HttpError(
      403,
      'Imaging consent is required before capturing or uploading photographs.',
      'IMAGING_CONSENT_REQUIRED',
    );
  }
  const objectKey = await encryptAndStoreReport(req.body);
  const mediaAsset = await MediaAsset.create({
    patientRef: screening.patientRef,
    screeningRef: screening._id,
    uploadedBy: req.user._id,
    objectKey,
    contentType: req.get('content-type'),
    sizeBytes: req.body.length,
    sha256: createHash('sha256').update(req.body).digest('hex'),
    captureConsentRef: imagingConsent._id,
    bodySite,
    isSynthetic: screening.isSynthetic,
  });
  await audit(req, 'create', 'MediaAsset', mediaAsset._id, {
    patientId: String(screening.patientRef),
    screeningId: String(screening._id),
    bodySite: mediaAsset.bodySite,
  });
  res.status(201).json({
    media: {
      id: String(mediaAsset._id),
      bodySite: mediaAsset.bodySite,
      contentType: mediaAsset.contentType,
      createdAt: mediaAsset.createdAt,
      ...createMediaAccessUrl(mediaAsset._id),
    },
  });
});

export const assessScreeningImage = asyncHandler(async (req, res) => {
  const screening = await assertAssignedScreening(req.params.id, req);
  const media = await MediaAsset.findOne({
    _id: req.params.mediaId,
    screeningRef: screening._id,
    patientRef: screening.patientRef,
    storageProvider: 'local',
  })
    .select('+objectKey contentType captureConsentRef')
    .lean();
  if (!media) throw new HttpError(404, 'Image was not found for this screening.', 'NOT_FOUND');
  const consent = await Consent.findOne({
    patientRef: media.patientRef,
    consentType: 'imaging',
  })
    .sort({ createdAt: -1 })
    .select('_id status')
    .lean();
  if (!consent || consent.status !== 'granted') {
    throw new HttpError(403, 'Active imaging consent is required.', 'IMAGING_CONSENT_REQUIRED');
  }
  const mediaConsent = await Consent.exists({
    _id: media.captureConsentRef,
    patientRef: media.patientRef,
    consentType: 'imaging',
    status: 'granted',
  });
  if (!mediaConsent)
    throw new HttpError(403, 'Active imaging consent is required.', 'IMAGING_CONSENT_REQUIRED');
  if (!env.AI_IMAGE_SERVICE_URL) {
    throw new HttpError(
      503,
      'The illustrative assessment service is not configured. Try again later.',
      'AI_SERVICE_UNAVAILABLE',
    );
  }

  const abort = new AbortController();
  const timeout = setTimeout(() => abort.abort(), 10000);
  let response;
  try {
    response = await fetch(new URL('/infer', env.AI_IMAGE_SERVICE_URL), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image_reference: String(media._id) }),
      signal: abort.signal,
    });
  } catch (error) {
    if (error.name === 'AbortError') {
      throw new HttpError(
        503,
        'The assessment service timed out. Try again later.',
        'AI_SERVICE_TIMEOUT',
      );
    }
    throw new HttpError(
      503,
      'The assessment service is unavailable. Try again later.',
      'AI_SERVICE_UNAVAILABLE',
    );
  } finally {
    clearTimeout(timeout);
  }
  if (!response.ok) {
    throw new HttpError(
      503,
      'The assessment service could not process this image. Try again later.',
      'AI_SERVICE_UNAVAILABLE',
    );
  }

  let result;
  try {
    result = await response.json();
  } catch {
    throw new HttpError(
      502,
      'The assessment service returned an unreadable response.',
      'INVALID_AI_RESPONSE',
    );
  }
  const allowedStates = ['insufficient_image', 'suspicious_for_review', 'no_suspicious_finding'];
  if (
    !allowedStates.includes(result.state) ||
    result.notForClinicalUse !== true ||
    typeof result.modelName !== 'string' ||
    typeof result.modelVersion !== 'string' ||
    typeof result.limitations !== 'string' ||
    (result.confidence != null &&
      (!Number.isFinite(result.confidence) || result.confidence < 0 || result.confidence > 1)) ||
    result.overlay != null
  ) {
    throw new HttpError(
      502,
      'The assessment service returned an invalid advisory result.',
      'INVALID_AI_RESPONSE',
    );
  }
  const output = await AiOutput.create({
    screeningRef: screening._id,
    patientRef: screening.patientRef,
    mediaAssetRef: media._id,
    modelName: result.modelName,
    modelVersion: result.modelVersion,
    notForClinicalUse: true,
    state: result.state,
    confidence: Number.isFinite(result.confidence) ? result.confidence : undefined,
    limitations: result.limitations,
    localisationProvided: false,
    isSynthetic: screening.isSynthetic,
  });
  await Promise.all([
    audit(req, 'read', 'MediaAsset', media._id, {
      patientId: String(screening.patientRef),
      screeningId: String(screening._id),
    }),
    audit(req, 'read', 'Consent', consent._id, {
      patientId: String(screening.patientRef),
      consentType: 'imaging',
    }),
    audit(req, 'create', 'AiOutput', output._id, {
      patientId: String(screening.patientRef),
      screeningId: String(screening._id),
      modelName: output.modelName,
      state: output.state,
      notForClinicalUse: true,
    }),
  ]);
  res.status(201).json({ output });
});

async function assignedPatientIds(user) {
  const assignments = await CareAssignment.find({ assigneeRef: user._id, status: 'active' })
    .select('patientRef')
    .lean();
  return assignments.map(({ patientRef }) => patientRef);
}

export const getDiagnosticQueue = asyncHandler(async (req, res) => {
  let patients = await assignedPatientIds(req.user);
  if (req.user.role === 'doctor') {
    const authorizedPatientIds = await getDoctorAuthorizedPatientIds(
      patients,
      req.user._id,
      'clinical_case',
    );
    patients = patients.filter((id) => authorizedPatientIds.has(String(id)));
  }
  const investigations = patients.length
    ? await Investigation.find({ patientRef: { $in: patients } })
        .select('-reportObjectKey')
        .populate({ path: 'patientRef', select: 'name patientCode village' })
        .sort({ updatedAt: -1 })
        .limit(50)
        .lean()
    : [];
  await audit(req, 'read', 'InvestigationQueue', undefined, {
    recordsCount: investigations.length,
    patientIds: investigations.map(({ patientRef }) => String(patientRef?._id || patientRef)),
  });
  res.json({ investigations });
});

export const createInvestigation = asyncHandler(async (req, res) => {
  const screening = await assertAssignedScreening(req.body.screeningRef, req);
  if (
    req.body.classification === 'pathology_confirmed' &&
    (req.body.type !== 'histopathology' || req.user.role !== 'doctor')
  ) {
    throw new HttpError(
      403,
      'Only a doctor may record a pathology-confirmed classification after histopathology.',
      'CLASSIFICATION_FORBIDDEN',
    );
  }
  const investigation = await Investigation.create({
    patientRef: screening.patientRef,
    screeningRef: screening._id,
    advisedBy: req.user._id,
    classifiedBy: req.user._id,
    classificationSignedBy: req.user._id,
    classificationSignedAt: new Date(),
    updatedBy: req.user._id,
    hospitalRef: req.user.hospitalRef,
    type: req.body.type,
    details: req.body.details,
    state: req.body.state,
    classification: req.body.classification,
    classificationSource:
      req.body.classification === 'pathology_confirmed' ? 'pathology' : 'clinician',
    nextAction: req.body.nextAction,
    isSynthetic: screening.isSynthetic,
  });
  const navigator = screening.hospitalRef
    ? await User.findOne({
        role: 'navigator',
        isActive: true,
        hospitalRef: screening.hospitalRef,
      }).select('_id')
    : null;
  const navigationTask = await NavigationTask.create({
    patientRef: screening.patientRef,
    assignedTo: navigator?._id,
    scopeHospitalRef: screening.hospitalRef,
    createdBy: req.user._id,
    type: 'investigation',
    priority: req.body.classification === 'screen_positive' ? 'priority' : 'routine',
    investigationRef: investigation._id,
    dueAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    notes: 'Coordinate the advised investigation and track the report status.',
    isSynthetic: screening.isSynthetic,
  });
  await audit(req, 'create', 'NavigationTask', navigationTask._id, {
    investigationId: String(investigation._id),
    reasonCode: 'investigation_follow_up',
  });
  await audit(req, 'create', 'Investigation', investigation._id, {
    patientId: String(screening.patientRef),
    screeningId: String(screening._id),
  });
  res.status(201).json({ investigation });
});

export const updateInvestigation = asyncHandler(async (req, res) => {
  const investigation = await Investigation.findById(req.params.id);
  if (!investigation) throw new HttpError(404, 'Investigation was not found.', 'NOT_FOUND');
  await assertAssignedPatient(investigation.patientRef, req);
  if (req.body.classification && req.user.role !== 'doctor') {
    throw new HttpError(
      403,
      'Only a doctor can change a clinical classification.',
      'CLASSIFICATION_FORBIDDEN',
    );
  }
  if (
    req.body.classification === 'pathology_confirmed' &&
    investigation.type !== 'histopathology'
  ) {
    throw new HttpError(
      400,
      'Pathology confirmation requires a histopathology investigation.',
      'INVALID_CLASSIFICATION',
    );
  }
  investigation.changeHistory.push({
    version: investigation.version,
    changedBy: req.user._id,
    changedAt: new Date(),
    state: investigation.state,
    classification: investigation.classification,
    nextAction: investigation.nextAction,
  });
  investigation.version += 1;
  Object.assign(investigation, req.body);
  investigation.updatedBy = req.user._id;
  if (req.body.classification) {
    investigation.classifiedBy = req.user._id;
    investigation.classificationSignedBy = req.user._id;
    investigation.classificationSignedAt = new Date();
    investigation.classificationSource =
      req.body.classification === 'pathology_confirmed' ? 'pathology' : 'clinician';
  }
  if (req.body.state === 'report_received') investigation.reportReceivedAt = new Date();
  if (req.body.state === 'clinician_reviewed') investigation.clinicianReviewedAt = new Date();
  await investigation.save();
  if (req.body.state === 'clinician_reviewed' || req.body.state === 'next_action') {
    const pendingTasks = await NavigationTask.find({
      investigationRef: investigation._id,
      type: 'investigation',
      status: { $in: ['open', 'in_progress'] },
    })
      .select('_id')
      .lean();
    if (pendingTasks.length) {
      await NavigationTask.updateMany(
        { _id: { $in: pendingTasks.map(({ _id }) => _id) } },
        { $set: { status: 'completed', completedAt: new Date() } },
      );
      await Promise.all(
        pendingTasks.map(({ _id }) =>
          audit(req, 'update', 'NavigationTask', _id, {
            investigationId: String(investigation._id),
            status: 'completed',
          }),
        ),
      );
    }
    const existingTreatmentTask = await NavigationTask.exists({
      investigationRef: investigation._id,
      type: 'treatment_linkage',
      status: { $ne: 'cancelled' },
    });
    if (req.body.nextAction && req.body.state === 'clinician_reviewed' && !existingTreatmentTask) {
      const navigator = investigation.hospitalRef
        ? await User.findOne({
            role: 'navigator',
            isActive: true,
            hospitalRef: investigation.hospitalRef,
          }).select('_id')
        : null;
      const treatmentTask = await NavigationTask.create({
        patientRef: investigation.patientRef,
        assignedTo: navigator?._id,
        scopeHospitalRef: investigation.hospitalRef,
        createdBy: req.user._id,
        type: 'treatment_linkage',
        priority: investigation.classification === 'screen_positive' ? 'priority' : 'routine',
        investigationRef: investigation._id,
        dueAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
        notes: 'Coordinate the clinician-recorded next care step and track treatment milestones.',
        isSynthetic: investigation.isSynthetic,
      });
      await audit(req, 'create', 'NavigationTask', treatmentTask._id, {
        investigationId: String(investigation._id),
        reasonCode: 'clinician_next_action_follow_up',
      });
    }
  }
  await audit(req, 'update', 'Investigation', investigation._id, {
    patientId: String(investigation.patientRef),
    state: investigation.state,
    classification: investigation.classification,
  });
  res.json({ investigation });
});

export const uploadInvestigationReport = asyncHandler(async (req, res) => {
  const investigation = await Investigation.findById(req.params.id);
  if (!investigation) throw new HttpError(404, 'Investigation was not found.', 'NOT_FOUND');
  await assertAssignedPatient(investigation.patientRef, req);
  validateReport(req.body, req.get('content-type'));
  const objectKey = await encryptAndStoreReport(req.body);
  investigation.reportObjectKey = objectKey;
  investigation.reportContentType = req.get('content-type');
  investigation.reportFileName = String(req.get('x-file-name') || 'diagnostic-report')
    .replace(/[^\w.-]/g, '_')
    .slice(0, 160);
  investigation.reportUploadedBy = req.user._id;
  investigation.updatedBy = req.user._id;
  investigation.changeHistory.push({
    version: investigation.version,
    changedBy: req.user._id,
    changedAt: new Date(),
    state: investigation.state,
    classification: investigation.classification,
    nextAction: investigation.nextAction,
  });
  investigation.version += 1;
  investigation.reportReceivedAt = new Date();
  investigation.state = 'report_received';
  await investigation.save();
  await audit(req, 'create', 'InvestigationReport', investigation._id, {
    patientId: String(investigation.patientRef),
    contentType: investigation.reportContentType,
  });
  const safeInvestigation = investigation.toObject({ transform: true });
  delete safeInvestigation.reportObjectKey;
  res.status(201).json({ investigation: safeInvestigation });
});

export const getAssignedCaseTimeline = asyncHandler(async (req, res) => {
  const patient = await assertAssignedPatient(req.params.id, req);
  const [
    screenings,
    consents,
    media,
    outputs,
    reviews,
    investigations,
    appointments,
    referrals,
    consultations,
  ] = await Promise.all([
    Screening.find({ patientRef: patient._id }).sort({ createdAt: 1 }).lean(),
    Consent.find({ patientRef: patient._id })
      .select('consentType status method grantedAt revokedAt createdAt')
      .lean(),
    MediaAsset.find({ patientRef: patient._id })
      .select('screeningRef bodySite contentType createdAt')
      .lean(),
    AiOutput.find({ patientRef: patient._id })
      .select('screeningRef modelName modelVersion state notForClinicalUse generatedAt limitations')
      .lean(),
    ClinicalReview.find({ patientRef: patient._id })
      .select('screeningRef version decision conclusion nextSteps signedBy signedAt')
      .lean(),
    Investigation.find({ patientRef: patient._id })
      .select(
        'screeningRef type state classification advisedAt reportReceivedAt clinicianReviewedAt nextAction version changeHistory advisedBy updatedBy classificationSignedBy classificationSignedAt',
      )
      .populate({ path: 'changeHistory.changedBy', select: 'name role' })
      .populate({ path: 'advisedBy', select: 'name role' })
      .populate({ path: 'updatedBy', select: 'name role' })
      .populate({ path: 'classificationSignedBy', select: 'name role' })
      .lean(),
    Appointment.find({ patientRef: patient._id })
      .select('startsAt status type mode createdAt')
      .lean(),
    Referral.find({ patientRef: patient._id })
      .select('referenceNumber status urgency referredAt destinationName')
      .lean(),
    Consultation.find({ patientRef: patient._id })
      .select('startedAt endedAt status mode createdAt')
      .lean(),
  ]);
  const events = [
    {
      type: 'registration',
      occurredAt: patient.createdAt,
      priorScreeningHistory: patient.priorScreeningHistory,
      priorReferralHistory: patient.priorReferralHistory,
    },
    ...consents.map((item) => ({
      type: 'consent',
      occurredAt: item.grantedAt || item.createdAt,
      ...item,
    })),
    ...screenings.map((item) => ({
      type: 'screening',
      occurredAt: item.screenedAt || item.createdAt,
      id: String(item._id),
      status: item.status,
    })),
    ...media.map((item) => ({
      type: 'image',
      occurredAt: item.createdAt,
      bodySite: item.bodySite,
    })),
    ...outputs.map((item) => ({ type: 'ai_output', occurredAt: item.generatedAt, ...item })),
    ...reviews.map((item) => ({ type: 'clinical_review', occurredAt: item.signedAt, ...item })),
    ...investigations.map((item) => ({
      type: 'investigation',
      occurredAt: item.advisedAt,
      ...item,
    })),
    ...appointments.map((item) => ({
      type: 'appointment',
      occurredAt: item.startsAt || item.createdAt,
      ...item,
    })),
    ...referrals.map((item) => ({ type: 'referral', occurredAt: item.referredAt, ...item })),
    ...consultations.map((item) => ({
      type: 'consultation',
      occurredAt: item.startedAt || item.createdAt,
      ...item,
    })),
  ].sort((a, b) => new Date(a.occurredAt) - new Date(b.occurredAt));
  await Promise.all([
    audit(req, 'read', 'CaseTimeline', patient._id, { recordsCount: events.length }),
    ...events.map((event) =>
      audit(req, 'read', 'CaseTimelineEvent', event._id, {
        patientId: String(patient._id),
        eventType: event.type,
      }),
    ),
  ]);
  res.json({ patientId: String(patient._id), events });
});
