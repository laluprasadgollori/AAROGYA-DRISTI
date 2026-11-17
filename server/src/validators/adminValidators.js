import { z } from 'zod';
import { roles } from '../models/modelEnums.js';
import { aiConfigurationSchema } from './aiValidators.js';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid identifier.');
const phone = z
  .string()
  .trim()
  .regex(/^[+\d][\d\s()-]{7,19}$/);
const dayHoursSchema = z.string().trim().max(80);

export const hospitalProfileSchema = z
  .object({
    name: z.string().trim().min(2).max(180).optional(),
    phone: phone.optional(),
    contactEmail: z.string().trim().email().max(254).optional(),
    contactPerson: z.string().trim().max(120).optional(),
    facilities: z.array(z.string().trim().min(1).max(100)).max(50).optional(),
    address: z
      .object({
        village: z.string().trim().max(120).optional(),
        city: z.string().trim().max(120).optional(),
        mandal: z.string().trim().max(120).optional(),
        district: z.string().trim().max(120).optional(),
        state: z.string().trim().max(120).optional(),
        pinCode: z
          .string()
          .trim()
          .regex(/^\d{6}$/)
          .optional(),
      })
      .strict()
      .optional(),
    location: z
      .object({
        type: z.literal('Point').default('Point'),
        coordinates: z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]),
      })
      .strict()
      .optional(),
    departments: z.array(z.string().trim().min(1).max(100)).max(50).optional(),
    openingHours: z
      .object({
        monday: dayHoursSchema.optional(),
        tuesday: dayHoursSchema.optional(),
        wednesday: dayHoursSchema.optional(),
        thursday: dayHoursSchema.optional(),
        friday: dayHoursSchema.optional(),
        saturday: dayHoursSchema.optional(),
        sunday: dayHoursSchema.optional(),
      })
      .strict()
      .optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'Provide at least one hospital field.');

export const doctorVerificationSchema = z.object({ isVerified: z.boolean() }).strict();

export const doctorCreateSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    email: z.string().trim().email().max(254),
    phone: phone.optional(),
    doctorType: z.enum(['medical_officer', 'specialist']),
    qualification: z.string().trim().min(2).max(160),
    specialities: z.array(z.string().trim().min(1).max(100)).min(1).max(20),
    registrationNumber: z.string().trim().max(60).optional(),
    department: z.string().trim().max(100).optional(),
    experienceYears: z.number().min(0).max(80).optional(),
    hospitalRef: objectId.optional(),
  })
  .strict();

export const doctorUpdateSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    phone: phone.optional(),
    doctorType: z.enum(['medical_officer', 'specialist']).optional(),
    qualification: z.string().trim().min(2).max(160).optional(),
    specialities: z.array(z.string().trim().min(1).max(100)).min(1).max(20).optional(),
    registrationNumber: z.string().trim().max(60).optional(),
    department: z.string().trim().max(100).optional(),
    experienceYears: z.number().min(0).max(80).optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'Provide at least one doctor field.');

export const doctorIdSchema = z.object({ id: objectId }).strict();
export const doctorStatusSchema = z.object({ isActive: z.boolean() }).strict();
export const slotTemplateSchema = z
  .object({
    doctorRef: objectId.optional(),
    department: z.string().trim().min(1).max(100),
    weekdays: z.array(z.number().int().min(0).max(6)).min(1).max(7),
    startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    endTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    slotLengthMinutes: z.number().int().min(5).max(240),
    capacity: z.literal(1),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine((value) => value.startTime < value.endTime, {
    path: ['endTime'],
    message: 'End time must be later than start time.',
  });

export const slotBlockSchema = z
  .object({
    doctorRef: objectId.optional(),
    startsAt: z.coerce.date(),
    endsAt: z.coerce.date(),
    reason: z.string().trim().min(3).max(300),
  })
  .strict()
  .refine((value) => value.endsAt > value.startsAt, {
    path: ['endsAt'],
    message: 'Block end must be after its start.',
  });

export const appointmentQuerySchema = z
  .object({
    from: z.coerce.date().optional(),
    to: z.coerce.date().optional(),
    department: z.string().trim().max(100).optional(),
    doctorRef: objectId.optional(),
    status: z
      .enum(['requested', 'scheduled', 'completed', 'cancelled', 'no_show', 'attended', 'missed'])
      .optional(),
  })
  .strict()
  .refine((value) => !value.from || !value.to || value.to >= value.from, {
    path: ['to'],
    message: 'End date must be on or after the start date.',
  });

export const appointmentActionSchema = z
  .object({
    action: z.enum(['confirm', 'reschedule', 'attended', 'missed']),
    startsAt: z.coerce.date().optional(),
    missedReason: z
      .enum([
        'unable_to_attend',
        'transport_unavailable',
        'schedule_conflict',
        'could_not_contact',
        'other',
      ])
      .optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.action === 'reschedule' && !value.startsAt) {
      context.addIssue({
        code: 'custom',
        path: ['startsAt'],
        message: 'Choose a new date and time.',
      });
    }
    if (value.action === 'missed' && !value.missedReason) {
      context.addIssue({
        code: 'custom',
        path: ['missedReason'],
        message: 'Provide a missed-visit reason.',
      });
    }
  });

export const hospitalRegistryCreateSchema = z
  .object({
    code: z
      .string()
      .trim()
      .min(2)
      .max(30)
      .regex(/^[a-zA-Z0-9-]+$/),
    name: z.string().trim().min(2).max(180),
    type: z.enum(['phc', 'community_health_centre', 'district_hospital', 'other']),
    phone: phone.optional(),
    contactEmail: z.string().trim().email().max(254).optional(),
    contactPerson: z.string().trim().max(120).optional(),
    facilities: z.array(z.string().trim().min(1).max(100)).max(50).optional(),
    address: z
      .object({
        village: z.string().trim().max(120).optional(),
        city: z.string().trim().max(120).optional(),
        mandal: z.string().trim().max(120).optional(),
        district: z.string().trim().max(120).optional(),
        state: z.string().trim().max(120).optional(),
        pinCode: z
          .string()
          .trim()
          .regex(/^\d{6}$/)
          .optional(),
      })
      .strict()
      .optional(),
    location: z
      .object({
        type: z.literal('Point').default('Point'),
        coordinates: z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]),
      })
      .strict()
      .optional(),
    departments: z.array(z.string().trim().min(1).max(100)).max(50).optional(),
    openingHours: hospitalProfileSchema.shape.openingHours,
    isActive: z.boolean().optional(),
  })
  .strict();

