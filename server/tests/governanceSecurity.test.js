import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';

process.env.NODE_ENV = 'test';
process.env.PORT = '4000';
process.env.MONGO_URI = 'mongodb://127.0.0.1:27017/aarogya_governance_test';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-with-more-than-32-characters';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-with-more-than-32-characters';
process.env.PATIENT_DEDUPE_SECRET = 'test-patient-dedupe-secret-with-more-than-32-characters';
process.env.MFA_ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.REPORT_ENCRYPTION_KEY =
  'abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789';
process.env.DATA_ENCRYPTION_KEY =
  '1123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.CLIENT_URL = 'http://localhost:5173';

const [
  { default: app },
  models,
  { signAccessToken },
  { hashOpaqueToken },
  mediaAccess,
  encryptedData,
] = await Promise.all([
  import('../src/app.js'),
  import('../src/models/index.js'),
  import('../src/utils/jwt.js'),
  import('../src/utils/passwords.js'),
  import('../src/services/mediaAccessService.js'),
  import('../src/services/encryptedDataService.js'),
]);

before(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  await mongoose.connection.dropDatabase();
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

async function createSession(role, extra = {}) {
  const user = await models.User.create({
    name: `Synthetic ${role}`,
    email: `${role}-${new mongoose.Types.ObjectId()}@example.test`,
    role,
    isSynthetic: true,
    ...extra,
  });
  const session = await models.AuthSession.create({
    userRef: user._id,
    refreshTokenHash: hashOpaqueToken('synthetic-refresh-placeholder'),
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    lastActivityAt: new Date(),
  });
  return { user, token: signAccessToken(user, session._id) };
}

function auth(token) {
  return { Authorization: `Bearer ${token}` };
}

async function createPatient({ userRef, hospitalRef } = {}) {
  const patientNumber = parseInt(String(new mongoose.Types.ObjectId()).slice(-6), 16) % 1_000_000;
  return models.Patient.create({
    patientCode: `AD-2026-${String(patientNumber).padStart(6, '0')}`,
    name: 'Synthetic Governance Patient',
    age: 46,
    sex: 'unknown',
    phone: '+910000000321',
    village: 'G. Madugula',
    hospitalRef,
    userRef,
    isSynthetic: true,
  });
}

test('patient consent is versioned, withdrawable, and immutable', async () => {
  const { user, token } = await createSession('patient');
  await createPatient({ userRef: user._id });
  const grant = await request(app).post('/api/v1/consents').set(auth(token)).send({
    consentType: 'imaging',
    language: 'en',
    textVersion: '1',
    method: 'digital',
  });
  assert.equal(grant.status, 201);
  assert.equal(grant.body.consent.status, 'granted');

  const withdrawal = await request(app)
    .patch(`/api/v1/consents/${grant.body.consent._id}/withdraw`)
    .set(auth(token));
  assert.equal(withdrawal.status, 200);
  assert.equal(withdrawal.body.consent.status, 'revoked');
  assert.notEqual(withdrawal.body.consent._id, grant.body.consent._id);

  const history = await request(app).get('/api/v1/consents').set(auth(token));
  assert.equal(history.status, 200);
  assert.equal(history.body.consents.length, 2);
  assert.equal(history.body.consents[0].status, 'revoked');
  await assert.rejects(
    models.Consent.updateOne({ _id: grant.body.consent._id }, { $set: { status: 'revoked' } }),
    /append-only/i,
  );
});

test('break-glass provides audited read-only access for thirty minutes', async () => {
  const hospitalRef = new mongoose.Types.ObjectId();
  const clinician = await createSession('doctor', {
    hospitalRef,
    doctorType: 'medical_officer',
  });
  const admin = await createSession('super_admin');
  const patient = await createPatient({ hospitalRef });
  await models.Consent.create({
    patientRef: patient._id,
    consentType: 'data_processing',
    status: 'granted',
    method: 'written',
    grantedAt: new Date(),
    recordedBy: clinician.user._id,
    isSynthetic: true,
  });
  const response = await request(app)
    .post('/api/v1/access/break-glass')
    .set(auth(clinician.token))
    .send({
      patientId: String(patient._id),
      reason: 'Emergency review required for immediate care.',
    });
  assert.equal(response.status, 201);
  assert.equal(response.body.access.mode, 'read_only');
  const expiresAt = new Date(response.body.access.expiresAt).getTime();
  assert.ok(expiresAt - Date.now() <= 30 * 60 * 1000);
  assert.ok(expiresAt - Date.now() > 29 * 60 * 1000);

  const caseRead = await request(app)
    .get(`/api/v1/doctor/cases/${patient._id}`)
    .set(auth(clinician.token));
  assert.equal(caseRead.status, 200);
  const access = await models.BreakGlassAccess.findOne({ patientRef: patient._id }).select(
    '+reasonCiphertext',
  );
  assert.equal(
    encryptedData.decryptData(access.reasonCiphertext),
    'Emergency review required for immediate care.',
  );
  assert.equal(
    await models.AuditLog.countDocuments({
      action: 'break_glass',
      resourceId: String(access._id),
      severity: 'high',
    }),
    1,
  );
  assert.equal(await models.Notification.countDocuments({ userRef: admin.user._id }), 1);
});

test('patient tokens cannot call administration routes and denied access is audited', async () => {
  const { user, token } = await createSession('patient');
  await createPatient({ userRef: user._id });
  const denied = await request(app).get('/api/v1/admin/privacy/requests').set(auth(token));
  assert.equal(denied.status, 403);
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.ok(
    await models.AuditLog.exists({
      actorRef: user._id,
      action: 'access_denied',
      result: 'denied',
    }),
  );
});

test('changing a patient ID cannot expose an unassigned case', async () => {
  const hospitalRef = new mongoose.Types.ObjectId();
  const clinician = await createSession('doctor', { hospitalRef, doctorType: 'medical_officer' });
  const patient = await createPatient({ hospitalRef });
  await models.Consent.create({
    patientRef: patient._id,
    consentType: 'data_processing',
    status: 'granted',
    method: 'written',
    grantedAt: new Date(),
    recordedBy: clinician.user._id,
    isSynthetic: true,
  });

  const response = await request(app)
    .get(`/api/v1/doctor/cases/${patient._id}`)
    .set(auth(clinician.token));
  assert.equal(response.status, 404);
  assert.doesNotMatch(JSON.stringify(response.body), /Synthetic Governance Patient/);
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.ok(
    await models.AuditLog.exists({
      actorRef: clinician.user._id,
      action: 'access_denied',
      result: 'denied',
    }),
  );
});

test('NoSQL operator payloads and script content disguised as an image fail safely', async () => {
  const hospitalRef = new mongoose.Types.ObjectId();
  const worker = await createSession('health_worker', { hospitalRef });
  const patient = await createPatient({ hospitalRef });
  const assignment = await models.CareAssignment.create({
    patientRef: patient._id,
    assigneeRef: worker.user._id,
    assignedBy: worker.user._id,
    status: 'active',
    isSynthetic: true,
  });
  const consent = await models.Consent.create({
    patientRef: patient._id,
    consentType: 'data_processing',
    status: 'granted',
    method: 'written',
    grantedAt: new Date(),
    recordedBy: worker.user._id,
    isSynthetic: true,
  });
  const screening = await models.Screening.create({
    patientRef: patient._id,
    screenedBy: worker.user._id,
    consentRef: consent._id,
    status: 'in_progress',
    isSynthetic: true,
  });
  assert.ok(assignment);
  const injection = await request(app)
    .post('/api/v1/screening-patients/duplicates')
    .set(auth(worker.token))
    .send({ name: { $ne: '' }, phone: '+910000000321', village: 'G. Madugula' });
  assert.ok(injection.status >= 400 && injection.status < 500);

  const scriptUpload = await request(app)
    .post(`/api/v1/screenings/${screening._id}/media`)
    .set(auth(worker.token))
    .set('Content-Type', 'image/png')
    .set('X-Body-Site', 'left_cheek')
    .send(Buffer.from('<script>alert(1)</script>'));
  assert.ok(scriptUpload.status >= 400 && scriptUpload.status < 500);
  assert.doesNotMatch(JSON.stringify(scriptUpload.body), /stack|node_modules/i);
});

test('expired signed media URLs are rejected and generated URLs never exceed five minutes', () => {
  const id = new mongoose.Types.ObjectId();
  const signed = mediaAccess.createMediaAccessUrl(id);
  const url = new URL(signed.url, 'https://example.test');
  const expiry = Number(url.searchParams.get('expires'));
  assert.ok(expiry - Math.floor(Date.now() / 1000) <= 5 * 60);
  assert.throws(
    () =>
      mediaAccess.verifyMediaAccess(
        id,
        expiry,
        url.searchParams.get('signature'),
        (expiry + 1) * 1000,
      ),
    /expired/i,
  );
});

test('changing a user role revokes their active sessions', async () => {
  const admin = await createSession('super_admin');
  const target = await createSession('navigator');
  const changed = await request(app)
    .patch(`/api/v1/admin/users/${target.user._id}`)
    .set(auth(admin.token))
    .send({ action: 'set_role', role: 'district_officer' });
  assert.equal(changed.status, 200);
  const requestAfterChange = await request(app).get('/api/v1/users/me').set(auth(target.token));
  assert.equal(requestAfterChange.status, 401);
});

test('guided demo settings and simulators are restricted to super admins and audited', async () => {
  const patient = await createSession('patient');
  const superAdmin = await createSession('super_admin');
  const forbidden = await request(app).get('/api/v1/admin/demo-mode').set(auth(patient.token));
  assert.equal(forbidden.status, 403);

  const enabled = await request(app)
    .patch('/api/v1/admin/demo-mode')
    .set(auth(superAdmin.token))
    .send({ enabled: true });
  assert.equal(enabled.status, 200);
  assert.equal(enabled.body.demo.enabled, true);
  assert.equal(enabled.body.demo.steps.length, 10);

  const step = await request(app)
    .patch('/api/v1/admin/demo-mode/checklist/register_telugu')
    .set(auth(superAdmin.token))
    .send({ completed: true });
  assert.equal(step.status, 200);
  assert.ok(step.body.demo.steps.find(({ key }) => key === 'register_telugu').completedAt);

  const simulation = await request(app)
    .post('/api/v1/admin/demo-mode/simulations')
    .set(auth(superAdmin.token))
    .send({ scenario: 'network_failure' });
  assert.equal(simulation.status, 201);
  assert.equal(simulation.body.simulation.changedPatientRecords, false);
  assert.ok(
    await models.AuditLog.exists({
      actorRef: superAdmin.user._id,
      action: 'create',
      resourceType: 'GuidedDemoSimulation',
      resourceId: 'network_failure',
    }),
  );
});

test('AI model transparency returns only versioned aggregate review counts to care roles', async () => {
  const patient = await createSession('patient');
  const doctor = await createSession('doctor', { doctorType: 'medical_officer' });
  const patientRecord = await createPatient();
  const screening = await models.Screening.create({
    patientRef: patientRecord._id,
    screenedBy: doctor.user._id,
    status: 'in_progress',
    isSynthetic: true,
  });
  const aiOutput = await models.AiOutput.create({
    screeningRef: screening._id,
    patientRef: patientRecord._id,
    mediaAssetRef: new mongoose.Types.ObjectId(),
    modelName: 'Illustrative model',
    modelVersion: 'demo-1',
    state: 'insufficient_image',
    limitations: 'Illustrative only; not validated.',
    isSynthetic: true,
  });
  await models.ClinicalReview.create({
    screeningRef: screening._id,
    patientRef: patientRecord._id,
    aiOutputRef: aiOutput._id,
    version: 1,
    decision: 'defer',
    conclusion: 'Synthetic review deferred for clinician follow-up.',
    signedBy: doctor.user._id,
    signedAt: new Date(),
    isSynthetic: true,
  });

  const denied = await request(app).get('/api/v1/ai/model-transparency').set(auth(patient.token));
  assert.equal(denied.status, 403);
  const response = await request(app).get('/api/v1/ai/model-transparency').set(auth(doctor.token));
  assert.equal(response.status, 200);
  assert.equal(response.body.model.notForClinicalUse, true);
  assert.match(response.body.model.validationStatus, /not clinically validated/i);
  assert.deepEqual(response.body.analytics[0], {
    modelName: 'Illustrative model',
    modelVersion: 'demo-1',
    agree: 0,
    disagree: 0,
    defer: 1,
    total: 1,
  });
  assert.doesNotMatch(
    JSON.stringify(response.body),
    /patientRef|patientCode|Synthetic Governance Patient/i,
  );
});
