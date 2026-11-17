export const roles = [
  'patient',
  'health_worker',
  'doctor',
  'navigator',
  'hospital_admin',
  'district_officer',
  'super_admin',
];

export const doctorTypes = ['medical_officer', 'specialist'];
export const aiOutputStates = [
  'insufficient_image',
  'suspicious_for_review',
  'no_suspicious_finding',
];
export const clinicalReviewDecisions = ['agree', 'disagree', 'defer'];
export const investigationStates = [
  'advised',
  'scheduled',
  'sample_collected',
  'report_pending',
  'report_received',
  'clinician_reviewed',
  'next_action',
];
export const investigationClassifications = [
  'screen_positive',
  'clinical_suspicion',
  'precancer',
  'pathology_confirmed',
];