export const hospitalIdSchema = z.object({ id: objectId }).strict();
export const hospitalVerificationSchema = z.object({ isVerified: z.boolean() }).strict();
export const appointmentStatusSchema = z
  .object({
    status: z.enum(['scheduled', 'cancelled', 'completed', 'attended', 'missed', 'no_show']),
  })
  .strict();
export const adminUserStatusSchema = z.object({ isActive: z.boolean() }).strict();
export const hospitalAdminAssignSchema = z.object({ userRef: objectId.nullable() }).strict();
export const adminUserQuerySchema = z
  .object({
    search: z.string().trim().max(120).optional(),
    role: z.enum(roles).optional(),
    isActive: z.enum(['true', 'false']).optional(),
    hospitalRef: objectId.optional(),
  })
  .strict();
export const adminUserActionSchema = z
  .object({
    action: z.enum([
      'set_role',
      'disable',
      'enable',
      'force_password_reset',
      'unlock',
      'reset_mfa',
    ]),
    role: z.enum(roles).optional(),
    doctorType: z.enum(['medical_officer', 'specialist']).optional(),
    hospitalRef: objectId.nullable().optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.action === 'set_role' && !value.role) {
      context.addIssue({ code: 'custom', path: ['role'], message: 'Choose a role.' });
    }
    if (value.role === 'doctor' && !value.doctorType) {
      context.addIssue({ code: 'custom', path: ['doctorType'], message: 'Choose a doctor type.' });
    }
    if (['doctor', 'health_worker', 'hospital_admin'].includes(value.role) && !value.hospitalRef) {
      context.addIssue({ code: 'custom', path: ['hospitalRef'], message: 'Select a hospital.' });
    }
  });
export const auditQuerySchema = z
  .object({
    userRef: objectId.optional(),
    patientRef: objectId.optional(),
    action: z
      .enum([
        'login',
        'failed_login',
        'logout',
        'read',
        'create',
        'update',
        'export',
        'password_change',
        'role_change',
        'access_denied',
        'break_glass',
        'data_request',
        'anomaly_alert',
        'retention_review',
      ])
      .optional(),
    from: z.coerce.date().optional(),
    to: z.coerce.date().optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(50),
  })
  .strict();
export const adminAiConfigurationSchema = aiConfigurationSchema.extend({
  modelName: z.string().trim().max(120).default(''),
  urgentReferralSlaHours: z.number().int().min(1).max(168).default(24),
  disclaimerText: z
    .string()
    .trim()
    .min(10)
    .max(1000)
    .default('Informational only. Not a medical diagnosis or a substitute for clinical care.'),
  emergencyNumber: z
    .string()
    .trim()
    .regex(/^[+\d][\d\s()-]{2,19}$/)
    .default('112'),
  featureFlags: z
    .object({
      patient: z.boolean().default(true),
      screening: z.boolean().default(true),
      aiDoctor: z.boolean().default(true),
      teleconsultation: z.boolean().default(true),
      offlineSync: z.boolean().default(true),
    })
    .strict()
    .default({}),
});
