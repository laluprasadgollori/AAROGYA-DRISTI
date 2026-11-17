import {
  AiOutput,
  CareAssignment,
  ClinicalReview,
  Consent,
  Investigation,
  MediaAsset,
  Patient,
  Screening,
} from '../models/index.js';
import { appendClinicalReview } from '../services/clinicalReviewService.js';
import { writeAuditLog } from '../services/auditService.js';
import { requireActiveConsent } from '../services/consentService.js';
import {
  getDoctorAuthorizedPatientIds,
  requireDoctorAccess,
} from '../services/doctorAccessService.js';
import { createMediaAccessUrl } from '../services/mediaAccessService.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { HttpError } from '../utils/httpError.js';

function audit(req, action, resourceType, resourceId, metadata) {
  return writeAuditLog({
    req,
    actor: req.user,
    action,
    resourceType,
    resourceId,
    metadata,
  });
}

async function getAssignedPatientIds(user) {
  const assignments = await CareAssignment.find({
    assigneeRef: user._id,
    status: 'active',
  })
    .select('patientRef')
    .lean();
  if (!assignments.length) return [];
  const patients = await Patient.find({
    _id: { $in: assignments.map(({ patientRef }) => patientRef) },
    hospitalRef: user.hospitalRef || null,
  })
    .select('_id')
    .lean();
  return patients.map(({ _id }) => _id);
}

async function getAuthorizedScreening(screeningId, req) {
  const { user } = req;
  const screening = await Screening.findById(screeningId);
  if (!screening) {
    throw new HttpError(
      404,
      'Screening was not found. Return to your screening list.',
      'NOT_FOUND',
    );
  }
  const assignment = await CareAssignment.exists({
    patientRef: screening.patientRef,
    assigneeRef: user._id,
    status: 'active',
  });
  if (!assignment) {
    throw new HttpError(
      404,
      'Screening was not found. Return to your screening list.',
      'NOT_FOUND',
    );
  }
  const patient = await Patient.findById(screening.patientRef).select('hospitalRef').lean();
  if (!patient || String(patient.hospitalRef || '') !== String(user.hospitalRef || '')) {
    throw new HttpError(
      404,
      'Screening was not found. Return to your screening list.',
      'NOT_FOUND',
    );
  }
  if (user.role === 'doctor') {
    await requireDoctorAccess(req, screening.patientRef, 'clinical_case');
  }
  return screening;
}

export const listAssignedScreeningPatients = asyncHandler(async (req, res) => {
  const patientIds = await getAssignedPatientIds(req.user);
  const patients = patientIds.length
    ? await Patient.find({ _id: { $in: patientIds } })
        .select('name patientCode village')
        .sort({ name: 1 })
        .lean()
    : [];
  await audit(req, 'read', 'AssignedScreeningPatients', undefined, {
    patientIds: patients.map(({ _id }) => String(_id)),
    recordsCount: patients.length,
  });
  res.json({ patients });
});

export const listAssignedScreenings = asyncHandler(async (req, res) => {
  let patientIds = await getAssignedPatientIds(req.user);
  if (req.user.role === 'doctor') {
    const authorizedPatientIds = await getDoctorAuthorizedPatientIds(
      patientIds,
      req.user._id,
      'clinical_case',
    );
    patientIds = patientIds.filter((id) => authorizedPatientIds.has(String(id)));
  }
  const queueFilter =
    req.user.role === 'doctor' ? { status: { $in: ['completed', 'referred'] } } : {};
  const screenings = patientIds.length
    ? await Screening.find({ patientRef: { $in: patientIds }, ...queueFilter })
        .select('patientRef screenedAt status createdAt')
        .populate({ path: 'patientRef', select: 'name patientCode village' })
        .sort({ createdAt: -1 })
        .limit(50)
        .lean()
    : [];
  const screeningIds = screenings.map(({ _id }) => _id);
  const [aiOutputs, reviews] = screeningIds.length
    ? await Promise.all([
        AiOutput.find({ screeningRef: { $in: screeningIds } })
          .select('screeningRef state generatedAt notForClinicalUse')
          .sort({ generatedAt: -1 })
          .lean(),
        ClinicalReview.find({ screeningRef: { $in: screeningIds } })
          .select('screeningRef version decision signedAt')
          .sort({ version: -1 })
          .lean(),
      ])
    : [[], []];
  const latestAi = new Map();
  for (const output of aiOutputs) {
    if (!latestAi.has(String(output.screeningRef)))
      latestAi.set(String(output.screeningRef), output);
  }
  const latestReview = new Map();
  for (const review of reviews) {
    if (!latestReview.has(String(review.screeningRef)))
      latestReview.set(String(review.screeningRef), review);
  }
  await audit(req, 'read', 'ScreeningQueue', undefined, {
    screeningIds: screeningIds.map(String),
    recordsCount: screenings.length,
  });
  res.json({
    screenings: screenings.map((screening) => ({
      ...screening,
      latestAiOutput: latestAi.get(String(screening._id)) || null,
      latestReview: latestReview.get(String(screening._id)) || null,
    })),
  });
});

