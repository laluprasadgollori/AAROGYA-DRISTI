import { z } from 'zod';
import { getAiLanguage } from '../config/aiLanguages.js';

export const aiSessionStartSchema = z
  .object({
    language: z
      .string()
      .regex(/^[a-z]{2,3}(?:-[A-Z]{2})?$/)
      .default('en'),
    consentConfirmed: z.literal(true),
  })
  .strict();

export const aiMessageSchema = z
  .object({
    message: z.string().trim().min(1).max(2000),
  })
  .strict();

export const aiSessionIdSchema = z.object({
  id: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid session identifier.'),
});

export const aiAppointmentParamSchema = z.object({
  appointmentId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid appointment identifier.'),
});

export const aiAttachSchema = z
  .object({
    appointmentId: z.string().regex(/^[a-f\d]{24}$/i),
  })
  .strict();

export const aiSpeechTextSchema = z
  .object({
    text: z.string().trim().min(1).max(4000),
  })
  .strict();

const aiObjectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid session identifier.');

export const aiDoctorChatSchema = z
  .object({
    sessionId: aiObjectId,
    message: z.string().trim().min(1).max(2000),
  })
  .strict();

export const aiDoctorSessionBodySchema = z.object({ sessionId: aiObjectId }).strict();

export const aiDoctorSessionQuerySchema = z.object({ sessionId: aiObjectId }).strict();

export const aiDoctorTextToSpeechSchema = z
  .object({
    sessionId: aiObjectId,
    text: z.string().trim().min(1).max(4000),
  })
  .strict();

export const aiDoctorFeedbackSchema = z
  .object({
    sessionId: aiObjectId,
    rating: z.enum(['helpful', 'not_helpful']),
    comment: z.string().trim().max(500).optional(),
  })
  .strict();

export const aiConfigurationSchema = z
  .object({
    provider: z.enum(['openai_compatible', 'disabled']),
    enabledLanguages: z
      .array(z.string().regex(/^[a-z]{2,3}(?:-[A-Z]{2})?$/))
      .min(1)
      .max(20)
      .refine(
        (languages) =>
          languages.every((language) => {
            const config = getAiLanguage(language);
            return (
              config &&
              (['en', 'te'].includes(language) ||
                (['redFlags', 'medicineRequests', 'identityQuestions', 'unsafeReplies'].every(
                  (group) => config.safetyPatterns?.[group]?.length,
                ) &&
                  config.unsafeReply))
            );
          }),
        'Add each language and its safety patterns to aiLanguages.js first.',
      ),
    safetyText: z.string().trim().min(20).max(1000),
    avatarProviderEnabled: z.boolean(),
  })
  .strict();
