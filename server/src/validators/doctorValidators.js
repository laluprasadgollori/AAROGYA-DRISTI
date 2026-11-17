import { z } from 'zod';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Enter a valid record ID.');
const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date in YYYY-MM-DD format.')
  .refine((value) => !Number.isNaN(Date.parse(`${value}T00:00:00.000Z`)), 'Enter a valid date.');

export const doctorQueueQuerySchema = z
  .object({
    priority: z.enum(['urgent', 'priority', 'specialist', 'routine']).optional(),
    status: z
      .enum(['new', 'scheduled', 'in_progress', 'completed', 'referred', 'recapture_requested'])
      .optional(),
    village: z.string().trim().min(1).max(120).optional(),
    date: day.optional(),
  })
  .strict();

export const doctorCaseParamSchema = z.object({ id: objectId }).strict();

export const createPrescriptionSchema = z
  .object({
    patientId: objectId,
    items: z
      .array(
        z
          .object({
            name: z.string().trim().min(1).max(160),
            instructions: z.string().trim().min(1).max(500),
            duration: z.string().trim().max(120).optional(),
          })
          .strict(),
      )
      .min(1)
      .max(50),
    notes: z.string().trim().max(1000).optional(),
  })
  .strict();

export const reviewDoctorCaseSchema = z
  .object({
    decision: z.enum(['agree', 'disagree', 'defer']),
    findings: z.union([z.string().trim().max(3000), z.record(z.any())]).optional(),
    notes: z.string().trim().max(3000).optional(),
    conclusion: z.string().trim().max(3000).optional(),
    nextSteps: z.string().trim().max(2000).optional(),
    requestRecapture: z.boolean().optional(),
    requestMoreInfo: z.boolean().optional(),
    aiOutputRef: objectId.optional(),
    screeningRef: objectId.optional(),
  })
  .strict();

export const createReferralSchema = z
  .object({
    patientId: objectId.optional(),
    patientRef: objectId.optional(),
    specialty: z.string().trim().min(2).max(180),
    hospital: z.string().trim().max(180).optional(),
    hospitalRef: objectId.optional(),
    destinationName: z.string().trim().max(180).optional(),
    priority: z.enum(['routine', 'specialist', 'urgent', 'priority']).optional(),
    reason: z.string().trim().min(3).max(1500),
    screeningRef: objectId.optional(),
    clinicalReviewRef: objectId.optional(),
    notes: z.string().trim().max(2000).optional(),
  })
  .strict();

export const updateReferralSchema = z
  .object({
    priority: z.enum(['routine', 'specialist', 'urgent', 'priority']).optional(),
    specialty: z.string().trim().max(180).optional(),
    hospital: z.string().trim().max(180).optional(),
    hospitalRef: objectId.optional(),
    destinationName: z.string().trim().max(180).optional(),
    reason: z.string().trim().max(1500).optional(),
    status: z
      .enum(['pending', 'accepted', 'scheduled', 'completed', 'declined', 'cancelled'])
      .optional(),
    notes: z.string().trim().max(2000).optional(),
  })
  .strict();

export const specialistAssessmentSchema = z
  .object({
    status: z.enum(['pending', 'scheduled', 'completed', 'not_required']),
  })
  .strict();

export const requestConsultationSchema = z
  .object({
    doctorId: objectId,
    hospitalId: objectId.optional(),
    preferredDate: day.optional(),
    startsAt: z.string().datetime().optional(),
    mode: z.enum(['in_person', 'video']).default('video'),
    reason: z.string().trim().max(1000).optional(),
  })
  .strict();

export const rescheduleConsultationSchema = z
  .object({
    startsAt: z.string().datetime(),
    endsAt: z.string().datetime().optional(),
    reason: z.string().trim().max(500).optional(),
  })
  .strict();

export const consultationNotesSchema = z
  .object({
    date: z.string().datetime().optional(),
    clinician: z.string().trim().max(120).optional(),
    notes: z.string().trim().min(1).max(5000),
    outcome: z.string().trim().max(500).optional(),
    nextAction: z.string().trim().max(1000).optional(),
  })
  .strict();
