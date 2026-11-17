import { z } from 'zod';
import { roles, doctorTypes } from '../models/modelEnums.js';

const emailSchema = z
  .string()
  .trim()
  .email()
  .max(254)
  .transform((value) => value.toLowerCase());
const passwordSchema = z
  .string()
  .min(12, 'Use at least 12 characters.')
  .max(128, 'Use no more than 128 characters.')
  .regex(/[a-z]/, 'Include a lowercase letter.')
  .regex(/[A-Z]/, 'Include an uppercase letter.')
  .regex(/\d/, 'Include a number.')
  .regex(/[^A-Za-z0-9]/, 'Include a symbol.')
  .refine((value) => !/(password|qwerty|letmein|123456)/i.test(value), {
    message: 'Choose a less common password.',
  });

export const registerInputSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    email: emailSchema,
    phone: z
      .string()
      .trim()
      .regex(/^[+\d][\d\s()-]{7,19}$/),
    password: passwordSchema,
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
    pinCode: z.string().trim().regex(/^\d{6}$/).optional(),
    emergencyContact: z
      .object({
        name: z.string().trim().max(120).optional(),
        phone: z.preprocess(
          (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
          z.string().trim().regex(/^[+\d][\d\s()-]{7,19}$/).optional(),
        ),
        relationship: z.string().trim().max(80).optional(),
      })
      .strict()
      .optional(),
    allergies: z.string().trim().max(2000).optional(),
    medicalHistory: z.string().trim().max(4000).optional(),
  })
  .strict()
  .refine((value) => value.age !== undefined || value.dob !== undefined, {
    path: ['age'],
    message: 'Provide your age or date of birth.',
  });

export const loginInputSchema = z
  .object({
    email: emailSchema,
    password: z.string().min(1).max(128),
  })
  .strict();

export const emailInputSchema = z.object({ email: emailSchema }).strict();
export const resetPasswordInputSchema = z
  .object({ token: z.string().min(32).max(256), password: passwordSchema })
  .strict();
export const changePasswordInputSchema = z
  .object({
    currentPassword: z.string().min(1).max(128),
    newPassword: passwordSchema,
  })
  .strict()
  .refine((value) => value.currentPassword !== value.newPassword, {
    path: ['newPassword'],
    message: 'Choose a password different from your current password.',
  });
export const mfaChallengeInputSchema = z
  .object({
    challengeToken: z.string().min(20).max(4096),
    code: z.string().trim().min(6).max(32),
  })
  .strict();
export const mfaSetupInputSchema = z.object({ setupToken: z.string().min(20).max(4096) }).strict();
export const updateProfileInputSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    phone: z
      .string()
      .trim()
      .regex(/^[+\d][\d\s()-]{7,19}$/)
      .optional(),
  })
  .strict()
  .refine(
    (value) => Object.keys(value).length > 0,
    'Provide at least one profile field to update.',
  );
export const adminCreateUserInputSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    email: emailSchema,
    phone: z
      .string()
      .trim()
      .regex(/^[+\d][\d\s()-]{7,19}$/)
      .optional(),
    role: z
      .enum(roles)
      .refine((role) => role !== 'patient', 'Use patient registration for patients.'),
    doctorType: z.enum(doctorTypes).optional(),
    hospitalRef: z
      .string()
      .regex(/^[a-f\d]{24}$/i)
      .optional(),
    qualification: z.string().trim().min(2).max(160).optional(),
    specialities: z.array(z.string().trim().min(1).max(100)).max(20).optional(),
    registrationNumber: z.string().trim().max(60).optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.role === 'doctor' && !value.doctorType) {
      context.addIssue({ code: 'custom', path: ['doctorType'], message: 'Select a doctor type.' });
    }
    if (value.role !== 'doctor' && value.doctorType) {
      context.addIssue({
        code: 'custom',
        path: ['doctorType'],
        message: 'Only doctors can have a doctor type.',
      });
    }
    if (['doctor', 'health_worker', 'hospital_admin'].includes(value.role) && !value.hospitalRef) {
      context.addIssue({
        code: 'custom',
        path: ['hospitalRef'],
        message: 'Select the staff member’s hospital.',
      });
    }
  });
