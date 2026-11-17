import mongoose from 'mongoose';
import {
  AiOutput,
  AiConfiguration,
  Appointment,
  CareAssignment,
  ClinicalReview,
  Consent,
  Consultation,
  DoctorProfile,
  Investigation,
  MediaAsset,
  NavigationTask,
  Patient,
  Prescription,
  Referral,
  Screening,
  SpecialistConsultationNote,
  User,
  VideoConsultationSession,
} from '../models/index.js';
import { readEncryptedReport } from '../services/reportStorageService.js';
import { createMediaAccessUrl, verifyMediaAccess } from '../services/mediaAccessService.js';
import { writeAuditLog } from '../services/auditService.js';
import {
  getDoctorAuthorizedPatientIds,
  requireDoctorAccess,
} from '../services/doctorAccessService.js';
import {
  acquireAppointmentScheduleLock,
  ensureAppointmentScheduleLocks,
} from '../services/appointmentScheduleLock.js';
import { assertPatientDataAccess } from '../services/patientAccessService.js';
import { requireActiveConsent } from '../services/consentService.js';
import {
  evaluateReferralPriorityRules,
  createReferralSlipPdf,
} from '../services/referralService.js';
import { activeVideoProvider, getVideoProvider } from '../services/videoProviderService.js';
import { sendNonSensitiveNotification } from '../services/notificationTemplates.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { HttpError } from '../utils/httpError.js';

const JOIN_EARLY_MS = 15 * 60 * 1000;
const JOIN_GRACE_MS = 30 * 60 * 1000;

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

export const createPrescription = asyncHandler(async (req, res) => {
  const { patient } = await requireDoctorAccess(req, req.body.patientId, 'prescriptions');
  const prescription = await Prescription.create({
    patientRef: patient._id,
    clinicianRef: req.user._id,
    clinicianName: req.user.name,
    items: req.body.items,
    notes: req.body.notes,
    isSynthetic: patient.isSynthetic,
  });
  await audit(req, 'create', 'Prescription', prescription._id, {
    patientId: String(patient._id),
    recordsCount: prescription.items.length,
  });
  await sendNonSensitiveNotification(
    patient.userRef,
    'prescription_available',
    patient.preferredLanguage,
  );
  res.status(201).json({ prescription });
});

async function canAccessConsultation(user, consultation) {
  if (user.role === 'doctor') {
    if (String(consultation.doctorRef) === String(user._id)) return true;
    return Boolean(
      await CareAssignment.exists({
        patientRef: consultation.patientRef,
        assigneeRef: user._id,
        status: 'active',
      }),
    );
  }
  if (user.role === 'patient') {
    return Boolean(await Patient.exists({ _id: consultation.patientRef, userRef: user._id }));
  }
  return false;
}

async function assertAvailableConsultationSlot(doctorId, startsAt, excludeAppointmentId, session) {
  const local = new Date(startsAt.getTime() + 330 * 60 * 1000);
  const minutes = local.getUTCHours() * 60 + local.getUTCMinutes();
  if (
    local.getUTCSeconds() !== 0 ||
    local.getUTCMilliseconds() !== 0 ||
    minutes < 9 * 60 ||
    minutes >= 17 * 60 ||
    (minutes - 9 * 60) % 30 !== 0
  ) {
    throw new HttpError(400, 'Choose an available 30-minute clinic slot.', 'INVALID_SLOT');
  }
  const conflictQuery = Appointment.exists({
    doctorRef: doctorId,
    startsAt: { $lt: new Date(startsAt.getTime() + 30 * 60 * 1000) },
    status: { $in: ['requested', 'scheduled'] },
    ...(excludeAppointmentId ? { _id: { $ne: excludeAppointmentId } } : {}),
    $or: [
      { endsAt: { $gt: startsAt } },
      {
        endsAt: { $exists: false },
        startsAt: { $gte: new Date(startsAt.getTime() - 4 * 60 * 60 * 1000) },
      },
    ],
  });
  if (session) conflictQuery.session(session);
  const conflict = await conflictQuery;
  if (conflict) throw new HttpError(409, 'That slot is no longer available.', 'SLOT_UNAVAILABLE');
}

