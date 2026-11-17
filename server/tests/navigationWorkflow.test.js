import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';

process.env.NODE_ENV = 'test';
process.env.PORT = '4000';
process.env.MONGO_URI = 'mongodb://127.0.0.1:27017/aarogya_navigation_workflow_test';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-with-more-than-32-characters';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-with-more-than-32-characters';
process.env.PATIENT_DEDUPE_SECRET = 'test-patient-dedupe-secret-with-more-than-32-characters';
process.env.MFA_ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.REPORT_ENCRYPTION_KEY =
  'abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789';
process.env.CLIENT_URL = 'http://localhost:5173';

const [{ default: app }, models, { signAccessToken }, { hashOpaqueToken }] = await Promise.all([
  import('../src/app.js'),
  import('../src/models/index.js'),
  import('../src/utils/jwt.js'),
  import('../src/utils/passwords.js'),
]);
const { escalateOverdueNavigationTasks } = await import('../src/jobs/escalateOverdueTasks.js');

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

test('district dashboard returns aggregate-only fields and blocks patient-record routes', async () => {
  const { token } = await createSession('district_officer');
  const [dashboard, patientProfile] = await Promise.all([
    request(app).get('/api/v1/district/dashboard').set(auth(token)),
    request(app).get('/api/v1/patients/me').set(auth(token)),
  ]);
  assert.equal(dashboard.status, 200);
  assert.equal(patientProfile.status, 403);
  assert.doesNotMatch(JSON.stringify(dashboard.body), /patientCode|patientRef|patientName|"name"/i);
  assert.deepEqual(
    Object.keys(dashboard.body).sort(),
    [
      'averages',
      'funnel',
      'hotspots',
      'indicators',
      'lossToFollowUp',
      'suppressionThreshold',
      'totals',
    ].sort(),
  );
});

test('district dashboard hides geography cells with fewer than five synthetic cases', async () => {
  const { token } = await createSession('district_officer');
  for (let index = 0; index < 3; index += 1) {
    await models.Patient.create({
      patientCode: `AD-2026-${String(index + 1).padStart(6, '0')}`,
      name: `Synthetic Patient ${index}`,
      age: 46,
      sex: 'unknown',
      phone: `+91000000000${index}`,
      village: 'Small village',
      mandal: 'Test mandal',
      phc: 'Test PHC',
      isSynthetic: true,
    });
  }
  const response = await request(app).get('/api/v1/district/dashboard').set(auth(token));
  assert.equal(response.status, 200);
  assert.equal(response.body.totals, null);
  assert.deepEqual(response.body.hotspots, []);
  assert.deepEqual(response.body.indicators, []);
});

test('district dashboard suppresses indicator cells smaller than five', async () => {
  const { user, token } = await createSession('district_officer');
  const patients = [];
  for (let index = 0; index < 5; index += 1) {
    patients.push(
      await models.Patient.create({
        patientCode: `AD-2026-${String(index + 300).padStart(6, '0')}`,
        name: `Synthetic Indicator Patient ${index}`,
        age: 46,
        sex: 'unknown',
        phone: `+9100000030${index}`,
        village: 'Indicator village',
        mandal: 'Indicator mandal',
        phc: 'Indicator PHC',
        isSynthetic: true,
      }),
    );
  }
  await models.Referral.create({
    patientRef: patients[0]._id,
    referredBy: user._id,
    reason: 'Synthetic referral for privacy-threshold test',
    isSynthetic: true,
  });
  const [dashboard, exported] = await Promise.all([
    request(app).get('/api/v1/district/dashboard').set(auth(token)),
    request(app).get('/api/v1/district/export.csv').set(auth(token)),
  ]);
  assert.equal(dashboard.status, 200);
  assert.equal(exported.status, 200);
  assert.equal(dashboard.body.indicators[0].cases, 5);
  assert.equal(dashboard.body.indicators[0].referred, null);
  assert.equal(dashboard.body.totals.referred, null);
  assert.equal(dashboard.body.funnel.find(({ stage }) => stage === 'referral').cases, null);
  assert.match(exported.text, /Indicator village/);
  assert.doesNotMatch(exported.text, /,1,/);
  assert.equal(
    await models.AuditLog.countDocuments({
      actorRef: user._id,
      resourceType: 'DistrictAggregate',
      action: 'export',
    }),
    1,
  );
});

