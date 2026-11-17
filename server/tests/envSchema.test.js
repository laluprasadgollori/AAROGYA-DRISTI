import test from 'node:test';
import assert from 'node:assert/strict';
import { envSchema } from '../src/config/envSchema.js';

const validEnvironment = {
  PORT: '4000',
  MONGO_URI: 'mongodb://localhost:27017/aarogya_drishti',
  JWT_ACCESS_SECRET: 'test-access-secret-with-more-than-32-characters',
  JWT_REFRESH_SECRET: 'test-refresh-secret-with-more-than-32-characters',
  PATIENT_DEDUPE_SECRET: 'test-patient-dedupe-secret-with-more-than-32-characters',
  MFA_ENCRYPTION_KEY: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
  REPORT_ENCRYPTION_KEY: 'abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789',
  CLIENT_URL: 'http://localhost:5173',
};

test('environment schema accepts the required settings and blank optional integrations', () => {
  const result = envSchema.safeParse({
    ...validEnvironment,
    STORAGE_ENDPOINT: '',
    AI_API_KEY: '',
  });

  assert.equal(result.success, true);
  if (result.success) {
    assert.equal(result.data.PORT, 4000);
    assert.equal(result.data.STORAGE_ENDPOINT, undefined);
    assert.equal(result.data.DEMO_ACCOUNTS_ENABLED, false);
  }
});

test('environment schema rejects missing required secrets and malformed MongoDB URIs', () => {
  const result = envSchema.safeParse({
    ...validEnvironment,
    MONGO_URI: 'http://not-mongodb',
    JWT_ACCESS_SECRET: 'too-short',
  });

  assert.equal(result.success, false);
});

test('environment schema requires the Daily key and HTTPS domain together', () => {
  const missingDomain = envSchema.safeParse({
    ...validEnvironment,
    DAILY_API_KEY: 'configured-key',
  });
  const insecureDomain = envSchema.safeParse({
    ...validEnvironment,
    DAILY_API_KEY: 'configured-key',
    DAILY_DOMAIN: 'http://aarogya-demo.daily.co',
  });

  assert.equal(missingDomain.success, false);
  assert.equal(insecureDomain.success, false);
});

test('environment schema allows demo accounts only when explicitly enabled in development', () => {
  const development = envSchema.safeParse({
    ...validEnvironment,
    NODE_ENV: 'development',
    DEMO_ACCOUNTS_ENABLED: 'true',
  });
  const production = envSchema.safeParse({
    ...validEnvironment,
    NODE_ENV: 'production',
    DEMO_ACCOUNTS_ENABLED: 'true',
  });

  assert.equal(development.success, true);
  assert.equal(production.success, false);
});