async function getAssignedPatients(user) {
  const assignments = await CareAssignment.find({ assigneeRef: user._id, status: 'active' })
    .select('patientRef')
    .limit(50)
    .lean();
  if (!assignments.length) return [];
  return Patient.find({
    _id: { $in: assignments.map(({ patientRef }) => patientRef) },
    hospitalRef: user.hospitalRef || null,
  })
    .select('name patientCode village hospitalRef')
    .limit(50)
    .lean();
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getCasePriority(referral) {
  if (referral?.priority === 'urgent' || referral?.urgency === 'priority') return 'urgent';
  if (referral?.priority === 'specialist') return 'specialist';
  return 'routine';
}

function getPriorityScore(priority) {
  switch (priority) {
    case 'urgent':
      return 3;
    case 'specialist':
    case 'priority':
      return 2;
    case 'routine':
    default:
      return 1;
  }
}

/**
 * 1. GET /doctor/queue
 * Filters: priority, status, village, date.
 * Returns only cases the doctor is assigned to through CareAssignment.
 * Sort urgent first.
 */
export const getDoctorQueue = asyncHandler(async (req, res) => {
  const patients = await getAssignedPatients(req.user);
  const patientIds = patients.map(({ _id }) => _id);
  const authorizedPatientIds = await getDoctorAuthorizedPatientIds(
    patientIds,
    req.user._id,
    'clinical_case',
  );
  const clinicalPatientIds = patientIds.filter((id) => authorizedPatientIds.has(String(id)));
  const [screenings, referrals] = clinicalPatientIds.length
    ? await Promise.all([
        Screening.find({ patientRef: { $in: clinicalPatientIds } })
          .select(
            'patientRef status screenedAt followUpDueAt findings recaptureRequested moreInfoRequested',
          )
          .sort({ screenedAt: -1, createdAt: -1 })
          .lean(),
        Referral.find({
          patientRef: { $in: clinicalPatientIds },
          status: { $in: ['pending', 'accepted', 'scheduled'] },
        })
          .select('patientRef urgency priority status referredAt reviewDueAt reviewEscalatedAt')
          .sort({ referredAt: -1 })
          .lean(),
      ])
    : [[], []];

  const latestScreening = new Map();
  for (const screening of screenings) {
    if (!latestScreening.has(String(screening.patientRef))) {
      latestScreening.set(String(screening.patientRef), screening);
    }
  }
  const latestReferral = new Map();
  for (const referral of referrals) {
    if (!latestReferral.has(String(referral.patientRef))) {
      latestReferral.set(String(referral.patientRef), referral);
    }
  }

  const villagePattern = req.query.village ? new RegExp(escapeRegex(req.query.village), 'i') : null;
  const requestedDate = req.query.date;
  const requestedDateStart = requestedDate ? new Date(`${requestedDate}T00:00:00.000Z`) : null;
  const requestedDateEnd = requestedDate
    ? new Date(requestedDateStart.getTime() + 24 * 60 * 60 * 1000)
    : null;

  const cases = patients
    .map((patient) => {
      const accessApproved = authorizedPatientIds.has(String(patient._id));
      const screening = accessApproved ? latestScreening.get(String(patient._id)) || null : null;
      const referral = accessApproved ? latestReferral.get(String(patient._id)) || null : null;
      const priority = getCasePriority(referral);
      const isRecapturePending = Boolean(screening?.recaptureRequested);

      return {
        patient: {
          id: String(patient._id),
          name: patient.name,
          patientCode: patient.patientCode,
          village: patient.village,
        },
        accessRequired: !accessApproved,
        screening: screening
          ? {
              id: String(screening._id),
              status: screening.status,
              screenedAt: screening.screenedAt,
              followUpDueAt: screening.followUpDueAt,
              recaptureRequested: screening.recaptureRequested,
              moreInfoRequested: screening.moreInfoRequested,
            }
          : null,
        referral: referral
          ? {
              urgency: referral.urgency,
              priority:
                referral.priority || (referral.urgency === 'priority' ? 'urgent' : 'routine'),
              status: referral.status,
              referredAt: referral.referredAt,
              reviewDueAt: referral.reviewDueAt,
              reviewEscalatedAt: referral.reviewEscalatedAt,
            }
          : null,
        priority: accessApproved ? priority : null,
        status: accessApproved
          ? isRecapturePending
            ? 'recapture_requested'
            : screening?.status || 'new'
          : null,
        pendingRecapture: isRecapturePending,
      };
    })
    .filter(({ patient, screening, priority, status }) => {
      if (req.query.priority && req.query.priority !== priority) return false;
      if (req.query.status && req.query.status !== status) return false;
      if (villagePattern && !villagePattern.test(patient.village)) return false;
      if (requestedDateStart) {
        if (!screening?.screenedAt) return false;
        const screenedAt = new Date(screening.screenedAt);
        if (screenedAt < requestedDateStart || screenedAt >= requestedDateEnd) return false;
      }
      return true;
    })
    .sort((left, right) => {
      // Sort urgent first
      const leftScore = getPriorityScore(left.priority);
      const rightScore = getPriorityScore(right.priority);
      if (leftScore !== rightScore) {
        return rightScore - leftScore; // higher score first
      }
      const leftDate = new Date(left.screening?.followUpDueAt || left.screening?.screenedAt || 0);
      const rightDate = new Date(
        right.screening?.followUpDueAt || right.screening?.screenedAt || 0,
      );
      return leftDate - rightDate;
    });

  await audit(req, 'read', 'DoctorQueue', undefined, { recordsCount: cases.length });
  res.json({ cases });
});

/**
 * 2. GET /doctor/cases/:id
 * Returning history, exposure, symptoms, media (as short-lived signed URLs),
 * AI outputs (clearly tagged notForClinicalUse) and the timeline.
 * Writes an AuditLog entry for every case open.
 */
export const getDoctorCase = asyncHandler(async (req, res) => {
  const { patient: accessPatient, breakGlass } = await requireDoctorAccess(
    req,
    req.params.id,
    'clinical_case',
    {
      allowBreakGlass: true,
    },
  );
  await requireActiveConsent(req, accessPatient._id, 'data_processing');
  const patient = await Patient.findOne({
    _id: accessPatient._id,
    hospitalRef: req.user.hospitalRef || null,
  })
    .select('name patientCode village age sex dob exposureHistory symptoms hospitalRef')
    .lean();

  if (!patient) {
    throw new HttpError(404, 'Case was not found in your active care assignments.', 'NOT_FOUND');
  }

  // AuditLog entry for opening the case
  await audit(req, 'read', 'DoctorCase', patient._id, {
    patientId: String(patient._id),
    openedBy: String(req.user._id),
    ...(breakGlass
      ? {
          reasonCode: 'break_glass_read_only',
          breakGlassAccessId: String(breakGlass._id),
        }
      : {}),
  });

  const consultationAccess = breakGlass
    ? new Set()
    : await getDoctorAuthorizedPatientIds([patient._id], req.user._id, 'consultations');
  const [appointments, screenings, referrals, investigations, consultations] = await Promise.all([
    Appointment.find({ patientRef: patient._id }).select('startsAt endsAt status type mode').lean(),
    Screening.find({ patientRef: patient._id })
      .select(
        'screenedAt status screeningType findings exposureHistory notes consentRef recaptureRequested moreInfoRequested',
      )
      .sort({ screenedAt: -1, createdAt: -1 })
      .lean(),
    Referral.find({ patientRef: patient._id })
      .select(
        'referenceNumber reason urgency priority status referredAt reviewDueAt reviewEscalatedAt destinationName specialty ruleSuggestion',
      )
      .sort({ referredAt: -1 })
      .lean(),
    Investigation.find({ patientRef: patient._id })
      .select('type state classification advisedAt reportReceivedAt clinicianReviewedAt nextAction')
      .sort({ advisedAt: -1 })
      .lean(),
    consultationAccess.has(String(patient._id))
      ? Consultation.find({ patientRef: patient._id })
          .select('startedAt endedAt mode status clinicianNotes followUpAt')
          .sort({ startedAt: -1 })
          .lean()
      : [],
  ]);

  const screeningIds = screenings.map(({ _id }) => _id);
  const [mediaAssets, aiOutputs, reviews] = screeningIds.length
    ? await Promise.all([
        MediaAsset.find({ patientRef: patient._id, screeningRef: { $in: screeningIds } })
          .select(
            '+objectKey patientRef screeningRef contentType storageProvider captureConsentRef',
          )
          .sort({ createdAt: -1 })
          .lean(),
        AiOutput.find({ patientRef: patient._id, screeningRef: { $in: screeningIds } })
          .select(
            'screeningRef mediaAssetRef modelName modelVersion state notForClinicalUse generatedAt',
          )
          .sort({ generatedAt: -1 })
          .lean(),
        ClinicalReview.find({ patientRef: patient._id, screeningRef: { $in: screeningIds } })
          .populate({ path: 'signedBy', select: 'name' })
          .sort({ version: -1, signedAt: -1 })
          .lean(),
      ])
    : [[], [], []];

  const grantedConsentIds = new Set(
    (
      await Consent.find({
        _id: { $in: mediaAssets.map(({ captureConsentRef }) => captureConsentRef) },
        patientRef: patient._id,
        consentType: 'media_capture',
        status: 'granted',
      })
        .select('_id')
        .lean()
    ).map(({ _id }) => String(_id)),
  );

  const media = mediaAssets
    .filter(
      ({ captureConsentRef, storageProvider }) =>
        storageProvider === 'local' && grantedConsentIds.has(String(captureConsentRef)),
    )
    .map(({ _id, screeningRef, contentType, createdAt }) => ({
      id: String(_id),
      screeningRef: String(screeningRef),
      contentType,
      createdAt,
      ...createMediaAccessUrl(_id),
    }));

  const timeline = [
    ...appointments.map((item) => ({
      type: 'appointment',
      occurredAt: item.startsAt,
      status: item.status,
      detail: item.type,
      mode: item.mode,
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
      priority: item.priority,
      referenceNumber: item.referenceNumber,
    })),
    ...investigations.map((item) => ({
      type: 'investigation',
      occurredAt: item.advisedAt,
      status: item.state,
      classification: item.classification,
    })),
    ...reviews.map((item) => ({
      type: 'clinical_review',
      occurredAt: item.signedAt,
      status: item.decision,
      version: item.version,
      conclusion: item.conclusion,
      nextSteps: item.nextSteps,
      signedBy: item.signedBy?.name || 'Doctor',
    })),
    ...consultations.map((item) => ({
      type: 'consultation',
      occurredAt: item.startedAt,
      status: item.status,
      mode: item.mode,
    })),
  ].sort((left, right) => new Date(right.occurredAt) - new Date(left.occurredAt));

  await Promise.all([
    audit(req, 'read', 'Patient', patient._id, { patientId: String(patient._id) }),
    ...screenings.map((item) =>
      audit(req, 'read', 'Screening', item._id, { patientId: String(patient._id) }),
    ),
    ...referrals.map((item) =>
      audit(req, 'read', 'Referral', item._id, { patientId: String(patient._id) }),
    ),
    ...investigations.map((item) =>
      audit(req, 'read', 'Investigation', item._id, { patientId: String(patient._id) }),
    ),
    ...consultations.map((item) =>
      audit(req, 'read', 'Consultation', item._id, { patientId: String(patient._id) }),
    ),
    ...reviews.map((item) =>
      audit(req, 'read', 'ClinicalReview', item._id, { patientId: String(patient._id) }),
    ),
  ]);

  res.json({
    patient,
    screenings,
    referrals,
    investigations,
    consultations,
    media,
    aiOutputs: aiOutputs.map((output) => ({
      ...output,
      notForClinicalUse: true,
      label: 'AI advisory only â€” not for clinical use',
    })),
    reviews,
    timeline,
  });
});

/**
 * GET /doctor/media/:id
 */
export const getDoctorMedia = asyncHandler(async (req, res) => {
  verifyMediaAccess(req.params.id, req.query.expires, req.query.signature);
  const mediaAsset = await MediaAsset.findOne({
    _id: req.params.id,
    storageProvider: 'local',
  })
    .select('+objectKey patientRef screeningRef contentType captureConsentRef')
    .lean();

  if (!mediaAsset) {
    throw new HttpError(404, 'Media was not found or is unavailable.', 'NOT_FOUND');
  }

  const referencedConsent = await Consent.findOne({
    _id: mediaAsset.captureConsentRef,
    patientRef: mediaAsset.patientRef,
    consentType: { $in: ['media_capture', 'imaging'] },
  }).select('consentType');
  const currentConsent = referencedConsent
    ? await Consent.findOne({
        patientRef: mediaAsset.patientRef,
        consentType: referencedConsent.consentType,
      })
        .sort({ createdAt: -1 })
        .select('status')
    : null;

  if (!currentConsent || currentConsent.status !== 'granted') {
    throw new HttpError(403, 'Media consent is no longer active.', 'MEDIA_CONSENT_REQUIRED');
  }

  if (req.user.role === 'doctor') {
    await requireDoctorAccess(req, mediaAsset.patientRef, 'clinical_case', {
      allowBreakGlass: true,
    });
  } else {
    await assertPatientDataAccess(req, mediaAsset.patientRef);
  }
  await requireActiveConsent(req, mediaAsset.patientRef, 'data_processing');
  await requireActiveConsent(req, mediaAsset.patientRef, 'imaging');

  const content = await readEncryptedReport(mediaAsset.objectKey);
  await audit(req, 'read', 'MediaAsset', mediaAsset._id, {
    patientId: String(mediaAsset.patientRef),
  });

  res.set({
    'Cache-Control': 'no-store',
    'Content-Type': mediaAsset.contentType,
    'X-Content-Type-Options': 'nosniff',
  });
  res.send(content);
});

/**
 * 3. POST /doctor/cases/:id/review
 * findings, decision (agree, disagree, defer), notes, optional requestRecapture or requestMoreInfo.
 * Create a new ClinicalReview version, sign it with doctor id and time,
 * and never modify the stored AiOutput.
 */
export const reviewDoctorCase = asyncHandler(async (req, res) => {
  const patientId = req.params.id;

  await requireDoctorAccess(req, patientId, 'clinical_case');

  const patient = await Patient.findOne({
    _id: patientId,
    hospitalRef: req.user.hospitalRef || null,
  });

  if (!patient) {
    throw new HttpError(404, 'Patient case was not found.', 'NOT_FOUND');
  }

  // Find linked screening: either passed or latest completed/referred/scheduled
  let screening = null;
  if (req.body.screeningRef) {
    screening = await Screening.findOne({ _id: req.body.screeningRef, patientRef: patientId });
  }
  if (!screening) {
    screening = await Screening.findOne({ patientRef: patientId }).sort({ createdAt: -1 });
  }

  if (!screening) {
    throw new HttpError(404, 'No screening found for this patient case.', 'NOT_FOUND');
  }

  // Never modify stored AiOutput. If aiOutputRef is provided, verify it exists.
  if (req.body.aiOutputRef) {
    const aiOutputExists = await AiOutput.exists({
      _id: req.body.aiOutputRef,
      screeningRef: screening._id,
    });
    if (!aiOutputExists) {
      throw new HttpError(
        404,
        'The referenced AI output was not found for this screening.',
        'NOT_FOUND',
      );
    }
  }

  // Find previous latest review to increment version and link supersedes
  const latestReview = await ClinicalReview.findOne({ screeningRef: screening._id })
    .sort({ version: -1 })
    .select('_id version');

  const nextVersion = (latestReview?.version ?? 0) + 1;
  const signedAt = new Date();

  const review = new ClinicalReview({
    screeningRef: screening._id,
    patientRef: patient._id,
    aiOutputRef: req.body.aiOutputRef || undefined,
    version: nextVersion,
    supersedes: latestReview?._id,
    decision: req.body.decision,
    findings: req.body.findings,
    notes: req.body.notes,
    conclusion:
      req.body.conclusion ||
      req.body.notes ||
      (typeof req.body.findings === 'string' && req.body.findings.trim()
        ? req.body.findings.trim()
        : 'Clinical review findings recorded.'),
    nextSteps: req.body.nextSteps,
    requestRecapture: Boolean(req.body.requestRecapture),
    requestMoreInfo: Boolean(req.body.requestMoreInfo),
    signedBy: req.user._id,
    signedAt,
    isSynthetic: patient.isSynthetic || false,
  });

  await review.save();

  // If recapture or more info requested, update screening flags and notify health worker
  if (req.body.requestRecapture || req.body.requestMoreInfo) {
    if (req.body.requestRecapture) screening.recaptureRequested = true;
    if (req.body.requestMoreInfo) screening.moreInfoRequested = true;
    await screening.save();

    // Find assigned health worker
    const hwAssignment = await CareAssignment.findOne({
      patientRef: patient._id,
      status: 'active',
    }).populate({ path: 'assigneeRef', match: { role: 'health_worker' } });

    if (hwAssignment?.assigneeRef) {
      const template = req.body.requestRecapture
        ? 'task_recapture_requested'
        : 'task_more_info_requested';
      await sendNonSensitiveNotification(hwAssignment.assigneeRef._id, template);
    }
  }

  await audit(req, 'create', 'ClinicalReview', review._id, {
    patientId: String(patient._id),
    screeningId: String(screening._id),
    version: review.version,
    signedBy: String(req.user._id),
  });

  res.status(201).json({ review });
});

/**
 * 4. POST /referrals
 * specialty, hospital, priority (routine, specialist, or urgent), reason.
 * Approved sample rules decide default priority. Always editable by the doctor
 * and recorded as a rule suggestion, never as a diagnosis.
 */
export const createReferral = asyncHandler(async (req, res) => {
  const patientId = req.body.patientId || req.body.patientRef;
  if (!patientId) {
    throw new HttpError(400, 'Patient ID is required for a referral.', 'VALIDATION_ERROR');
  }
  await requireDoctorAccess(req, patientId, 'clinical_case');

  const patient = await Patient.findOne({
    _id: patientId,
    hospitalRef: req.user.hospitalRef || null,
  });
  if (!patient) {
    throw new HttpError(404, 'Patient not found.', 'NOT_FOUND');
  }

  // Doctor must have care assignment
  const assignment = await CareAssignment.exists({
    patientRef: patientId,
    assigneeRef: req.user._id,
    status: 'active',
  });

  if (!assignment && req.user.role === 'doctor') {
    throw new HttpError(
      403,
      'You do not have an active care assignment for this patient.',
      'FORBIDDEN',
    );
  }

  // Evaluate rule suggestions
  const latestScreening = await Screening.findOne({ patientRef: patientId }).sort({
    createdAt: -1,
  });
  const ruleSuggestion = evaluateReferralPriorityRules({
    symptoms: patient.symptoms,
    exposureHistory: patient.exposureHistory,
    findings: latestScreening?.findings,
  });

  // Doctor may override suggested priority
  const selectedPriority = req.body.priority || ruleSuggestion.suggestedPriority || 'routine';
  const urgentSla = await AiConfiguration.findOne({ key: 'global' })
    .select('urgentReferralSlaHours')
    .lean();
  const reviewDueAt =
    selectedPriority === 'urgent'
      ? new Date(Date.now() + (urgentSla?.urgentReferralSlaHours || 24) * 60 * 60 * 1000)
      : undefined;

  const referral = new Referral({
    patientRef: patient._id,
    screeningRef: req.body.screeningRef || latestScreening?._id,
    clinicalReviewRef: req.body.clinicalReviewRef,
    referredBy: req.user._id,
    hospitalRef: req.body.hospitalRef,
    destinationName: req.body.destinationName || req.body.hospital,
    specialty: req.body.specialty,
    reason: req.body.reason,
    priority: selectedPriority,
    urgency:
      selectedPriority === 'urgent' || selectedPriority === 'specialist' ? 'priority' : 'routine',
    reviewDueAt,
    ruleSuggestion,
    notes: req.body.notes,
    isSynthetic: patient.isSynthetic || false,
  });

  await referral.save();
  const navigator = patient.hospitalRef
    ? await User.findOne({
        role: 'navigator',
        isActive: true,
        hospitalRef: patient.hospitalRef,
      }).select('_id')
    : null;
  const navigationTask = await NavigationTask.create({
    patientRef: patient._id,
    assignedTo: navigator?._id,
    scopeHospitalRef: patient.hospitalRef,
    createdBy: req.user._id,
    type: 'specialist_assessment',
    priority:
      selectedPriority === 'urgent'
        ? 'urgent'
        : ['priority', 'specialist'].includes(selectedPriority)
          ? 'priority'
          : 'routine',
    referralRef: referral._id,
    dueAt: reviewDueAt || new Date(Date.now() + 120 * 60 * 60 * 1000),
    notes: 'Coordinate the specialist assessment and record its completion separately.',
    isSynthetic: patient.isSynthetic || false,
  });
  await audit(req, 'create', 'NavigationTask', navigationTask._id, {
    referralId: String(referral._id),
    reasonCode: 'referral_specialist_assessment',
  });

  // Send non-sensitive notification to patient
  if (patient.userRef) {
    await sendNonSensitiveNotification(patient.userRef, 'referral_issued');
  }

  // Send non-sensitive notification to health worker
  const hwAssignment = await CareAssignment.findOne({
    patientRef: patient._id,
    status: 'active',
  }).populate({ path: 'assigneeRef', match: { role: 'health_worker' } });

  if (hwAssignment?.assigneeRef) {
    await sendNonSensitiveNotification(hwAssignment.assigneeRef._id, 'referral_issued');
  }

  await audit(req, 'create', 'Referral', referral._id, {
    patientId: String(patient._id),
    priority: referral.priority,
    referenceNumber: referral.referenceNumber,
  });

  res.status(201).json({ referral });
});

/**
 * PATCH /referrals/:id
 */
export const updateReferral = asyncHandler(async (req, res) => {
  const referral = await Referral.findById(req.params.id);
  if (!referral) {
    throw new HttpError(404, 'Referral not found.', 'NOT_FOUND');
  }
  await requireDoctorAccess(req, referral.patientRef, 'clinical_case');
  const assigned = await CareAssignment.exists({
    patientRef: referral.patientRef,
    assigneeRef: req.user._id,
    status: 'active',
  });
  if (!assigned && String(referral.referredBy) !== String(req.user._id)) {
    throw new HttpError(404, 'Referral was not found in your care assignments.', 'NOT_FOUND');
  }

  if (req.body.priority) {
    referral.priority = req.body.priority;
    referral.urgency =
      req.body.priority === 'urgent' || req.body.priority === 'specialist' ? 'priority' : 'routine';
  }
  if (req.body.specialty) referral.specialty = req.body.specialty;
  if (req.body.hospitalRef) referral.hospitalRef = req.body.hospitalRef;
  if (req.body.destinationName || req.body.hospital) {
    referral.destinationName = req.body.destinationName || req.body.hospital;
  }
  if (req.body.reason) referral.reason = req.body.reason;
  if (req.body.status) referral.status = req.body.status;
  if (req.body.notes) referral.notes = req.body.notes;

  await referral.save();

  await audit(req, 'update', 'Referral', referral._id, {
    status: referral.status,
    priority: referral.priority,
  });

  res.json({ referral });
});

export const completeSpecialistAssessment = asyncHandler(async (req, res) => {
  const referral = await Referral.findById(req.params.id);
  if (!referral) throw new HttpError(404, 'Referral not found.', 'NOT_FOUND');
  await requireDoctorAccess(req, referral.patientRef, 'clinical_case');
  const assigned = await CareAssignment.exists({
    patientRef: referral.patientRef,
    assigneeRef: req.user._id,
    status: 'active',
  });
  if (!assigned) {
    throw new HttpError(404, 'Referral was not found in your care assignments.', 'NOT_FOUND');
  }
  referral.specialistAssessment = {
    status: req.body.status,
    completedAt: req.body.status === 'completed' ? new Date() : undefined,
    completedBy: req.body.status === 'completed' ? req.user._id : undefined,
  };
  await referral.save();
  await audit(req, 'update', 'ReferralSpecialistAssessment', referral._id, {
    status: referral.specialistAssessment.status,
  });
  res.json({ specialistAssessment: referral.specialistAssessment });
});

/**
 * GET /referrals/:id/slip
 * Generates printable Telugu and English referral slip (PDF).
 */
export const getReferralSlip = asyncHandler(async (req, res) => {
  const referral = await Referral.findById(req.params.id);
  if (!referral) {
    throw new HttpError(404, 'Referral not found.', 'NOT_FOUND');
  }
  await requireDoctorAccess(req, referral.patientRef, 'clinical_case');
  const assigned = await CareAssignment.exists({
    patientRef: referral.patientRef,
    assigneeRef: req.user._id,
    status: 'active',
  });
  if (!assigned && String(referral.referredBy) !== String(req.user._id)) {
    throw new HttpError(404, 'Referral was not found in your care assignments.', 'NOT_FOUND');
  }

  const pdfBuffer = await createReferralSlipPdf(referral);

  await audit(req, 'read', 'ReferralSlipPdf', referral._id, {
    referenceNumber: referral.referenceNumber,
  });

  res.set({
    'Content-Type': 'application/pdf',
    'Content-Disposition': `inline; filename="referral-${referral.referenceNumber || referral._id}.pdf"`,
    'Content-Length': pdfBuffer.length,
    'Cache-Control': 'no-store',
  });

  res.send(pdfBuffer);
});

/**
 * 5. Telemedicine: POST /consultations/request
 */
export const requestConsultation = asyncHandler(async (req, res) => {
  let patientId;
  if (req.user.role === 'patient') {
    const patient = await Patient.findOne({ userRef: req.user._id });
    if (!patient) {
      throw new HttpError(404, 'Patient record not found.', 'NOT_FOUND');
    }
    patientId = patient._id;
  } else {
    patientId = req.body.patientId;
  }
  await requireActiveConsent(req, patientId, 'data_processing');
  await requireActiveConsent(
    req,
    patientId,
    req.body.mode === 'in_person' ? 'examination' : 'teleconsultation',
  );

  const doctorProfile = await DoctorProfile.findOne({
    userRef: req.body.doctorId,
    isActive: true,
  });

  if (!doctorProfile) {
    throw new HttpError(404, 'Doctor was not found or is unavailable.', 'NOT_FOUND');
  }
  if (req.body.hospitalId && String(req.body.hospitalId) !== String(doctorProfile.hospitalRef)) {
    throw new HttpError(400, 'Choose the hospital linked to this doctor.', 'INVALID_HOSPITAL');
  }

  const startsAt = req.body.startsAt
    ? new Date(req.body.startsAt)
    : new Date(Date.now() + 24 * 60 * 60 * 1000);
  if (!Number.isFinite(startsAt.getTime()) || startsAt <= new Date()) {
    throw new HttpError(400, 'Choose a future consultation slot.', 'INVALID_SLOT');
  }
  const endsAt = new Date(startsAt.getTime() + 30 * 60 * 1000);
  const lockEnd = new Date(startsAt.getTime() + 4 * 60 * 60 * 1000);
  await ensureAppointmentScheduleLocks(req.body.doctorId, startsAt, lockEnd);
  const session = await mongoose.startSession();
  let appointment;
  try {
    await session.withTransaction(async () => {
      await acquireAppointmentScheduleLock(req.body.doctorId, startsAt, lockEnd, session);
      await assertAvailableConsultationSlot(req.body.doctorId, startsAt, undefined, session);
      [appointment] = await Appointment.create(
        [
          {
            patientRef: patientId,
            doctorRef: req.body.doctorId,
            hospitalRef: req.body.hospitalId || doctorProfile.hospitalRef,
            createdBy: req.user._id,
            startsAt,
            endsAt,
            type: 'consultation',
            mode: req.body.mode || 'video',
            status: 'requested',
            notes: req.body.reason,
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
        metadata: { mode: appointment.mode, status: appointment.status },
        session,
      });
    });
  } catch (error) {
    if (error.code === 11000) {
      throw new HttpError(409, 'That slot is no longer available.', 'SLOT_UNAVAILABLE');
    }
    throw error;
  } finally {
    await session.endSession();
  }

  // Non-sensitive notification to doctor and patient
  await sendNonSensitiveNotification(req.body.doctorId, 'appointment_update');
  await sendNonSensitiveNotification(req.user._id, 'appointment_update');
  const healthWorkerAssignment = await CareAssignment.findOne({
    patientRef: patientId,
    status: 'active',
  }).populate({ path: 'assigneeRef', match: { role: 'health_worker' } });
  if (healthWorkerAssignment?.assigneeRef) {
    await sendNonSensitiveNotification(
      healthWorkerAssignment.assigneeRef._id,
      'appointment_update',
    );
  }

  res.status(201).json({ appointment });
});

/**
 * 5. Telemedicine: GET /doctors/:id/slots
 */
export const getDoctorSlots = asyncHandler(async (req, res) => {
  const doctorId = req.params.id;
  const profile = await DoctorProfile.findOne({
    userRef: doctorId,
    isActive: true,
  }).lean();

  if (!profile) {
    throw new HttpError(404, 'Doctor not found or inactive.', 'NOT_FOUND');
  }

  const requestedDate = req.query.date || new Date().toISOString().slice(0, 10);
  const [year, month, day] = requestedDate.split('-').map(Number);
  const dayStart = new Date(Date.UTC(year, month - 1, day, 0, 0, 0) - 330 * 60 * 1000);
  const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);

  const busyAppointments = await Appointment.find({
    doctorRef: doctorId,
    startsAt: { $gte: dayStart, $lt: dayEnd },
    status: { $in: ['requested', 'scheduled'] },
  })
    .select('startsAt')
    .lean();

  const busySet = new Set(busyAppointments.map((a) => new Date(a.startsAt).toISOString()));

  const slots = [];
  const pad = (n) => String(n).padStart(2, '0');

  for (let minutes = 9 * 60; minutes < 17 * 60; minutes += 30) {
    const startsAt = new Date(Date.UTC(year, month - 1, day, 0, minutes) - 330 * 60 * 1000);
    if (startsAt > new Date() && !busySet.has(startsAt.toISOString())) {
      slots.push({
        startsAt: startsAt.toISOString(),
        localTime: `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`,
      });
    }
  }

  await audit(req, 'read', 'DoctorSlots', doctorId, { recordsCount: slots.length });
  res.json({ timezone: 'Asia/Kolkata', slots });
});

/**
 * 5. Telemedicine: POST /consultations/:id/confirm
 * On confirm, create a room with a video SDK (Jitsi, Daily, LiveKit or Twilio, chosen by env)
 * and issue per-user, time-limited join tokens valid only around the slot.
 * Disable recording by default.
 */
export const confirmConsultation = asyncHandler(async (req, res) => {
  const appointmentId = req.params.id;

  const appointment = await Appointment.findOne({
    _id: appointmentId,
    ...(req.user.role === 'doctor' ? { doctorRef: req.user._id } : {}),
  });

  if (!appointment) {
    throw new HttpError(404, 'Appointment not found.', 'NOT_FOUND');
  }

  if (appointment.status !== 'requested' || appointment.startsAt <= new Date()) {
    throw new HttpError(
      409,
      'Only a future requested consultation can be confirmed.',
      'CONSULTATION_NOT_PENDING',
    );
  }

  // If video consultation, initialize session and create room with configured SDK
  let session = await VideoConsultationSession.findOne({ appointmentRef: appointment._id });
  const provider = activeVideoProvider;

  if (appointment.mode === 'video' && !session) {
    const roomName = `ad-${appointment._id}`;
    const startsAt = new Date(appointment.startsAt);
    const endsAt = new Date(appointment.endsAt || startsAt.getTime() + 30 * 60 * 1000);

    const room = await provider.createRoom(
      roomName,
      new Date(startsAt.getTime() - JOIN_EARLY_MS),
      new Date(endsAt.getTime() + JOIN_GRACE_MS),
    );

    try {
      session = await VideoConsultationSession.create({
        appointmentRef: appointment._id,
        provider: provider.name,
        providerRoomName: room.name,
        providerRoomUrl: room.url,
        status: 'ready',
      });
    } catch (err) {
      if (err.code !== 11000) throw err;
      session = await VideoConsultationSession.findOne({ appointmentRef: appointment._id });
    }
  }

  appointment.status = 'scheduled';
  await appointment.save();

  // Create Consultation if not exists
  let consultation = await Consultation.findOne({ appointmentRef: appointment._id });
  if (!consultation) {
    consultation = await Consultation.create({
      patientRef: appointment.patientRef,
      doctorRef: appointment.doctorRef,
      appointmentRef: appointment._id,
      hospitalRef: appointment.hospitalRef,
      startedAt: appointment.startsAt,
      mode: appointment.mode,
      status: 'scheduled',
      isSynthetic: appointment.isSynthetic,
    });
  }

  if (session && !session.consultationRef) {
    session.consultationRef = consultation._id;
    await session.save();
  }

  // Non-sensitive notification to patient
  const patient = await Patient.findById(appointment.patientRef).select('userRef');
  if (patient?.userRef) {
    await sendNonSensitiveNotification(patient.userRef, 'consultation_confirmed');
  }

  await audit(req, 'update', 'Appointment', appointment._id, {
    reasonCode: 'doctor_confirmed',
    videoProvider: provider.name,
  });

  res.json({ appointment, session, consultation });
});

/**
 * 5. Telemedicine: PATCH /consultations/:id/reschedule (or /reschedule)
 */
export const rescheduleConsultation = asyncHandler(async (req, res) => {
  const appointment = await Appointment.findById(req.params.id);
  if (
    !appointment ||
    !(await canAccessConsultation(req.user, {
      ...appointment.toObject(),
      patientRef: appointment.patientRef,
    }))
  ) {
    throw new HttpError(404, 'Consultation was not found in your appointments.', 'NOT_FOUND');
  }
  if (
    !['requested', 'scheduled'].includes(appointment.status) ||
    appointment.startsAt <= new Date()
  ) {
    throw new HttpError(
      409,
      'This consultation can no longer be rescheduled.',
      'CONSULTATION_NOT_RESCHEDULABLE',
    );
  }

  const newStartsAt = new Date(req.body.startsAt);
  if (!Number.isFinite(newStartsAt.getTime()) || newStartsAt <= new Date()) {
    throw new HttpError(400, 'Choose a future consultation slot.', 'INVALID_SLOT');
  }
  const newEndsAt = req.body.endsAt
    ? new Date(req.body.endsAt)
    : new Date(newStartsAt.getTime() + 30 * 60 * 1000);
  if (
    !Number.isFinite(newEndsAt.getTime()) ||
    newEndsAt.getTime() !== newStartsAt.getTime() + 30 * 60 * 1000
  ) {
    throw new HttpError(400, 'Consultations use 30-minute slots.', 'INVALID_SLOT');
  }
  const lockEnd = new Date(newStartsAt.getTime() + 4 * 60 * 60 * 1000);
  await ensureAppointmentScheduleLocks(appointment.doctorRef, newStartsAt, lockEnd);
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      await acquireAppointmentScheduleLock(appointment.doctorRef, newStartsAt, lockEnd, session);
      await assertAvailableConsultationSlot(
        appointment.doctorRef,
        newStartsAt,
        appointment._id,
        session,
      );
      appointment.startsAt = newStartsAt;
      appointment.endsAt = newEndsAt;
      appointment.status = 'scheduled';
      await appointment.save({ session });

      await Consultation.updateOne(
        { appointmentRef: appointment._id },
        { $set: { startedAt: newStartsAt, status: 'scheduled' } },
        { session },
      );
      await writeAuditLog({
        req,
        actor: req.user,
        action: 'update',
        resourceType: 'Appointment',
        resourceId: appointment._id,
        metadata: { reasonCode: 'rescheduled', startsAt: newStartsAt },
        session,
      });
    });
  } catch (error) {
    if (error.code === 11000) {
      throw new HttpError(409, 'That slot is no longer available.', 'SLOT_UNAVAILABLE');
    }
    throw error;
  } finally {
    await session.endSession();
  }

  // Send non-sensitive notifications
  const patient = await Patient.findById(appointment.patientRef).select('userRef');
  if (patient?.userRef) {
    await sendNonSensitiveNotification(patient.userRef, 'consultation_rescheduled');
  }
  await sendNonSensitiveNotification(appointment.doctorRef, 'consultation_rescheduled');
  const assignedWorker = await CareAssignment.findOne({
    patientRef: appointment.patientRef,
    status: 'active',
  }).populate({ path: 'assigneeRef', match: { role: 'health_worker' } });
  if (assignedWorker?.assigneeRef)
    await sendNonSensitiveNotification(assignedWorker.assigneeRef._id, 'consultation_rescheduled');

  res.json({ appointment });
});

