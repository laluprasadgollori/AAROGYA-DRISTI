import { z } from 'zod';

const optionalValue = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().optional(),
);

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    DEMO_ACCOUNTS_ENABLED: z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    MONGO_URI: z
      .string()
      .min(1, 'MONGO_URI is required')
      .regex(/^mongodb(\+srv)?:\/\//, 'MONGO_URI must be a MongoDB connection URI'),
    JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
    JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET must be at least 32 characters'),
    PATIENT_DEDUPE_SECRET: z
      .string()
      .min(32, 'PATIENT_DEDUPE_SECRET must be at least 32 characters'),
    MFA_ENCRYPTION_KEY: z
      .string()
      .regex(/^[a-f\d]{64}$/i, 'MFA_ENCRYPTION_KEY must be 64 hexadecimal characters'),
    REPORT_ENCRYPTION_KEY: z
      .string()
      .regex(/^[a-f\d]{64}$/i, 'REPORT_ENCRYPTION_KEY must be 64 hexadecimal characters'),
    DATA_ENCRYPTION_KEY: optionalValue.pipe(
      z
        .string()
        .regex(/^[a-f\d]{64}$/i, 'DATA_ENCRYPTION_KEY must be 64 hexadecimal characters')
        .optional(),
    ),
    REPORT_STORAGE_DIR: z.string().default('./var/encrypted-reports'),
    ACCESS_TOKEN_TTL: z.string().default('15m'),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(30).default(7),
    SESSION_IDLE_TIMEOUT_MINUTES: z.coerce.number().int().min(5).max(1440).default(30),
    CLIENT_URL: z.string().url('CLIENT_URL must be a valid URL'),
    STORAGE_ENDPOINT: optionalValue,
    STORAGE_BUCKET: optionalValue,
    STORAGE_REGION: optionalValue,
    STORAGE_ACCESS_KEY_ID: optionalValue,
    STORAGE_SECRET_ACCESS_KEY: optionalValue,
    AI_API_KEY: optionalValue,
    AI_API_URL: optionalValue,
    AI_IMAGE_SERVICE_URL: optionalValue,
    AI_STT_URL: optionalValue,
    AI_TTS_URL: optionalValue,
    AI_PROVIDER: z.enum(['openai_compatible', 'disabled']).default('openai_compatible'),
    AI_MODEL: z.string().default('gpt-4o-mini'),
    AI_TTS_MODEL: z.string().default('tts-1'),
    AI_TTS_VOICE: z.string().default('alloy'),
    MAPS_KEY: optionalValue,
    DAILY_API_KEY: optionalValue,
    DAILY_DOMAIN: z.preprocess(
      (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
      z
        .string()
        .url()
        .refine((value) => new URL(value).protocol === 'https:')
        .optional(),
    ),
    SMTP_HOST: optionalValue,
    SMTP_PORT: z.preprocess(
      (value) => (value === '' || value === undefined ? undefined : value),
      z.coerce.number().int().min(1).max(65535).optional(),
    ),
    SMTP_USER: optionalValue,
    SMTP_PASS: optionalValue,
    SMTP_FROM: optionalValue,
    MFA_ISSUER: z.string().default('Aarogya Drishti'),
  })
  .superRefine((values, context) => {
    if (values.DEMO_ACCOUNTS_ENABLED && values.NODE_ENV !== 'development') {
      context.addIssue({
        code: 'custom',
        path: ['DEMO_ACCOUNTS_ENABLED'],
        message: 'Demo accounts can be enabled only in development.',
      });
    }
    if (Boolean(values.DAILY_API_KEY) !== Boolean(values.DAILY_DOMAIN)) {
      context.addIssue({
        code: 'custom',
        path: ['DAILY_API_KEY'],
        message: 'DAILY_API_KEY and DAILY_DOMAIN must be configured together.',
      });
    }
  });
