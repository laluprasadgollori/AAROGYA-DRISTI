import { Consent } from '../models/Consent.js';
import { writeAuditLog } from './auditService.js';
import { HttpError } from '../utils/httpError.js';

const legacyConsentTypes = {
  examination: ['examination', 'oral_examination', 'screening'],
  imaging: ['imaging', 'media_capture'],
  teleconsultation: ['teleconsultation'],
  data_processing: ['data_processing'],
};

export async function requireActiveConsent(req, patientId, consentType) {
  const consent = await Consent.findOne({
    patientRef: patientId,
    consentType: { $in: legacyConsentTypes[consentType] || [consentType] },
  })
    .sort({ createdAt: -1 })
    .select('_id status consentType version')
    .lean();
  if (consent?.status === 'granted') return consent;
  await writeAuditLog({
    req,
    actor: req.user,
    action: 'access_denied',
    result: 'denied',
    severity: 'medium',
    resourceType: 'Consent',
    resourceId: patientId,
    metadata: {
      patientId: String(patientId),
      consentType,
      reasonCode: 'consent_missing_or_withdrawn',
    },
  });
  throw new HttpError(
    403,
    `Active ${consentType.replaceAll('_', ' ')} consent is required. Ask the patient to review consent and try again.`,
    'CONSENT_REQUIRED',
  );
}
