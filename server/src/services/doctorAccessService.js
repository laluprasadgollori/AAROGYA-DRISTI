import { DoctorAccessConsent } from '../models/DoctorAccessConsent.js';
import { DoctorProfile } from '../models/DoctorProfile.js';
import { writeAuditLog } from './auditService.js';
import { assertPatientDataAccess } from './patientAccessService.js';
import { HttpError } from '../utils/httpError.js';

export async function getDoctorAccessState(patientId, doctorId, scope) {
  const events = await DoctorAccessConsent.find({
    patientRef: patientId,
    doctorRef: doctorId,
    ...(scope ? { scope } : {}),
  })
    .sort({ createdAt: -1, version: -1 })
    .lean();
  const latestByRequest = new Map();
  for (const event of events) {
    if (!latestByRequest.has(String(event.requestId))) {
      latestByRequest.set(String(event.requestId), event);
    }
  }
  return [...latestByRequest.values()];
}

export async function getDoctorAuthorizedPatientIds(patientIds, doctorId, scope) {
  if (!patientIds.length) return new Set();

  const profile = await DoctorProfile.findOne({ userRef: doctorId, isActive: true })
    .select('hospitalRef')
    .lean();
  if (!profile) {
    throw new HttpError(403, 'An active hospital doctor profile is required.', 'FORBIDDEN');
  }

  const grants = await DoctorAccessConsent.aggregate([
    {
      $match: {
        patientRef: { $in: patientIds },
        doctorRef: doctorId,
        hospitalRef: profile.hospitalRef,
        scope,
      },
    },
    { $sort: { createdAt: -1, version: -1 } },
    {
      $group: {
        _id: '$requestId',
        patientRef: { $first: '$patientRef' },
        status: { $first: '$status' },
      },
    },
    { $match: { status: 'approved' } },
    { $group: { _id: '$patientRef' } },
  ]);
  return new Set(grants.map(({ _id }) => String(_id)));
}

export async function requireDoctorAccess(req, patientId, scope, { allowBreakGlass = false } = {}) {
  const { patient, breakGlass } = await assertPatientDataAccess(req, patientId, {
    allowBreakGlass,
  });
  if (req.user?.role !== 'doctor') {
    throw new HttpError(403, 'Doctor access approval is required for this record.', 'FORBIDDEN');
  }
  const latestRequests = await getDoctorAccessState(patient._id, req.user._id, scope);
  if (breakGlass && latestRequests.length === 0) return { patient, grant: null, breakGlass };

  const profile = await DoctorProfile.findOne({ userRef: req.user._id, isActive: true }).select(
    'hospitalRef',
  );
  const grant = latestRequests.find(
    (event) =>
      event.status === 'approved' &&
      profile &&
      String(profile.hospitalRef) === String(event.hospitalRef),
  );
  if (grant) return { patient, grant };

  await writeAuditLog({
    req,
    actor: req.user,
    action: 'access_denied',
    result: 'denied',
    severity: 'medium',
    resourceType: 'DoctorAccessConsent',
    resourceId: patient._id,
    metadata: {
      patientId: String(patient._id),
      consentType: scope,
      reasonCode: 'patient_approval_missing_or_revoked',
    },
  });
  throw new HttpError(
    403,
    'The patient has not approved this information access. Request permission and wait for their decision.',
    'PATIENT_APPROVAL_REQUIRED',
  );
}
