import { z } from 'zod';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Enter a valid record ID.');
const date = z.coerce.date();

export const navigationQuerySchema = z
  .object({
    status: z.enum(['open', 'in_progress', 'completed', 'cancelled']).optional(),
    priority: z.enum(['urgent', 'priority', 'routine']).optional(),
    type: z
      .enum([
        'appointment_follow_up',
        'referral_follow_up',
        'specialist_assessment',
        'investigation',
        'treatment_linkage',
        'transport',
        'other',
      ])
      .optional(),
    village: z.string().trim().min(1).max(120).optional(),
    olderThanDays: z.coerce.number().int().min(0).max(3650).optional(),
  })
  .strict();

export const createNavigationTaskSchema = z
  .object({
    patientId: objectId,
    assignedTo: objectId.optional(),
    type: z.enum([
      'appointment_follow_up',
      'referral_follow_up',
      'specialist_assessment',
      'investigation',
      'treatment_linkage',
      'transport',
      'other',
    ]),
    priority: z.enum(['urgent', 'priority', 'routine']).default('routine'),
    dueAt: date.optional(),
    followUpDueAt: date.optional(),
    referralRef: objectId.optional(),
    investigationRef: objectId.optional(),
    notes: z.string().trim().max(1500).optional(),
  })
  .strict();

export const navigationTaskParamSchema = z.object({ id: objectId }).strict();
export const updateNavigationTaskSchema = z
  .object({
    status: z.enum(['open', 'in_progress', 'completed', 'cancelled']).optional(),
    dueAt: date.nullable().optional(),
    followUpDueAt: date.nullable().optional(),
    notes: z.string().trim().max(1500).optional(),
    priority: z.enum(['urgent', 'priority', 'routine']).optional(),
    assignedTo: objectId.optional(),
  })
  .strict();
export const navigationContactSchema = z
  .object({
    date: date.optional(),
    method: z.enum(['phone', 'home_visit', 'sms', 'other']),
    outcome: z.string().trim().min(1).max(300),
  })
  .strict();
export const transportSupportSchema = z
  .object({
    distanceKm: z.number().min(0).max(2000).optional(),
    vehicleNeeded: z.boolean().optional(),
    ambulanceNeeded: z.boolean().optional(),
    status: z.enum(['not_requested', 'requested', 'approved', 'arranged', 'declined']),
  })
  .strict();
export const treatmentMilestonesSchema = z
  .object({
    consultationAt: date.nullable().optional(),
    investigationAt: date.nullable().optional(),
    reportAt: date.nullable().optional(),
    treatmentStartAt: date.nullable().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'Update at least one milestone.');

const locationFilter = z.string().trim().min(1).max(160).optional();
export const districtQuerySchema = z
  .object({
    village: locationFilter,
    phc: locationFilter,
    mandal: locationFilter,
    from: date.optional(),
    to: date.optional(),
  })
  .strict()
  .refine((value) => !value.from || !value.to || value.from <= value.to, {
    message: 'The start date must be on or before the end date.',
  });
