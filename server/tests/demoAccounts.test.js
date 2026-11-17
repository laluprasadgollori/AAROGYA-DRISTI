import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import request from 'supertest';

process.env.NODE_ENV = 'development';
process.env.DEMO_ACCOUNTS_ENABLED = 'true';
process.env.MONGO_URI = 'mongodb://127.0.0.1:27017/aarogya_demo_accounts_test';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-with-more-than-32-characters';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-with-more-than-32-characters';
process.env.PATIENT_DEDUPE_SECRET = 'test-patient-dedupe-secret-with-more-than-32-characters';
process.env.MFA_ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.REPORT_ENCRYPTION_KEY =
  'abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789';
process.env.CLIENT_URL = 'http://localhost:5173';

const [{ env }, { User }, { AuthSession }, { AuditLog }, { hashPassword }] = await Promise.all([
  import('../src/config/env.js'),
  import('../src/models/User.js'),
  import('../src/models/AuthSession.js'),
  import('../src/models/AuditLog.js'),
  import('../src/utils/passwords.js'),
]);
const { areDemoAccountsEnabled, demoAccounts } = await import('../src/config/demoAccounts.js');
const { seedDemoAccounts } = await import('../src/jobs/seedDemoAccounts.js');
const authRoutes = (await import('../src/routes/authRoutes.js')).default;

const users = new Map();
const sessions = new Map();
const app = express();
app.use(express.json());
app.use('/api/v1/auth', authRoutes);
app.use((error, _req, res, _next) => {
  res.status(error.statusCode || 500).json({
    error: { code: error.code || 'INTERNAL_ERROR', message: error.message },
  });
});

const originalMethods = {
  userFindOne: User.findOne,
  userFindById: User.findById,
  userFindByIdAndUpdate: User.findByIdAndUpdate,
  userUpdateOne: User.updateOne,
  sessionCreate: AuthSession.create,
  sessionFindOne: AuthSession.findOne,
  sessionUpdateOne: AuthSession.updateOne,
  auditCreate: AuditLog.create,
};

User.findOne = (query) => ({ select: async () => users.get(query.email) || null });
User.findById = async (id) =>
  [...users.values()].find((candidate) => String(candidate._id) === String(id)) || null;
User.findByIdAndUpdate = (id) => ({
  select: async () => {
    const user = [...users.values()].find((candidate) => String(candidate._id) === String(id));
    if (user) user.failedLoginAttempts += 1;
    return user;
  },
});
User.updateOne = async () => ({ acknowledged: true });
AuthSession.create = async (data) => {
  const session = { ...data, save: async () => {} };
  sessions.set(String(session._id), session);
  return session;
};
AuthSession.findOne = async (query) => sessions.get(String(query._id)) || null;
AuthSession.updateOne = async () => ({ acknowledged: true });
AuditLog.create = async () => ({});

after(() => {
  User.findOne = originalMethods.userFindOne;
  User.findById = originalMethods.userFindById;
  User.findByIdAndUpdate = originalMethods.userFindByIdAndUpdate;
  User.updateOne = originalMethods.userUpdateOne;
  AuthSession.create = originalMethods.sessionCreate;
  AuthSession.findOne = originalMethods.sessionFindOne;
  AuthSession.updateOne = originalMethods.sessionUpdateOne;
  AuditLog.create = originalMethods.auditCreate;
});

async function addDemoUser(account) {
  const password = {
    'admin@oralcare.demo': 'Admin@123',
    'doctor@oralcare.demo': 'Doctor@123',
    'patient@oralcare.demo': 'Patient@123',
  }[account.email];
  const user = {
    _id: `synthetic-${account.role}`,
    name: `Synthetic ${account.role}`,
    email: account.email,
    role: account.role,
    doctorType: account.role === 'doctor' ? 'medical_officer' : undefined,
    isActive: true,
    isSynthetic: true,
    mfaEnabled: false,
    passwordHash: await hashPassword(password),
    failedLoginAttempts: 0,
    save: async () => {},
  };
  users.set(account.email, user);
  return user;
}

for (const account of demoAccounts) await addDemoUser(account);

