import { z } from 'zod';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid identifier.');
const patientFields = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    phone: z
      .string()
      .trim()
      .regex(/^[+\d][\d\s()-]{7,19}$/)
      .optional(),
    dob: z.coerce.date().optional(),
    age: z.number().int().min(0).max(125).optional(),
    sex: z.enum(['female', 'male', 'other', 'unknown']).optional(),
    village: z.string().trim().min(1).max(120).optional(),
    habitation: z.string().trim().max(120).optional(),
    gramPanchayat: z.string().trim().max(120).optional(),
    mandal: z.string().trim().max(120).optional(),
    phc: z.string().trim().max(160).optional(),
    preferredLanguage: z.enum(['en', 'te']).optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'Provide at least one correction.');

export const consentQuerySchema = z.object({ patientId: objectId.optional() }).strict();
export const consentCreateSchema = z
  .object({
    patientId: objectId.optional(),
    consentType: z.enum(['examination', 'imaging', 'teleconsultation', 'data_processing']),
    language: z.enum(['en', 'te']),
    textVersion: z.string().trim().min(1).max(40),
    method: z.enum(['written', 'verbal', 'digital']),
  })
  .strict();
export const consentIdSchema = z.object({ id: objectId }).strict();
export const doctorAccessRequestSchema = z
  .object({
    patientId: objectId,
    scope: z.enum(['clinical_case', 'consultations', 'prescriptions']),
    purpose: z.string().trim().min(10).max(500),
    language: z.enum(['en', 'te']),
  })
  .strict();
export const breakGlassSchema = z
  .object({
    patientId: objectId,
    reason: z.string().trim().min(20).max(500),
  })
  .strict();
export const dataRequestSchema = z.discriminatedUnion('requestType', [
  z.object({ requestType: z.literal('correction'), changes: patientFields }).strict(),
  z.object({ requestType: z.literal('erasure') }).strict(),
]);
export const privacyDecisionSchema = z
  .object({
    decision: z.enum(['approve', 'reject']),
    reason: z.string().trim().min(5).max(500),
  })
  .strict();
export const retentionPolicySchema = z
  .object({
    periods: z
      .object({
        authenticationSessionsDays: z.number().int().min(1).max(3650),
        notificationsDays: z.number().int().min(1).max(3650),
        simulatedMessagesDays: z.number().int().min(1).max(3650),
        clinicalRecordsDays: z.number().int().min(1).max(36500),
        auditEvidenceDays: z.number().int().min(365).max(36500),
      })
      .strict(),
  })
  .strict();
