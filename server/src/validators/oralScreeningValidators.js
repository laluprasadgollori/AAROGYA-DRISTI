import { z } from 'zod';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Enter a valid record ID.');
const phone = z
  .string()
  .trim()
  .regex(/^[+\d][\d\s()-]{7,19}$/, 'Enter a valid phone number.');
const symptom = z
  .object({
    present: z.boolean().default(false),
    durationDays: z.number().int().min(0).max(36500).optional(),
    site: z.string().trim().max(120).optional(),
  })
  .strict();
const exposure = z
  .object({
    status: z.enum(['never', 'current', 'former', 'unknown']).default('unknown'),
    durationYears: z.number().min(0).max(120).optional(),
    frequency: z.string().trim().max(120).optional(),
    details: z.string().trim().max(240).optional(),
  })
  .strict();

const registrationIdentityObject = z
  .object({
    name: z.string().trim().min(2).max(120),
    dob: z.coerce.date().max(new Date()).optional(),
    age: z.number().int().min(0).max(125).optional(),
    sex: z.enum(['female', 'male', 'other', 'unknown']),
    phone,
    village: z.string().trim().min(1).max(120),
    habitation: z.string().trim().max(120).optional(),
    gramPanchayat: z.string().trim().max(120).optional(),
    mandal: z.string().trim().max(120).optional(),
    phc: z.string().trim().max(160).optional(),
    aadhaarLast4: z
      .string()
      .regex(/^\d{4}$/)
      .optional(),
    priorScreeningHistory: z.string().trim().max(1500).optional(),
    priorReferralHistory: z.string().trim().max(1500).optional(),
    exposureHistory: z
      .object({
        smoking: exposure.optional(),
        chewingTobacco: exposure.optional(),
        gutkha: exposure.optional(),
        arecaNut: exposure.optional(),
        reverseSmoking: exposure.optional(),
        other: exposure.optional(),
      })
      .strict()
      .default({}),
    symptoms: z
      .object({
        ulcer: symptom.optional(),
        whitePatch: symptom.optional(),
        redPatch: symptom.optional(),
        pain: symptom.optional(),
        swallowingDifficulty: symptom.optional(),
        restrictedMouthOpening: symptom.optional(),
        bleeding: symptom.optional(),
        visibleGrowth: symptom.optional(),
      })
      .strict()
      .default({}),
  })
  .strict();

export const registrationIdentitySchema = registrationIdentityObject.refine(
  (value) => value.dob || value.age !== undefined,
  {
    path: ['dob'],
    message: 'Provide a date of birth or age.',
  },
);

export const duplicateCheckSchema = registrationIdentityObject.pick({
  name: true,
  dob: true,
  age: true,
  phone: true,
  village: true,
});

export const registerScreeningPatientSchema = registrationIdentitySchema
  .extend({
    duplicateChoice: z.enum(['use_existing', 'confirm_new']),
    existingPatientRef: objectId.optional(),
    consents: z
      .object({
        oralExamination: z.boolean(),
        imaging: z.boolean(),
        teleconsultation: z.boolean(),
        dataProcessing: z.boolean(),
      })
      .strict(),
    consentMethod: z.enum(['written', 'verbal', 'digital']),
  })
  .strict()
  .refine(
    (value) =>
      (value.duplicateChoice === 'use_existing' && Boolean(value.existingPatientRef)) ||
      (value.duplicateChoice === 'confirm_new' && !value.existingPatientRef),
    { path: ['duplicateChoice'], message: 'Choose an existing match or confirm a new record.' },
  )
  .refine((value) => value.consents.dataProcessing, {
    path: ['consents', 'dataProcessing'],
    message: 'Data-processing consent is required before saving this registration.',
  });

export const screeningMediaParamsSchema = z.object({
  id: objectId,
});
export const mediaBodySiteSchema = z.enum([
  'tongue',
  'left_cheek',
  'right_cheek',
  'palate',
  'gums',
  'floor_of_mouth',
]);
export const investigationCreateSchema = z
  .object({
    screeningRef: objectId,
    type: z.enum(['clinical_reexamination', 'biopsy', 'histopathology', 'ct', 'mri', 'other']),
    details: z.string().trim().min(2).max(1500),
    classification: z.enum([
      'screen_positive',
      'clinical_suspicion',
      'precancer',
      'pathology_confirmed',
    ]),
    state: z
      .enum([
        'advised',
        'scheduled',
        'sample_collected',
        'report_pending',
        'report_received',
        'clinician_reviewed',
        'next_action',
      ])
      .default('advised'),
    nextAction: z.string().trim().max(1500).optional(),
  })
  .strict()
  .refine(
    (value) => value.classification !== 'pathology_confirmed' || value.type === 'histopathology',
    { path: ['classification'], message: 'Pathology confirmation requires histopathology.' },
  );

export const investigationUpdateSchema = z
  .object({
    state: z
      .enum([
        'advised',
        'scheduled',
        'sample_collected',
        'report_pending',
        'report_received',
        'clinician_reviewed',
        'next_action',
      ])
      .optional(),
    classification: z
      .enum(['screen_positive', 'clinical_suspicion', 'precancer', 'pathology_confirmed'])
      .optional(),
    nextAction: z.string().trim().max(1500).optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'Provide at least one investigation update.');

export const investigationIdParamSchema = z.object({ id: objectId });