users.set('regular-admin@example.test', {
  _id: 'regular-admin',
  name: 'Synthetic Regular Administrator',
  email: 'regular-admin@example.test',
  role: 'super_admin',
  isActive: true,
  isSynthetic: true,
  mfaEnabled: false,
  passwordHash: await hashPassword('RegularAdmin!123'),
  failedLoginAttempts: 0,
  save: async () => {},
});

test('enabled development demo credentials use normal login and create marked sessions', async () => {
  assert.equal(areDemoAccountsEnabled(), true);
  for (const [email, password, expectedRole] of [
    ['admin@oralcare.demo', 'Admin@123', 'super_admin'],
    ['doctor@oralcare.demo', 'Doctor@123', 'doctor'],
    ['patient@oralcare.demo', 'Patient@123', 'patient'],
  ]) {
    const response = await request(app).post('/api/v1/auth/login').send({ email, password });

    assert.equal(response.status, 200);
    assert.equal(response.body.user.role, expectedRole);
    assert.equal(response.body.demoSession, true);
    assert.equal(response.body.user.password, undefined);
    assert.equal(response.body.password, undefined);
    assert.doesNotMatch(JSON.stringify(response.body), /Admin@123|Doctor@123|Patient@123/);

    const sessionId = response.body.accessToken
      ? JSON.parse(Buffer.from(response.body.accessToken.split('.')[1], 'base64url').toString()).sid
      : undefined;
    assert.equal(sessions.get(sessionId)?.isDemoSession, true);

    const profile = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${response.body.accessToken}`);
    assert.equal(profile.status, 200);
    assert.equal(profile.body.user.demoSession, true);
  }
});

test('non-demo privileged accounts still require MFA enrollment', async () => {
  const response = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: 'regular-admin@example.test', password: 'RegularAdmin!123' });

  assert.equal(response.status, 200);
  assert.equal(response.body.mfaRequired, true);
  assert.equal(response.body.mfaSetupRequired, true);
  assert.equal(response.body.accessToken, undefined);
  assert.equal(response.body.demoSession, undefined);
});

test('demo credentials are visible only when the development demo gate is enabled', async () => {
  env.NODE_ENV = 'development';
  env.DEMO_ACCOUNTS_ENABLED = true;
  const enabled = await request(app).get('/api/v1/auth/demo-accounts');
  assert.equal(enabled.status, 200);
  assert.equal(enabled.headers['cache-control'], 'no-store');
  assert.deepEqual(
    enabled.body.accounts.map(({ email, role, password }) => ({ email, role, password })),
    [
      { email: 'admin@oralcare.demo', role: 'super_admin', password: 'Admin@123' },
      { email: 'doctor@oralcare.demo', role: 'doctor', password: 'Doctor@123' },
      { email: 'patient@oralcare.demo', role: 'patient', password: 'Patient@123' },
    ],
  );

  env.DEMO_ACCOUNTS_ENABLED = false;
  const disabled = await request(app).get('/api/v1/auth/demo-accounts');
  assert.equal(disabled.status, 404);
  assert.deepEqual(disabled.body.accounts, undefined);
  env.DEMO_ACCOUNTS_ENABLED = true;
});

test('demo credentials are denied when disabled or outside development', async () => {
  env.DEMO_ACCOUNTS_ENABLED = false;
  assert.equal(areDemoAccountsEnabled(), false);
  await assert.rejects(seedDemoAccounts(), /requires DEMO_ACCOUNTS_ENABLED=true in development/);
  let response = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: 'patient@oralcare.demo', password: 'Patient@123' });
  assert.equal(response.status, 401);
  assert.equal(response.body.error.code, 'INVALID_CREDENTIALS');

  env.DEMO_ACCOUNTS_ENABLED = true;
  env.NODE_ENV = 'production';
  assert.equal(areDemoAccountsEnabled(), false);
  await assert.rejects(seedDemoAccounts(), /requires DEMO_ACCOUNTS_ENABLED=true in development/);
  response = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: 'admin@oralcare.demo', password: 'Admin@123' });
  assert.equal(response.status, 401);
  assert.equal(response.body.error.code, 'INVALID_CREDENTIALS');

  env.NODE_ENV = 'development';
});
