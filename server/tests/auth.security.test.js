import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import cookieParser from 'cookie-parser';
import express from 'express';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import request from 'supertest';

process.env.NODE_ENV = 'test';
process.env.MONGO_URI = 'mongodb://127.0.0.1:27017/aarogya_auth_security_test';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-with-more-than-32-characters';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-with-more-than-32-characters';
process.env.PATIENT_DEDUPE_SECRET = 'test-patient-dedupe-secret-with-more-than-32-characters';
process.env.MFA_ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.REPORT_ENCRYPTION_KEY =
  'abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789';
process.env.CLIENT_URL = 'http://localhost:5173';

const { Appointment, AuthSession, CareAssignment, Consent, Hospital, Patient, User } =
  await import('../src/models/index.js');
const { AuditLog } = await import('../src/models/AuditLog.js');
const authRoutes = (await import('../src/routes/authRoutes.js')).default;
const userRoutes = (await import('../src/routes/userRoutes.js')).default;
const adminRoutes = (await import('../src/routes/adminRoutes.js')).default;
const patientRoutes = (await import('../src/routes/patientRoutes.js')).default;
const doctorRoutes = (await import('../src/routes/doctorRoutes.js')).default;
const videoRoutes = (await import('../src/routes/videoRoutes.js')).default;
const { authenticate } = await import('../src/middleware/authenticate.js');
const { authorize } = await import('../src/middleware/authorize.js');
const { createCareRelationship } = await import('../src/middleware/careRelationship.js');
const { scopeToHospital } = await import('../src/middleware/scopeToHospital.js');
const { errorHandler } = await import('../src/middleware/errorHandler.js');
const { signAccessToken } = await import('../src/utils/jwt.js');
const { hashOpaqueToken, hashPassword, verifyPassword } = await import('../src/utils/passwords.js');
const { resetPassword } = await import('../src/services/authService.js');

const app = express();
app.use(express.json());
app.use(cookieParser());
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/users', userRoutes);
app.use('/api/v1/admin', adminRoutes);
app.use('/api/v1', patientRoutes);
app.use('/api/v1', videoRoutes);
app.use('/api/v1', doctorRoutes);
app.get('/doctor-only', authenticate, authorize('doctor'), (_req, res) => res.sendStatus(204));
app.get(
  '/patients/:patientId',
  authenticate,
  authorize('doctor', 'health_worker'),
  createCareRelationship({ assignmentModel: { exists: async () => null } }),
  (_req, res) => res.sendStatus(204),
);
app.get(
  '/assigned-patients/:patientId',
  authenticate,
  authorize('doctor', 'health_worker'),
  createCareRelationship({ assignmentModel: CareAssignment }),
  (_req, res) => res.sendStatus(204),
);
app.get(
  '/hospitals/:hospitalId',
  authenticate,
  authorize('hospital_admin'),
  scopeToHospital,
  (_req, res) => res.sendStatus(204),
);
app.get('/token-check', authenticate, (_req, res) => res.sendStatus(204));
app.use(errorHandler);

