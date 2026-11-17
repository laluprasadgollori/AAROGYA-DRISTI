import { z } from 'zod';
import {
  aiOutputStates,
  clinicalReviewDecisions,
  doctorTypes,
  investigationClassifications,
  investigationStates,
  roles,
} from '../models/modelEnums.js';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Expected a valid record identifier.');
const exposure = z
  .object({
    status: z.enum(['never', 'current', 'former', 'unknown']).optional(),
    durationYears: z.number().min(0).max(120).optional(),
    frequency: z.string().trim().max(120).optional(),
    details: z.string().trim().max(240).optional(),
  })
  .strict();

const symptom = z
  .object({
    present: z.boolean().optional(),
    durationDays: z.number().int().min(0).max(36500).optional(),
    site: z.string().trim().max(120).optional(),
  })
  .strict();

export const userInputSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    email: z.string().trim().email().max(254),
    phone: z.string().trim().max(20).optional(),
    role: z.enum(roles),
    doctorType: z.enum(doctorTypes).optional(),
  })
  .strict()
  .superRefine((user, context) => {
    if (user.role === 'doctor' && !user.doctorType) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['doctorType'],
        message: 'Doctor accounts require a doctorType.',
      });
    }
    if (user.role !== 'doctor' && user.doctorType) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['doctorType'],
        message: 'Only doctor accounts may have a doctorType.',
      });
    }
  });

export const patientInputSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    dob: z.coerce.date().optional(),
    age: z.number().int().min(0).max(125).optional(),
    sex: z.enum(['female', 'male', 'other', 'unknown']),
    phone: z
      .string()
      .trim()
      .regex(/^[+\d][\d\s()-]{7,19}$/),
    village: z.string().trim().min(1).max(120),
    habitation: z.string().trim().max(120).optional(),
    gramPanchayat: z.string().trim().max(120).optional(),
    mandal: z.string().trim().max(120).optional(),
    phc: z.string().trim().max(160).optional(),
    aadhaarLast4: z
      .string()
      .regex(/^\d{4}$/)
      .optional(),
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
      .optional(),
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
      .optional(),
  })
  .strict()
  .superRefine((patient, context) => {
    if (!patient.dob && patient.age === undefined) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['dob'],
        message: 'Provide either a date of birth or age.',
      });
    }
    if (patient.dob && patient.dob > new Date()) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['dob'],
        message: 'Date of birth cannot be in the future.',
      });
    }
  });

export const aiOutputInputSchema = z
  .object({
    screeningRef: objectId,
    patientRef: objectId,
    mediaAssetRef: objectId,
    modelName: z.string().trim().min(1).max(120),
    modelVersion: z.string().trim().min(1).max(80),
    notForClinicalUse: z.literal(true),
    state: z.enum(aiOutputStates),
    localisationProvided: z.boolean().default(false),
    overlay: z
      .object({
        objectKey: z.string().trim().min(1).max(512),
        contentType: z.enum(['image/png', 'image/webp']),
      })
      .strict()
      .optional(),
  })
  .strict()
  .superRefine((output, context) => {
    if (output.overlay && !output.localisationProvided) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['overlay'],
        message: 'An overlay requires explicit model localisation output.',
      });
    }
  });

export const clinicalReviewInputSchema = z
  .object({
    screeningRef: objectId,
    patientRef: objectId,
    aiOutputRef: objectId.optional(),
    decision: z.enum(clinicalReviewDecisions),
    conclusion: z.string().trim().min(2).max(3000),
    nextSteps: z.string().trim().max(2000).optional(),
  })
  .strict();

export const investigationInputSchema = z
  .object({
    patientRef: objectId,
    screeningRef: objectId.optional(),
    referralRef: objectId.optional(),
    hospitalRef: objectId.optional(),
    type: z.enum(['biopsy', 'imaging', 'laboratory', 'other']),
    state: z.enum(investigationStates).default('advised'),
    classification: z.enum(investigationClassifications),
    classificationSource: z.enum(['screening', 'clinician', 'pathology']),
  })
  .strict()
  .superRefine((investigation, context) => {
    if (
      investigation.classification === 'pathology_confirmed' &&
      investigation.classificationSource !== 'pathology'
    ) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['classificationSource'],
        message: 'Pathology-confirmed classification requires a pathology source.',
      });
    }
  });

export const syncOperationInputSchema = z
  .object({
    clientOpId: z.string().trim().min(8).max(160),
    operation: z.enum(['create', 'update']),
    entityType: z.string().trim().min(1).max(100),
    entityId: z.string().trim().max(120).optional(),
    payloadHash: z.string().regex(/^[a-f\d]{64}$/i),
  })
  .strict();

export const consentInputSchema = z
  .object({
    patientRef: objectId,
    consentType: z.enum(['care', 'screening', 'media_capture', 'data_sharing', 'research']),
    status: z.enum(['granted', 'revoked', 'declined']),
    method: z.enum(['written', 'verbal', 'digital']),
  })
  .strict();