export const createScreening = asyncHandler(async (req, res) => {
  const patient = await Patient.findById(req.body.patientRef).select('_id isSynthetic');
  if (!patient) {
    throw new HttpError(404, 'Patient was not found. Choose an assigned patient.', 'NOT_FOUND');
  }
  const assignment = await CareAssignment.exists({
    patientRef: patient._id,
    assigneeRef: req.user._id,
    status: 'active',
  });
  if (!assignment) {
    throw new HttpError(404, 'Patient was not found. Choose an assigned patient.', 'NOT_FOUND');
  }

  await requireActiveConsent(req, patient._id, 'data_processing');
  await requireActiveConsent(req, patient._id, 'examination');
  const consent = await Consent.create({
    patientRef: patient._id,
    consentType: 'screening',
    status: 'granted',
    method: req.body.consentMethod,
    grantedAt: new Date(),
    recordedBy: req.user._id,
    isSynthetic: patient.isSynthetic,
  });
  const screening = await Screening.create({
    patientRef: patient._id,
    screenedBy: req.user._id,
    consentRef: consent._id,
    screeningType: req.body.screeningType,
    findings: req.body.findings,
    exposureHistory: req.body.exposureHistory,
    status: 'completed',
    screenedAt: new Date(),
    symptomsRecorded: Object.keys(req.body.findings).length > 0,
    notes: req.body.notes,
    isSynthetic: patient.isSynthetic,
  });
  await Promise.all([
    audit(req, 'create', 'Consent', consent._id, {
      patientId: String(patient._id),
      consentType: 'screening',
    }),
    audit(req, 'create', 'Screening', screening._id, {
      patientId: String(patient._id),
      consentId: String(consent._id),
    }),
  ]);
  res.status(201).json({ screening });
});

export const getScreeningReviewContext = asyncHandler(async (req, res) => {
  const screening = await getAuthorizedScreening(req.params.id, req);
  if (req.user.role === 'doctor' && !['completed', 'referred'].includes(screening.status)) {
    throw new HttpError(
      404,
      'Screening was not found. Return to your screening list.',
      'NOT_FOUND',
    );
  }
  const [patient, aiOutputs, reviews, mediaAssets, investigations] = await Promise.all([
    Patient.findById(screening.patientRef).select('name patientCode village age sex').lean(),
    AiOutput.find({ screeningRef: screening._id })
      .select('-overlay.objectKey')
      .sort({ generatedAt: -1 })
      .lean(),
    ClinicalReview.find({ screeningRef: screening._id })
      .populate({ path: 'signedBy', select: 'name' })
      .sort({ version: -1 })
      .lean(),
    MediaAsset.find({ screeningRef: screening._id })
      .select('bodySite contentType createdAt captureConsentRef')
      .sort({ createdAt: -1 })
      .lean(),
    Investigation.find({
      screeningRef: screening._id,
    })
      .select(
        'type details state classification advisedAt reportReceivedAt clinicianReviewedAt nextAction reportContentType reportFileName',
      )
      .sort({ advisedAt: -1 })
      .lean(),
  ]);
  const latestImagingConsent = await Consent.findOne({
    patientRef: screening.patientRef,
    consentType: 'imaging',
  })
    .sort({ createdAt: -1 })
    .select('_id status')
    .lean();
  const activeImagingConsents = new Set(
    latestImagingConsent?.status === 'granted' ? [String(latestImagingConsent._id)] : [],
  );
  const media = mediaAssets
    .filter(({ captureConsentRef }) => activeImagingConsents.has(String(captureConsentRef)))
    .map((asset) => ({
      id: String(asset._id),
      bodySite: asset.bodySite,
      contentType: asset.contentType,
      createdAt: asset.createdAt,
      ...createMediaAccessUrl(asset._id),
    }));
  await Promise.all([
    audit(req, 'read', 'Screening', screening._id, { patientId: String(screening.patientRef) }),
    audit(req, 'read', 'Patient', screening.patientRef),
    ...(latestImagingConsent
      ? [
          audit(req, 'read', 'Consent', latestImagingConsent._id, {
            patientId: String(screening.patientRef),
            consentType: 'imaging',
          }),
        ]
      : []),
    ...aiOutputs.map((output) => audit(req, 'read', 'AiOutput', output._id)),
    ...reviews.map((review) => audit(req, 'read', 'ClinicalReview', review._id)),
    ...investigations.map((item) => audit(req, 'read', 'Investigation', item._id)),
    ...media.map((item) => audit(req, 'read', 'MediaAsset', item.id)),
  ]);
  res.json({ screening, patient, aiOutputs, reviews, media, investigations });
});

export const signScreeningReview = asyncHandler(async (req, res) => {
  const screening = await getAuthorizedScreening(req.params.id, req);
  if (!['completed', 'referred'].includes(screening.status)) {
    throw new HttpError(
      409,
      'This screening is still a draft. Complete it with the patient’s consent before review.',
      'SCREENING_NOT_READY',
    );
  }
  if (!req.body.aiOutputRef && req.body.decision !== 'defer') {
    throw new HttpError(
      400,
      'Select an attached AI advisory result before agreeing or disagreeing with it.',
      'AI_ADVISORY_REQUIRED',
    );
  }
  if (req.body.aiOutputRef) {
    const linkedOutput = await AiOutput.exists({
      _id: req.body.aiOutputRef,
      screeningRef: screening._id,
      patientRef: screening.patientRef,
      notForClinicalUse: true,
    });
    if (!linkedOutput) {
      throw new HttpError(
        400,
        'The advisory result does not belong to this screening. Refresh and try again.',
        'INVALID_AI_OUTPUT',
      );
    }
  }

  const review = await appendClinicalReview(
    {
      screeningRef: screening._id,
      patientRef: screening.patientRef,
      aiOutputRef: req.body.aiOutputRef,
      decision: req.body.decision,
      conclusion: req.body.conclusion,
      nextSteps: req.body.nextSteps,
    },
    req.user._id,
    { isSynthetic: screening.isSynthetic },
  );
  await audit(req, 'create', 'ClinicalReview', review._id, {
    screeningId: String(screening._id),
    version: review.version,
  });
  res.status(201).json({ review });
});