before(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  await mongoose.connection.dropDatabase();
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

async function createUserSession(role, extra = {}) {
  const user = await User.create({
    name: `Synthetic ${role}`,
    email: `${role}-${new mongoose.Types.ObjectId()}@example.test`,
    role,
    doctorType: role === 'doctor' ? 'medical_officer' : undefined,
    isSynthetic: true,
    ...extra,
  });
  const session = await AuthSession.create({
    userRef: user._id,
    refreshTokenHash: hashOpaqueToken('synthetic-refresh-placeholder'),
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    lastActivityAt: new Date(),
  });
  return { user, accessToken: signAccessToken(user, session._id) };
}

test('users who must change a temporary password can read their profile and change it', async () => {
  const currentPassword = 'Temporary!Password123';
  const newPassword = 'Secure!Account456';
  const { user, accessToken } = await createUserSession('patient', {
    passwordHash: await hashPassword(currentPassword),
    mustChangePassword: true,
  });
  const authorization = authorizationHeader(accessToken);

  const profile = await request(app).get('/api/v1/users/me').set('Authorization', authorization);
  assert.equal(profile.status, 200);

  const authProfile = await request(app).get('/api/v1/auth/me').set('Authorization', authorization);
  assert.equal(authProfile.status, 200);

  const changed = await request(app)
    .post('/api/v1/users/me/change-password')
    .set('Authorization', authorization)
    .send({ currentPassword, newPassword });
  assert.equal(changed.status, 200);

  const updatedUser = await User.findById(user._id).select('+passwordHash');
  assert.equal(updatedUser.mustChangePassword, false);
  assert.equal(await verifyPassword(newPassword, updatedUser.passwordHash), true);
});

test('users who must change a temporary password remain blocked from other protected routes', async () => {
  const { accessToken } = await createUserSession('patient', { mustChangePassword: true });
  const response = await request(app)
    .get('/api/v1/patients/me')
    .set('Authorization', authorizationHeader(accessToken));

  assert.equal(response.status, 403);
  assert.equal(response.body.error.code, 'PASSWORD_CHANGE_REQUIRED');
});

test('users who must change a temporary password can still log out', async () => {
  const { accessToken } = await createUserSession('patient', { mustChangePassword: true });
  const response = await request(app)
    .post('/api/v1/auth/logout')
    .set('Authorization', authorizationHeader(accessToken));

  assert.equal(response.status, 200);
});

async function supportsTransactions() {
  const hello = await mongoose.connection.db.admin().command({ hello: 1 });
  return Boolean(hello.setName || hello.msg === 'isdbgrid');
}

function authorizationHeader(token) {
  return ['Bearer', token].join(' ');
}

test('a patient cannot call a doctor-only route', async () => {
  const { accessToken } = await createUserSession('patient');
  const response = await request(app)
    .get('/doctor-only')
    .set('Authorization', `Bearer ${accessToken}`);

  assert.equal(response.status, 403);
  assert.equal(response.body.error.code, 'FORBIDDEN');
});

test('patient profile endpoints allow only the authenticated patient record', async () => {
  const first = await createUserSession('patient');
  const second = await createUserSession('patient');
  const patientFields = {
    age: 46,
    sex: 'female',
    phone: '+919876543210',
    village: 'Synthetic village',
  };
  const [ownPatient, otherPatient] = await Promise.all([
    Patient.create({
      ...patientFields,
      name: first.user.name,
      userRef: first.user._id,
      createdBy: first.user._id,
      isSynthetic: true,
    }),
    Patient.create({
      ...patientFields,
      name: second.user.name,
      village: 'Other synthetic village',
      userRef: second.user._id,
      createdBy: second.user._id,
      isSynthetic: true,
    }),
  ]);
  const response = await request(app)
    .get('/api/v1/patients/me')
    .set('Authorization', `Bearer ${first.accessToken}`);

  assert.equal(response.status, 200);
  assert.equal(response.body.patient._id, String(ownPatient._id));
  assert.notEqual(response.body.patient._id, String(otherPatient._id));
  assert.equal(response.body.patient.duplicateDetectionHash, undefined);
  assert.equal(response.body.patient.aadhaarLast4, undefined);

  const updatedProfile = await request(app)
    .patch('/api/v1/patients/me')
    .set('Authorization', `Bearer ${first.accessToken}`)
    .send({ name: `${first.user.name} Updated` });
  assert.equal(updatedProfile.status, 200);
  assert.equal(updatedProfile.body.patient.duplicateDetectionHash, undefined);

  const otherRecordRequest = await request(app)
    .get(`/api/v1/patients/${otherPatient._id}`)
    .set('Authorization', `Bearer ${first.accessToken}`);
  assert.equal(otherRecordRequest.status, 404);
});

test('a non-patient cannot use patient profile endpoints', async () => {
  const { accessToken } = await createUserSession('doctor');
  const response = await request(app)
    .get('/api/v1/patients/me')
    .set('Authorization', `Bearer ${accessToken}`);
  assert.equal(response.status, 403);
  assert.equal(response.body.error.code, 'FORBIDDEN');
});

test('a doctor cannot read a patient without an active care assignment', async () => {
  const { accessToken } = await createUserSession('doctor');
  const response = await request(app)
    .get(`/patients/${new mongoose.Types.ObjectId()}`)
    .set('Authorization', `Bearer ${accessToken}`);

  assert.equal(response.status, 403);
  assert.equal(response.body.error.code, 'CARE_RELATIONSHIP_REQUIRED');
});

test('a hospital administrator cannot access a different hospital', async () => {
  const ownHospital = await Hospital.create({
    code: `SYN-${new mongoose.Types.ObjectId().toString().slice(-8)}`,
    name: 'Synthetic scoped hospital',
    isSynthetic: true,
  });
  const otherHospital = new mongoose.Types.ObjectId();
  const { accessToken } = await createUserSession('hospital_admin', {
    hospitalRef: ownHospital._id,
  });
  const response = await request(app)
    .get(`/hospitals/${otherHospital}`)
    .set('Authorization', `Bearer ${accessToken}`);

  assert.equal(response.status, 403);
  assert.equal(response.body.error.code, 'HOSPITAL_SCOPE_FORBIDDEN');
});

test('a hospital administrator cannot create a platform administrator', async () => {
  const hospital = await Hospital.create({
    code: `SYN-${new mongoose.Types.ObjectId().toString().slice(-8)}`,
    name: 'Synthetic staff scope hospital',
    isSynthetic: true,
  });
  const { accessToken } = await createUserSession('hospital_admin', { hospitalRef: hospital._id });
  const response = await request(app)
    .post('/api/v1/admin/users')
    .set('Authorization', `Bearer ${accessToken}`)
    .send({
      name: 'Synthetic unauthorized administrator',
      email: `super-${new mongoose.Types.ObjectId()}@example.test`,
      role: 'super_admin',
    });

  assert.equal(response.status, 403);
  assert.equal(response.body.error.code, 'HOSPITAL_ROLE_FORBIDDEN');
});

test('a hospital administrator cannot list patients or assign staff outside their hospital', async () => {
  const [ownHospital, otherHospital] = await Promise.all([
    Hospital.create({
      code: `SYN-${new mongoose.Types.ObjectId().toString().slice(-8)}`,
      name: 'Synthetic own care hospital',
      isSynthetic: true,
    }),
    Hospital.create({
      code: `SYN-${new mongoose.Types.ObjectId().toString().slice(-8)}`,
      name: 'Synthetic other care hospital',
      isSynthetic: true,
    }),
  ]);
  const { accessToken } = await createUserSession('hospital_admin', {
    hospitalRef: ownHospital._id,
  });
  const patient = await Patient.create({
    name: 'Synthetic scoped patient',
    age: 46,
    sex: 'female',
    phone: '+910000000123',
    village: 'Synthetic village',
    hospitalRef: otherHospital._id,
    isSynthetic: true,
  });
  const staff = await User.create({
    name: 'Synthetic scoped worker',
    email: `worker-${new mongoose.Types.ObjectId()}@example.test`,
    role: 'health_worker',
    hospitalRef: otherHospital._id,
    isSynthetic: true,
  });
  const ownPatient = await Patient.create({
    name: 'Synthetic patient with legacy assignment',
    age: 50,
    sex: 'female',
    phone: '+910000000126',
    village: 'Synthetic own village',
    hospitalRef: ownHospital._id,
    isSynthetic: true,
  });
  await CareAssignment.create({
    patientRef: ownPatient._id,
    assigneeRef: staff._id,
    assignedBy: (await User.findOne({ role: 'hospital_admin', hospitalRef: ownHospital._id }))._id,
    isSynthetic: true,
  });

  const listResponse = await request(app)
    .get(`/api/v1/admin/care-management?hospitalRef=${otherHospital._id}`)
    .set('Authorization', authorizationHeader(accessToken));
  const assignmentResponse = await request(app)
    .post('/api/v1/admin/care-assignments')
    .set('Authorization', authorizationHeader(accessToken))
    .send({
      hospitalRef: otherHospital._id,
      patientRef: patient._id,
      assigneeRef: staff._id,
    });
  const linkResponse = await request(app)
    .patch(`/api/v1/admin/patients/${patient._id}/hospital`)
    .set('Authorization', authorizationHeader(accessToken))
    .send({ hospitalRef: ownHospital._id });

  assert.equal(listResponse.status, 403);
  assert.equal(listResponse.body.error.code, 'HOSPITAL_SCOPE_FORBIDDEN');
  const ownListResponse = await request(app)
    .get('/api/v1/admin/care-management')
    .set('Authorization', authorizationHeader(accessToken));
  assert.equal(ownListResponse.status, 200, JSON.stringify(ownListResponse.body));
  assert.equal(ownListResponse.body.assignments.length, 1);
  assert.equal(ownListResponse.body.assignments[0].assigneeRef, null);
  assert.equal(
    JSON.stringify(ownListResponse.body.assignments).includes('Synthetic scoped worker'),
    false,
  );
  assert.equal(assignmentResponse.status, 403);
  assert.equal(assignmentResponse.body.error.code, 'HOSPITAL_SCOPE_FORBIDDEN');
  assert.equal(linkResponse.status, 403);
  assert.equal(
    String((await Patient.findById(patient._id)).hospitalRef),
    String(otherHospital._id),
  );
});

test('a super administrator can link a patient and assign hospital-scoped staff', async (context) => {
  if (!(await supportsTransactions())) {
    context.skip('Care-management transaction integration requires a replica set.');
    return;
  }

  const hospital = await Hospital.create({
    code: `SYN-${new mongoose.Types.ObjectId().toString().slice(-8)}`,
    name: 'Synthetic care management hospital',
    isSynthetic: true,
  });
  const { user: superAdmin, accessToken } = await createUserSession('super_admin');
  const auth = authorizationHeader(accessToken);
  const patient = await Patient.create({
    name: 'Synthetic assignable patient',
    age: 52,
    sex: 'male',
    phone: '+910000000124',
    village: 'Synthetic village',
    isSynthetic: true,
  });
  const { user: staff, accessToken: staffAccessToken } = await createUserSession('health_worker', {
    hospitalRef: hospital._id,
  });

  const linkResponse = await request(app)
    .patch(`/api/v1/admin/patients/${patient._id}/hospital`)
    .set('Authorization', authorizationHeader(accessToken))
    .send({ hospitalRef: String(hospital._id) });
  assert.equal(linkResponse.status, 200, JSON.stringify(linkResponse.body));
  assert.equal(String(linkResponse.body.patient.hospitalRef), String(hospital._id));

  const assignmentResponse = await request(app)
    .post('/api/v1/admin/care-assignments')
    .set('Authorization', authorizationHeader(accessToken))
    .send({
      hospitalRef: String(hospital._id),
      patientRef: String(patient._id),
      assigneeRef: String(staff._id),
    });
  assert.equal(assignmentResponse.status, 201);
  assert.equal(String(assignmentResponse.body.assignment.patientRef), String(patient._id));

  const otherHospital = await Hospital.create({
    code: `SYN-${new mongoose.Types.ObjectId().toString().slice(-8)}`,
    name: 'Synthetic different care hospital',
    isSynthetic: true,
  });
  const moveWhileAssigned = await request(app)
    .patch(`/api/v1/admin/patients/${patient._id}/hospital`)
    .set('Authorization', auth)
    .send({ hospitalRef: String(otherHospital._id) });
  assert.equal(moveWhileAssigned.status, 409);
  assert.equal(moveWhileAssigned.body.error.code, 'ACTIVE_ASSIGNMENTS_EXIST');
  assert.equal(String((await Patient.findById(patient._id)).hospitalRef), String(hospital._id));

  const { user: crossHospitalStaff } = await createUserSession('health_worker', {
    hospitalRef: otherHospital._id,
  });
  const crossHospitalAssignment = await request(app)
    .post('/api/v1/admin/care-assignments')
    .set('Authorization', auth)
    .send({
      hospitalRef: String(hospital._id),
      patientRef: String(patient._id),
      assigneeRef: String(crossHospitalStaff._id),
    });
  assert.equal(crossHospitalAssignment.status, 404);
  assert.equal(crossHospitalAssignment.body.error.code, 'NOT_FOUND');

  const managementResponse = await request(app)
    .get(`/api/v1/admin/care-management?hospitalRef=${hospital._id}`)
    .set('Authorization', `Bearer ${accessToken}`);
  assert.equal(managementResponse.status, 200);
  assert.equal(managementResponse.body.patients.length, 1);
  assert.equal(managementResponse.body.staff.length, 1);
  assert.equal(managementResponse.body.assignments.length, 1);
  assert.equal(
    await AuditLog.countDocuments({
      actorRef: superAdmin._id,
      resourceType: { $in: ['Patient', 'CareAssignment'] },
      action: { $in: ['update', 'create'] },
    }),
    2,
  );

  const authorizedBeforeCancel = await request(app)
    .get(`/assigned-patients/${patient._id}`)
    .set('Authorization', authorizationHeader(staffAccessToken));
  assert.equal(authorizedBeforeCancel.status, 204);

  const cancelResponse = await request(app)
    .patch(`/api/v1/admin/care-assignments/${assignmentResponse.body.assignment._id}/cancel`)
    .set('Authorization', auth);
  assert.equal(cancelResponse.status, 200);
  assert.equal(cancelResponse.body.assignment.status, 'cancelled');

  const moveAfterCancel = await request(app)
    .patch(`/api/v1/admin/patients/${patient._id}/hospital`)
    .set('Authorization', auth)
    .send({ hospitalRef: String(otherHospital._id) });
  assert.equal(moveAfterCancel.status, 200);
  assert.equal(String(moveAfterCancel.body.patient.hospitalRef), String(otherHospital._id));

  const authorizedAfterCancel = await request(app)
    .get(`/assigned-patients/${patient._id}`)
    .set('Authorization', authorizationHeader(staffAccessToken));
  assert.equal(authorizedAfterCancel.status, 403);
  assert.equal(authorizedAfterCancel.body.error.code, 'CARE_RELATIONSHIP_REQUIRED');
});

test('care management fails closed with a clear error when transactions are unavailable', async (context) => {
  if (await supportsTransactions()) {
    context.skip('Standalone MongoDB behavior does not apply to a replica set.');
    return;
  }

  const hospital = await Hospital.create({
    code: `SYN-${new mongoose.Types.ObjectId().toString().slice(-8)}`,
    name: 'Synthetic standalone limitation hospital',
    isSynthetic: true,
  });
  const { accessToken } = await createUserSession('super_admin');
  const patient = await Patient.create({
    name: 'Synthetic standalone limitation patient',
    age: 48,
    sex: 'female',
    phone: '+910000000125',
    village: 'Synthetic village',
    isSynthetic: true,
  });
  const response = await request(app)
    .patch(`/api/v1/admin/patients/${patient._id}/hospital`)
    .set('Authorization', authorizationHeader(accessToken))
    .send({ hospitalRef: String(hospital._id) });

  assert.equal(response.status, 503);
  assert.equal(response.body.error.code, 'CARE_MANAGEMENT_UNAVAILABLE');
  assert.match(response.body.error.message, /replica set/i);
  assert.equal((await Patient.findById(patient._id)).hospitalRef, undefined);
});

test('super administrators can find unlinked legacy assignments without staff identifiers', async () => {
  const { user: superAdmin, accessToken } = await createUserSession('super_admin');
  const { user: staff } = await createUserSession('health_worker');
  const patient = await Patient.create({
    name: 'Synthetic unlinked legacy patient',
    age: 48,
    sex: 'female',
    phone: '+910000000127',
    village: 'Synthetic village',
    isSynthetic: true,
  });
  const assignment = await CareAssignment.create({
    patientRef: patient._id,
    assigneeRef: staff._id,
    assignedBy: superAdmin._id,
    isSynthetic: true,
  });

  const response = await request(app)
    .get('/api/v1/admin/care-management')
    .set('Authorization', authorizationHeader(accessToken));

  assert.equal(response.status, 200, JSON.stringify(response.body));
  assert.equal(response.body.unlinkedAssignments.length, 1);
  assert.equal(String(response.body.unlinkedAssignments[0]._id), String(assignment._id));
  assert.equal(String(response.body.unlinkedAssignments[0].patientRef._id), String(patient._id));
  assert.equal('assigneeRef' in response.body.unlinkedAssignments[0], false);
});

test('expired and tampered access tokens are rejected', async () => {
  const expiredToken = jwt.sign(
    {
      sub: new mongoose.Types.ObjectId().toString(),
      sid: new mongoose.Types.ObjectId().toString(),
      typ: 'access',
    },
    process.env.JWT_ACCESS_SECRET,
    { expiresIn: -1, issuer: 'aarogya-drishti-api', audience: 'aarogya-drishti-client' },
  );
  const expiredResponse = await request(app)
    .get('/token-check')
    .set('Authorization', `Bearer ${expiredToken}`);
  assert.equal(expiredResponse.status, 401);
  assert.equal(expiredResponse.body.error.code, 'ACCESS_TOKEN_EXPIRED');

  const { accessToken } = await createUserSession('patient');
  const tamperedToken = `${accessToken.slice(0, -2)}xx`;
  const tamperedResponse = await request(app)
    .get('/token-check')
    .set('Authorization', `Bearer ${tamperedToken}`);
  assert.equal(tamperedResponse.status, 401);
  assert.equal(tamperedResponse.body.error.code, 'INVALID_ACCESS_TOKEN');
});

test('a password reset token works only once', async () => {
  const user = await User.create({
    name: 'Synthetic Reset User',
    email: `reset-${new mongoose.Types.ObjectId()}@example.test`,
    role: 'patient',
    passwordHash: await hashPassword('BeforeReset!123'),
    isSynthetic: true,
  });
  const token = 'synthetic-one-time-reset-token';
  user.passwordResetTokenHash = hashOpaqueToken(token);
  user.passwordResetExpiresAt = new Date(Date.now() + 5 * 60 * 1000);
  await user.save();

  const req = {
    id: 'auth-security-test',
    ip: '127.0.0.1',
    get: () => 'security-test',
  };
  await resetPassword(token, 'AfterReset!456', req);
  await assert.rejects(
    resetPassword(token, 'AnotherReset!789', req),
    (error) => error.code === 'INVALID_RESET_TOKEN',
  );

  const updatedUser = await User.findById(user._id).select('+passwordHash');
  assert.equal(await verifyPassword('AfterReset!456', updatedUser.passwordHash), true);

  const concurrentUser = await User.create({
    name: 'Synthetic Concurrent Reset User',
    email: `reset-race-${new mongoose.Types.ObjectId()}@example.test`,
    role: 'patient',
    passwordHash: await hashPassword('BeforeReset!123'),
    isSynthetic: true,
  });
  concurrentUser.passwordResetTokenHash = hashOpaqueToken(token);
  concurrentUser.passwordResetExpiresAt = new Date(Date.now() + 5 * 60 * 1000);
  await concurrentUser.save();
  const results = await Promise.allSettled([
    resetPassword(token, 'RaceWinner!123', req),
    resetPassword(token, 'RaceLoser!456', req),
  ]);
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
});

test('login refresh cookie restores a session without exposing refresh tokens or session documents', async () => {
  const user = await User.create({
    name: 'Synthetic Login User',
    email: `login-${new mongoose.Types.ObjectId()}@example.test`,
    role: 'patient',
    passwordHash: await hashPassword('SyntheticLogin!123'),
    isSynthetic: true,
  });

  const response = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: user.email, password: 'SyntheticLogin!123' });

  assert.equal(response.status, 200);
  assert.ok(response.body.accessToken);
  assert.equal(response.body.refreshToken, undefined);
  assert.equal(response.body.session, undefined);
  assert.doesNotMatch(JSON.stringify(response.body), /refreshTokenHash|passwordHash/);
  assert.equal(await AuditLog.countDocuments({ action: 'login', actorRef: user._id }), 1);

  const [refreshCookie] = response.headers['set-cookie'];
  assert.match(refreshCookie, /HttpOnly/i);
  assert.match(refreshCookie, /SameSite=Strict/i);
  assert.doesNotMatch(refreshCookie, /;\s*Secure(?:;|$)/i);

  const restored = await request(app)
    .post('/api/v1/auth/refresh')
    .set('Cookie', refreshCookie.split(';', 1)[0]);
  assert.equal(restored.status, 200);
  assert.equal(restored.body.user.id, String(user._id));
  assert.ok(restored.body.accessToken);
});

