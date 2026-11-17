import { z } from 'zod';

const latitude = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.coerce.number().min(-90).max(90),
);
const longitude = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.coerce.number().min(-180).max(180),
);
const hospitalType = z.enum(['phc', 'community_health_centre', 'district_hospital', 'other']);
const placeId = z.string().regex(/^[A-Za-z0-9._-]{3,256}$/);
const objectId = z.string().regex(/^[a-f\d]{24}$/i);

function requireCoordinatePairs(value, context) {
  if ((value.latitude === undefined) !== (value.longitude === undefined)) {
    context.addIssue({
      code: 'custom',
      path: ['latitude'],
      message: 'Provide both latitude and longitude.',
    });
  }
}

export const nearbyHospitalsQuerySchema = z
  .object({
    latitude,
    longitude,
    radius: z.coerce.number().int().min(500).max(50000).default(10000),
    type: hospitalType.optional(),
    department: z.string().trim().min(1).max(100).optional(),
  })
  .strict();

export const locationSearchQuerySchema = z
  .object({
    query: z.string().trim().min(2).max(120),
    latitude: latitude.optional(),
    longitude: longitude.optional(),
    type: hospitalType.optional(),
    department: z.string().trim().min(1).max(100).optional(),
  })
  .strict()
  .superRefine(requireCoordinatePairs);

export const locationHospitalIdSchema = z
  .object({ id: z.string().regex(/^(?:[a-f\d]{24}|[A-Za-z0-9._-]{3,256})$/i) })
  .strict();

export const locationDirectionsQuerySchema = z
  .object({
    hospitalId: objectId.optional(),
    placeId: placeId.optional(),
    originLatitude: latitude.optional(),
    originLongitude: longitude.optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if (Boolean(value.hospitalId) === Boolean(value.placeId)) {
      context.addIssue({
        code: 'custom',
        path: ['hospitalId'],
        message: 'Provide exactly one hospitalId or placeId.',
      });
    }
    if ((value.originLatitude === undefined) !== (value.originLongitude === undefined)) {
      context.addIssue({
        code: 'custom',
        path: ['originLatitude'],
        message: 'Provide both origin latitude and longitude.',
      });
    }
  });
