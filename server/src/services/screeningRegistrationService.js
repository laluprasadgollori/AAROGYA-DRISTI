import { CareAssignment, Consent, Patient } from '../models/index.js';
import { createPatientDuplicateHash } from '../models/Patient.js';
import { writeAuditLog } from './auditService.js';
import { HttpError } from '../utils/httpError.js';

async function audit(req, action, resourceType, resourceId, metadata = {}) {
  return writeAuditLog({ req, actor: req.user, action, resourceType, resourceId, metadata });
}

export async function registerScreeningPatient(data, actor, req, { fromOfflineSync = false } = {}) {
  const duplicateDetectionHash = createPatientDuplicateHash(data);
  const matches = await Patient.find({
    duplicateDetectionHash,
    hospitalRef: actor.hospitalRef || null,
    isSynthetic: true,
  })
    .select('_id name patientCode isSynthetic')
    .limit(5)
    .lean();
  if (fromOfflineSync && data.duplicateChoice === 'confirm_new' && matches.length > 0) {
    throw new HttpError(
      409,
      'A possible duplicate was found while syncing. Review the matching records before retrying.',
      'DUPLICATE_REVIEW_REQUIRED',
    );
  }
  let patient;
  let created = false;

  if (data.duplicateChoice === 'use_existing') {
    patient = matches.find(({ _id }) => String(_id) === data.existingPatientRef);
    if (!patient) {
      throw new HttpError(
        409,
        'The selected duplicate is no longer available. Check for matches again.',
        'DUPLICATE_CHANGED',
      );
    }
  } else {
    const {
      name,
      dob,
      age,
      sex,
      phone,
      village,
      habitation,
      gramPanchayat,
      mandal,
      phc,
      aadhaarLast4,
      priorScreeningHistory,
      priorReferralHistory,
      exposureHistory,
      symptoms,
    } = data;
    patient = await Patient.create({
      name,
      dob,
      age,
      sex,
      phone,
      village,
      habitation,
      gramPanchayat,
      mandal,
      phc,
      aadhaarLast4,
      priorScreeningHistory,
      priorReferralHistory,
      exposureHistory,
      symptoms,
      hospitalRef: actor.hospitalRef,
      createdBy: actor._id,
      isSynthetic: true,
    });
    created = true;
  }

  let assignment = await CareAssignment.findOne({
    patientRef: patient._id,
    assigneeRef: actor._id,
    status: 'active',
  });
  if (!assignment) {
    assignment = await CareAssignment.create({
      patientRef: patient._id,
      assigneeRef: actor._id,
      assignedBy: actor._id,
      status: 'active',
      isSynthetic: true,
    });
  }

  const consents = [
    ['oral_examination', data.consents.oralExamination],
    ['imaging', data.consents.imaging],
    ['teleconsultation', data.consents.teleconsultation],
    ['data_processing', data.consents.dataProcessing],
  ];
  const savedConsents = await Consent.create(
    consents.map(([consentType, granted]) => ({
      patientRef: patient._id,
      consentType,
      status: granted ? 'granted' : 'declined',
      method: data.consentMethod,
      ...(granted ? { grantedAt: new Date() } : {}),
      recordedBy: actor._id,
      isSynthetic: true,
    })),
  );
  await Promise.all(
    savedConsents.map((consent) =>
      audit(req, 'create', 'Consent', consent._id, {
        patientId: String(patient._id),
        consentType: consent.consentType,
        status: consent.status,
      }),
    ),
  );

  await Promise.all([
    audit(req, created ? 'create' : 'read', 'Patient', patient._id, {
      patientCode: patient.patientCode,
      duplicateChoice: data.duplicateChoice,
    }),
    audit(req, 'create', 'CareAssignment', assignment._id, {
      patientId: String(patient._id),
    }),
  ]);
  return {
    patient: {
      id: String(patient._id),
      patientCode: patient.patientCode,
      name: patient.name,
    },
    created,
    assignmentId: String(assignment._id),
  };
}

export async function findScreeningPatientDuplicates(data, actor) {
  const duplicateDetectionHash = createPatientDuplicateHash(data);
  return Patient.find({
    duplicateDetectionHash,
    hospitalRef: actor.hospitalRef || null,
    isSynthetic: true,
  })
    .select('name patientCode age dob sex village')
    .limit(5)
    .lean();
}