test('overdue navigation tasks are escalated once only', async () => {
  await createSession('district_officer');
  const { user: navigator } = await createSession('navigator');
  const patient = await models.Patient.create({
    patientCode: 'AD-2026-000100',
    name: 'Synthetic Escalation Case',
    age: 46,
    sex: 'unknown',
    phone: '+91000000100',
    village: 'G. Madugula',
    isSynthetic: true,
  });
  const task = await models.NavigationTask.create({
    patientRef: patient._id,
    assignedTo: navigator._id,
    createdBy: navigator._id,
    type: 'appointment_follow_up',
    dueAt: new Date(Date.now() - 60_000),
    isSynthetic: true,
  });

  assert.deepEqual(await escalateOverdueNavigationTasks(), { escalated: 1 });
  assert.deepEqual(await escalateOverdueNavigationTasks(), { escalated: 0 });
  const updated = await models.NavigationTask.findById(task._id).lean();
  assert.equal(updated.escalations.length, 1);
  const escalationTarget = await models.User.findById(updated.escalationNotifiedTo).lean();
  assert.equal(escalationTarget.role, 'district_officer');
  assert.equal(
    await models.Notification.countDocuments({ userRef: updated.escalationNotifiedTo }),
    1,
  );
});

test('urgent referral SLA escalates once and records the deadline', async () => {
  await createSession('district_officer');
  const { user: doctor } = await createSession('doctor', { doctorType: 'medical_officer' });
  const escalationTarget = await models.User.findOne({ role: 'district_officer', isActive: true });
  const previousNotifications = await models.Notification.countDocuments({
    userRef: escalationTarget._id,
  });
  const patient = await models.Patient.create({
    patientCode: 'AD-2026-000101',
    name: 'Synthetic Urgent SLA Case',
    age: 46,
    sex: 'unknown',
    phone: '+91000000101',
    village: 'G. Madugula',
    isSynthetic: true,
  });
  const dueAt = new Date(Date.now() - 60_000);
  const referral = await models.Referral.create({
    patientRef: patient._id,
    referredBy: doctor._id,
    reason: 'Synthetic urgent review request.',
    priority: 'urgent',
    reviewDueAt: dueAt,
    isSynthetic: true,
  });

  assert.deepEqual(await escalateOverdueNavigationTasks(), { escalated: 1 });
  assert.deepEqual(await escalateOverdueNavigationTasks(), { escalated: 0 });
  const updated = await models.Referral.findById(referral._id).lean();
  assert.equal(new Date(updated.reviewDueAt).getTime(), dueAt.getTime());
  assert.ok(updated.reviewEscalatedAt);
  assert.equal(
    await models.AuditLog.countDocuments({
      resourceType: 'UrgentReferralSla',
      resourceId: String(referral._id),
      action: 'escalate',
      severity: 'high',
    }),
    1,
  );
  assert.equal(
    await models.Notification.countDocuments({ userRef: escalationTarget._id }),
    previousNotifications + 1,
  );
});

test('navigators cannot list or claim pooled tasks outside their hospital scope', async () => {
  const navigatorHospital = new mongoose.Types.ObjectId();
  const otherHospital = new mongoose.Types.ObjectId();
  const { user: navigator, token } = await createSession('navigator', {
    hospitalRef: navigatorHospital,
  });
  const patient = await models.Patient.create({
    patientCode: 'AD-2026-000200',
    name: 'Synthetic Other Hospital Patient',
    age: 46,
    sex: 'unknown',
    phone: '+91000000200',
    village: 'Other village',
    hospitalRef: otherHospital,
    isSynthetic: true,
  });
  const task = await models.NavigationTask.create({
    patientRef: patient._id,
    scopeHospitalRef: otherHospital,
    createdBy: navigator._id,
    type: 'referral_follow_up',
    dueAt: new Date(Date.now() + 60_000),
    isSynthetic: true,
  });

  const [queue, claim] = await Promise.all([
    request(app).get('/api/v1/navigation/tasks').set(auth(token)),
    request(app).post(`/api/v1/navigation/tasks/${task._id}/claim`).set(auth(token)),
  ]);
  assert.equal(queue.status, 200);
  assert.equal(queue.body.tasks.length, 0);
  assert.equal(claim.status, 409);
});