/**
 * 5. Telemedicine: PATCH /consultations/:id/cancel
 */
export const cancelConsultation = asyncHandler(async (req, res) => {
  const appointment = await Appointment.findById(req.params.id);
  if (!appointment || !(await canAccessConsultation(req.user, appointment))) {
    throw new HttpError(404, 'Consultation was not found in your appointments.', 'NOT_FOUND');
  }
  if (!['requested', 'scheduled'].includes(appointment.status)) {
    throw new HttpError(
      409,
      'This consultation can no longer be cancelled.',
      'CONSULTATION_NOT_CANCELLABLE',
    );
  }

  appointment.status = 'cancelled';
  await appointment.save();

  const session = await VideoConsultationSession.findOne({ appointmentRef: appointment._id });
  if (session) {
    session.status = 'completed';
    session.endedAt = new Date();
    await session.save();
    try {
      const provider = getVideoProvider(session.provider);
      await provider.deleteRoom(session.providerRoomName);
    } catch {
      // Room deletion is best-effort
    }
  }

  await Consultation.updateOne(
    { appointmentRef: appointment._id },
    { $set: { status: 'cancelled', endedAt: new Date() } },
  );

  const patient = await Patient.findById(appointment.patientRef).select('userRef');
  if (patient?.userRef) {
    await sendNonSensitiveNotification(patient.userRef, 'consultation_cancelled');
  }
  await sendNonSensitiveNotification(appointment.doctorRef, 'consultation_cancelled');
  const assignedWorker = await CareAssignment.findOne({
    patientRef: appointment.patientRef,
    status: 'active',
  }).populate({ path: 'assigneeRef', match: { role: 'health_worker' } });
  if (assignedWorker?.assigneeRef)
    await sendNonSensitiveNotification(assignedWorker.assigneeRef._id, 'consultation_cancelled');

  await audit(req, 'update', 'Appointment', appointment._id, {
    reasonCode: 'cancelled',
  });

  res.json({ appointment });
});

