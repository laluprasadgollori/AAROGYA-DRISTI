import { z } from 'zod';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Enter a valid record ID.');
const phone = z
  .string()
  .trim()
  .regex(/^[+\d][\d\s()-]{7,19}$/, 'Enter a valid phone number.');
const optionalPhone = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  phone.optional(),
);

export const patientProfileSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    dob: z.coerce.date().max(new Date()).optional(),
    age: z.number().int().min(0).max(125).optional(),
    sex: z.enum(['female', 'male', 'other', 'unknown']).optional(),
    phone: phone.optional(),
    village: z.string().trim().min(1).max(120).optional(),
    habitation: z.string().trim().max(120).optional(),
    gramPanchayat: z.string().trim().max(120).optional(),
    mandal: z.string().trim().max(120).optional(),
    phc: z.string().trim().max(160).optional(),
    district: z.string().trim().max(120).optional(),
    state: z.string().trim().max(120).optional(),
    pinCode: z
      .string()
      .trim()
      .regex(/^\d{6}$/)
      .optional(),
    preferredLanguage: z.enum(['en', 'te']).optional(),
    allergies: z.string().trim().max(2000).optional(),
    medicalHistory: z.string().trim().max(4000).optional(),
    emergencyContact: z
      .object({
        name: z.string().trim().max(120).optional(),
        phone: optionalPhone,
        relationship: z.string().trim().max(80).optional(),
      })
      .optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'Provide at least one profile field.');

export const qrGenerateSchema = z
  .object({ purpose: z.enum(['registration', 'patient_portal']).default('registration') })
  .strict();
export const qrTokenParamSchema = z
  .object({ token: z.string().regex(/^[A-Za-z0-9_-]{40,60}$/) })
  .strict();
export const qrRegisterSchema = z
  .object({
    token: z.string().regex(/^[A-Za-z0-9_-]{40,60}$/),
    ...{
      name: z.string().trim().min(2).max(120),
      email: z.string().trim().email().max(254),
      phone: z
        .string()
        .trim()
        .regex(/^[+\d][\d\s()-]{7,19}$/),
      password: z.string().min(12).max(128),
      age: z.number().int().min(0).max(125).optional(),
      dob: z.coerce.date().optional(),
      sex: z.enum(['female', 'male', 'other', 'unknown']),
      village: z.string().trim().min(1).max(120),
      habitation: z.string().trim().max(120).optional(),
      gramPanchayat: z.string().trim().max(120).optional(),
      mandal: z.string().trim().max(120).optional(),
      phc: z.string().trim().max(160).optional(),
      district: z.string().trim().max(120).optional(),
      state: z.string().trim().max(120).optional(),
      pinCode: z
        .string()
        .trim()
        .regex(/^\d{6}$/)
        .optional(),
      emergencyContact: z
        .object({
          name: z.string().trim().max(120).optional(),
          phone: optionalPhone,
          relationship: z.string().trim().max(80).optional(),
        })
        .strict()
        .optional(),
      allergies: z.string().trim().max(2000).optional(),
      medicalHistory: z.string().trim().max(4000).optional(),
    },
  })
  .strict()
  .refine((value) => value.age !== undefined || value.dob !== undefined, {
    path: ['age'],
    message: 'Provide your age or date of birth.',
  });
export const qrLookupSchema = z
  .object({ token: z.string().regex(/^[A-Za-z0-9_-]{40,60}$/) })
  .strict();

export const hospitalQuerySchema = z
  .object({
    city: z.string().trim().max(120).optional(),
    department: z.string().trim().max(100).optional(),
    query: z.string().trim().max(120).optional(),
  })
  .strict();

export const doctorDirectoryQuerySchema = z
  .object({
    query: z.string().trim().max(120).optional(),
    hospitalRef: objectId.optional(),
    department: z.string().trim().max(100).optional(),
    speciality: z.string().trim().max(100).optional(),
  })
  .strict();

export const appointmentAvailableSlotsSchema = z
  .object({
    doctorId: objectId,
    hospitalId: objectId.optional(),
    department: z.string().trim().max(100).optional(),
    date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .refine(
        (value) => !Number.isNaN(Date.parse(`${value}T00:00:00.000Z`)),
        'Enter a valid date.',
      ),
  })
  .strict();

export const idParamSchema = z.object({ id: objectId }).strict();
export const dateQuerySchema = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).strict();

export const createAppointmentSchema = z
  .object({
    hospitalId: objectId,
    doctorId: objectId,
    department: z.string().trim().max(100).optional(),
    startsAt: z.coerce.date(),
    type: z.enum(['screening', 'consultation', 'follow_up']),
    mode: z.enum(['in_person', 'video']).default('in_person'),
    notes: z.string().trim().max(1000).optional(),
  })
  .strict()
  .refine((value) => value.mode !== 'video' || value.type !== 'screening', {
    path: ['mode'],
    message: 'Video visits are available for consultations and follow-ups.',
  });

export const rescheduleAppointmentSchema = z.object({ startsAt: z.coerce.date() }).strict();
export const videoConsentSchema = z.object({ consentAccepted: z.literal(true) }).strict();
export const videoNotesSchema = z.object({ notes: z.string().trim().min(1).max(5000) }).strict();

const reminderFields = {
  medicineName: z.string().trim().min(1).max(160),
  instructions: z.string().trim().max(1000).optional(),
  scheduleTimes: z
    .array(z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/))
    .min(1)
    .max(12),
  repeat: z.enum(['daily', 'weekly', 'custom']).default('daily'),
  repeatDays: z.array(z.number().int().min(0).max(6)).max(7).default([]),
  timezone: z.string().trim().max(80).default('Asia/Kolkata'),
  startsAt: z.coerce.date(),
  endsAt: z.coerce.date().optional(),
};

export const createReminderSchema = z
  .object(reminderFields)
  .strict()
  .refine((value) => value.repeat === 'daily' || value.repeatDays.length > 0, {
    path: ['repeatDays'],
    message: 'Choose at least one weekday for a non-daily reminder.',
  });
export const updateReminderSchema = z
  .object({
    medicineName: reminderFields.medicineName.optional(),
    instructions: reminderFields.instructions,
    scheduleTimes: reminderFields.scheduleTimes.optional(),
    repeat: reminderFields.repeat.optional(),
    repeatDays: reminderFields.repeatDays.optional(),
    timezone: reminderFields.timezone.optional(),
    startsAt: reminderFields.startsAt.optional(),
    endsAt: reminderFields.endsAt,
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'Provide at least one reminder field.')
  .refine(
    (value) => !value.repeat || value.repeat === 'daily' || (value.repeatDays?.length ?? 0) > 0,
    {
      path: ['repeatDays'],
      message: 'Choose at least one weekday for a non-daily reminder.',
    },
  );

export const reminderLogSchema = z
  .object({
    scheduledFor: z.coerce.date(),
    status: z.enum(['taken', 'skipped']),
  })
  .strict();

export const contentQuerySchema = z
  .object({
    language: z.enum(['en', 'te']).default('en'),
    topic: z.enum(['prevention', 'symptoms', 'screening', 'care', 'wellbeing']).optional(),
    department: z.string().trim().min(1).max(120).optional(),
  })
  .strict();
export const progressSchema = z.object({ progressPercent: z.number().min(0).max(100) }).strict();
export const educationProgressSchema = z
  .object({
    contentId: objectId,
    progressPercent: z.number().min(0).max(100),
  })
  .strict();
export const explainTermsSchema = z
  .object({
    terms: z.array(z.string().trim().min(1).max(160)).min(1).max(10),
    language: z.enum(['en', 'te']).default('en'),
  })
  .strict();
