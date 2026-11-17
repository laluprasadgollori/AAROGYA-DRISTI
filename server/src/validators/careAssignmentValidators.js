import { z } from 'zod';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Enter a valid record ID.');

export const careManagementQuerySchema = z.object({ hospitalRef: objectId.optional() }).strict();

export const linkPatientHospitalSchema = z.object({ hospitalRef: objectId.nullable() }).strict();

export const createCareAssignmentSchema = z
  .object({
    hospitalRef: objectId.optional(),
    patientRef: objectId,
    assigneeRef: objectId,
  })
  .strict();

export const careAssignmentIdSchema = z.object({ id: objectId }).strict();