/**
 * 6. POST /consultations/:id/notes
 * date, clinician, notes, outcome, next action.
 * Specialist notes are stored in a separate collection visible only to specialists
 * and the primary doctor.
 */
export const saveConsultationNotes = asyncHandler(async (req, res) => {
  const consultationId = req.params.id;
  const isObjectId = mongoose.Types.ObjectId.isValid(consultationId);

  const consultation = await Consultation.findOne({
    $or: [
      ...(isObjectId ? [{ _id: consultationId }] : []),
      ...(isObjectId ? [{ appointmentRef: consultationId }] : []),
    ],
  });

  if (!consultation || !(await canAccessConsultation(req.user, consultation))) {
    throw new HttpError(404, 'Consultation not found in your care assignments.', 'NOT_FOUND');
  }
  if (req.user.role === 'doctor') {
    await requireDoctorAccess(req, consultation.patientRef, 'consultations');
  }

  const noteDate = req.body.date ? new Date(req.body.date) : new Date();
  const clinicianUser = req.user;
  const isSpecialist = clinicianUser.role === 'doctor' && clinicianUser.doctorType === 'specialist';

  let specialistNote = null;

  if (isSpecialist) {
    // Stored in separate SpecialistConsultationNote collection
    specialistNote = new SpecialistConsultationNote({
      consultationRef: consultation._id,
      patientRef: consultation.patientRef,
      clinicianRef: clinicianUser._id,
      date: noteDate,
      notes: req.body.notes,
      outcome: req.body.outcome,
      nextAction: req.body.nextAction,
      isSynthetic: consultation.isSynthetic || false,
    });
    await specialistNote.save();

    await audit(req, 'create', 'SpecialistConsultationNote', specialistNote._id, {
      consultationId: String(consultation._id),
      clinicianRef: String(clinicianUser._id),
    });
  } else {
    // General doctor / Medical Officer: store on consultation
    consultation.clinicianNotes = req.body.notes;
    await consultation.save();

    await audit(req, 'update', 'Consultation', consultation._id, {
      reasonCode: 'consultation_notes_saved',
    });
  }

  res.json({
    consultation,
    specialistNote: specialistNote ? { id: specialistNote._id, date: specialistNote.date } : null,
  });
});