test('a doctor cannot open a patient case without an active care assignment', async () => {
  const { accessToken } = await createUserSession('doctor');
  const patient = await Patient.create({
    name: 'Unassigned synthetic patient',
    age: 42,
    sex: 'female',
    phone: '+910000009001',
    village: 'Synthetic village',
    isSynthetic: true,
  });

  const response = await request(app)
    .get(`/api/v1/doctor/cases/${patient._id}`)
    .set('Authorization', authorizationHeader(accessToken));

  assert.equal(response.status, 404);
  assert.equal(response.body.error.code, 'NOT_FOUND');
});

test('only consultation participants may read or join a video room and expired join windows fail', async () => {
  const doctor = await createUserSession('doctor');
  const patientUser = await createUserSession('patient');
  const otherPatientUser = await createUserSession('patient');
  const patient = await Patient.create({
    name: 'Video synthetic patient',
    age: 44,
    sex: 'female',
    phone: '+910000009002',
    village: 'Synthetic village',
    userRef: patientUser.user._id,
    isSynthetic: true,
  });
  const appointment = await Appointment.create({
    patientRef: patient._id,
    doctorRef: doctor.user._id,
    hospitalRef: new mongoose.Types.ObjectId(),
    createdBy: patientUser.user._id,
    startsAt: new Date(Date.now() - 90 * 60 * 1000),
    endsAt: new Date(Date.now() - 60 * 60 * 1000),
    type: 'consultation',
    mode: 'video',
    status: 'scheduled',
    isSynthetic: true,
  });
  await Consent.create(
    ['data_processing', 'teleconsultation'].map((consentType) => ({
      patientRef: patient._id,
      consentType,
      status: 'granted',
      method: 'written',
      grantedAt: new Date(),
      recordedBy: patientUser.user._id,
      isSynthetic: true,
    })),
  );

  const unauthorized = await request(app)
    .get(`/api/v1/appointments/${appointment._id}/video-session`)
    .set('Authorization', authorizationHeader(otherPatientUser.accessToken));
  const expired = await request(app)
    .post(`/api/v1/appointments/${appointment._id}/video-session`)
    .set('Authorization', authorizationHeader(patientUser.accessToken))
    .send({ consentAccepted: true });

  assert.equal(unauthorized.status, 404);
  assert.equal(unauthorized.body.error.code, 'NOT_FOUND');
  assert.equal(expired.status, 409);
  assert.equal(expired.body.error.code, 'VIDEO_VISIT_NOT_JOINABLE');
});
