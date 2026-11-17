import { z } from 'zod';

export const simulateReminderSchema = z
  .object({
    userRef: z
      .string()
      .regex(/^[a-f\d]{24}$/i)
      .optional(),
    channel: z.enum(['sms', 'whatsapp']),
    templateId: z.enum([
      'appointment_confirmation',
      'appointment_reminder',
      'appointment_reschedule',
      'missed_visit',
    ]),
    language: z.enum(['en', 'te']),
  })
  .strict();
