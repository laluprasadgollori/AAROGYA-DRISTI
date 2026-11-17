import { z } from 'zod';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Enter a valid record ID.');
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

export const createScreeningSchema = z
  .object({
    patientRef: objectId,
    screeningType: z.literal('oral_cavity').default('oral_cavity'),
    consentAccepted: z.literal(true),
    consentMethod: z.enum(['written', 'verbal', 'digital']),
    findings: z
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
    notes: z.string().trim().max(1500).optional(),
  })
  .strict();

export const screeningIdParamSchema = z.object({
  id: objectId,
});

export const clinicalScreeningReviewSchema = z
  .object({
    decision: z.enum(['agree', 'disagree', 'defer']),
    conclusion: z.string().trim().min(2).max(3000),
    nextSteps: z.string().trim().max(2000).optional(),
    aiOutputRef: objectId.optional(),
  })
  .strict();
