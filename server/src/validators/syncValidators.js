import { z } from 'zod';

const syncOperationSchema = z
  .object({
    clientOpId: z.string().uuid(),
    type: z.enum([
      'consultation_note',
      'appointment_request',
      'learning_progress',
      'patient_registration',
      'screening_draft',
    ]),
    payload: z.record(z.string(), z.unknown()),
    createdAt: z.coerce.date(),
    attempts: z.number().int().min(0).max(100).optional(),
  })
  .strict();

export const syncBatchSchema = z
  .object({ operations: z.array(syncOperationSchema).min(1).max(25) })
  .strict()
  .superRefine(({ operations }, context) => {
    const ids = new Set();
    operations.forEach((operation, index) => {
      if (ids.has(operation.clientOpId)) {
        context.addIssue({
          code: 'custom',
          path: ['operations', index, 'clientOpId'],
          message: 'Each batch operation must have a unique ID.',
        });
      }
      ids.add(operation.clientOpId);
    });
  });