/**
 * GET /consultations/:id/notes
 * Specialist notes visible only to specialists and the primary doctor.
 */
export const getConsultationNotes = asyncHandler(async (req, res) => {
  const consultationId = req.params.id;
  const isObjectId = mongoose.Types.ObjectId.isValid(consultationId);

  const consultation = await Consultation.findOne({
    $or: [
      ...(isObjectId ? [{ _id: consultationId }] : []),
      ...(isObjectId ? [{ appointmentRef: consultationId }] : []),
    ],
  });

  if (!consultation || !(await canAccessConsultation(req.user, consultation))) {
    throw new HttpError(404, 'Consultation not found in your care assignments.', 'NOT_FOUND');
  }
  if (req.user.role === 'doctor') {
    await requireDoctorAccess(req, consultation.patientRef, 'consultations');
  }

  const currentUser = req.user;
  const isDoctor = currentUser.role === 'doctor';
  const isSpecialist = isDoctor && currentUser.doctorType === 'specialist';

  // Check if current user is the primary assigned doctor
  const isPrimaryDoctor =
    isDoctor &&
    (await CareAssignment.exists({
      patientRef: consultation.patientRef,
      assigneeRef: currentUser._id,
      status: 'active',
    }));

  let specialistNotes = [];

  if (isSpecialist || isPrimaryDoctor) {
    specialistNotes = await SpecialistConsultationNote.find({
      consultationRef: consultation._id,
    })
      .populate({ path: 'clinicianRef', select: 'name doctorType' })
      .sort({ date: -1 })
      .lean();
  }

  await audit(req, 'read', 'ConsultationNotes', consultation._id, {
    specialistNotesCount: specialistNotes.length,
  });

  res.json({
    generalNotes: consultation.clinicianNotes || '',
    specialistNotes,
    canViewSpecialistNotes: Boolean(isSpecialist || isPrimaryDoctor),
  });
});
