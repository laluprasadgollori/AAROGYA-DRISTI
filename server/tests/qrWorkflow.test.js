import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import mongoose from 'mongoose';
import request from 'supertest';

process.env.NODE_ENV = 'test';
process.env.MONGO_URI = 'mongodb://127.0.0.1:27017/aarogya_qr_workflow_test';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-with-more-than-32-characters';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-with-more-than-32-characters';
process.env.PATIENT_DEDUPE_SECRET = 'test-patient-dedupe-secret-with-more-than-32-characters';
process.env.MFA_ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.REPORT_ENCRYPTION_KEY =
  'abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789';
process.env.CLIENT_URL = 'http://localhost:5173';

const { AuthSession, Patient, Prescription, User } = await import('../src/models/index.js');
const qrRoutes = (await import('../src/routes/qrRoutes.js')).default;
const patientRoutes = (await import('../src/routes/patientRoutes.js')).default;
const { errorHandler } = await import('../src/middleware/errorHandler.js');
const { signAccessToken } = await import('../src/utils/jwt.js');
const { hashOpaqueToken } = await import('../src/utils/passwords.js');
const { decryptData } = await import('../src/services/encryptedDataService.js');

const app = express();
app.use(express.json());
app.use('/qr', qrRoutes);
app.use('/', patientRoutes);
app.use(errorHandler);

before(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  await mongoose.connection.dropDatabase();
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

async function createAccessToken(user) {
  const session = await AuthSession.create({
    userRef: user._id,
    refreshTokenHash: hashOpaqueToken(`test-refresh-${user._id}`),
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    lastActivityAt: new Date(),
  });
  return signAccessToken(user, session._id);
}

const registration = {
  name: 'Synthetic QR Patient',
  email: 'qr-patient@example.test',
  phone: '+919876543210',
  password: 'DemoSecure#12345',
  age: 42,
  sex: 'unknown',
  village: 'Synthetic Village',
  district: 'Synthetic District',
  state: 'Andhra Pradesh',
  pinCode: '530001',
  emergencyContact: { name: 'Synthetic Contact', phone: '+919876543211' },
  allergies: 'Synthetic allergy note',
  medicalHistory: 'Synthetic history note',
};

test('registration QR is opaque, one-use, and does not reveal registration data', async () => {
  const generated = await request(app).post('/qr/generate').send({ purpose: 'registration' });
  assert.ok(generated.status === 201, JSON.stringify(generated.body));
  assert.match(generated.body.qrCodeDataUrl, /^data:image\/png;base64,/);
  assert.doesNotMatch(generated.body.url, /Synthetic|Patient|@example|530001/i);
  const token = new URL(generated.body.url).searchParams.get('qr');
  assert.equal(typeof token, 'string');

  const valid = await request(app).get(`/qr/validate/${token}`);
  assert.equal(valid.status, 200);
  assert.equal(valid.body.valid, true);
  const registered = await request(app)
    .post('/qr/register')
    .send({ ...registration, token });
  assert.ok(registered.status === 201, JSON.stringify(registered.body));
  assert.match(registered.body.patient.patientCode, /^AD-\d{4}-\d{6}$/);

  const stored = await Patient.findOne({ userRef: registered.body.user.id }).lean();
  assert.equal(stored.district, registration.district);
  assert.equal(stored.pinCode, registration.pinCode);
  assert.notEqual(stored.allergies, registration.allergies);
  assert.notEqual(stored.medicalHistory, registration.medicalHistory);
  assert.equal(decryptData(stored.allergies), registration.allergies);
  assert.equal(decryptData(stored.medicalHistory), registration.medicalHistory);
  assert.equal(stored.emergencyContact.name, registration.emergencyContact.name);

  const registeredUser = await User.findById(registered.body.user.id);
  const accessToken = await createAccessToken(registeredUser);
  const profile = await request(app)
    .get('/patients/profile')
    .set('Authorization', `Bearer ${accessToken}`);
  assert.equal(profile.status, 200);
  assert.equal(profile.body.patient.email, registration.email);
  assert.equal(profile.body.patient.allergies, registration.allergies);
  assert.equal(profile.body.patient.medicalHistory, registration.medicalHistory);

  const updatedProfile = await request(app)
    .put('/patients/profile')
    .set('Authorization', `Bearer ${accessToken}`)
    .send({
      district: 'Updated Synthetic District',
      phone: '+919876543212',
      allergies: 'Updated synthetic allergy note',
      medicalHistory: 'Updated synthetic history note',
    });
  assert.equal(updatedProfile.status, 200);
  assert.equal(updatedProfile.body.patient.district, 'Updated Synthetic District');
  assert.equal(updatedProfile.body.patient.allergies, 'Updated synthetic allergy note');
  assert.equal(updatedProfile.body.patient.medicalHistory, 'Updated synthetic history note');
  const persistedUpdate = await Patient.findOne({ userRef: registeredUser._id }).lean();
  assert.equal(decryptData(persistedUpdate.allergies), 'Updated synthetic allergy note');
  assert.equal(decryptData(persistedUpdate.medicalHistory), 'Updated synthetic history note');
  assert.equal((await User.findById(registeredUser._id)).phone, '+919876543212');

  const replay = await request(app)
    .post('/qr/register')
    .send({ ...registration, token });
  assert.equal(replay.status, 410);
});

test('patient QR requires login and only its owner can look up the patient ID', async () => {
  const owner = await User.findOne({ email: registration.email });
  const ownerToken = await createAccessToken(owner);
  const other = await User.create({
    name: 'Synthetic Other Patient',
    email: 'other-qr-patient@example.test',
    role: 'patient',
    isSynthetic: true,
  });
  const otherToken = await createAccessToken(other);

  const generated = await request(app)
    .post('/qr/generate')
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({ purpose: 'patient_portal' });
  assert.equal(generated.status, 201);
  const token = new URL(generated.body.url).searchParams.get('qr');

  const unauthorized = await request(app).post('/qr/lookup').send({ token });
  assert.equal(unauthorized.status, 401);
  const wrongOwner = await request(app)
    .post('/qr/lookup')
    .set('Authorization', `Bearer ${otherToken}`)
    .send({ token });
  assert.equal(wrongOwner.status, 404);
  const ownerLookup = await request(app)
    .post('/qr/lookup')
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({ token });
  assert.equal(ownerLookup.status, 200);
  assert.equal(
    ownerLookup.body.patientCode,
    (await Patient.findOne({ userRef: owner._id })).patientCode,
  );
  assert.deepEqual(Object.keys(ownerLookup.body), ['patientCode']);
});

test('patient dashboard and records APIs return only the authenticated patient data', async () => {
  const owner = await User.findOne({ email: registration.email });
  const ownerToken = await createAccessToken(owner);
  const dashboard = await request(app)
    .get('/patients/dashboard')
    .set('Authorization', `Bearer ${ownerToken}`);
  assert.equal(dashboard.status, 200);
  assert.equal(
    dashboard.body.patient.patientCode,
    (await Patient.findOne({ userRef: owner._id })).patientCode,
  );
  assert.equal(dashboard.body.patient.email, registration.email);
  assert.equal(typeof dashboard.body.overview.appointmentsCount, 'number');

  const records = await request(app)
    .get('/patients/medical-records')
    .set('Authorization', `Bearer ${ownerToken}`);
  assert.equal(records.status, 200);
  assert.deepEqual(records.body.records, []);

  const prescriptions = await request(app)
    .get('/patients/prescriptions')
    .set('Authorization', `Bearer ${ownerToken}`);
  assert.equal(prescriptions.status, 200);
  await Prescription.create({
    patientRef: (await Patient.findOne({ userRef: owner._id }))._id,
    clinicianRef: owner._id,
    issuedAt: new Date(),
    items: [{ name: 'Synthetic record', instructions: 'Clinician-entered demo instruction' }],
    isSynthetic: true,
  });
  const storedPrescription = await request(app)
    .get('/patients/prescriptions')
    .set('Authorization', `Bearer ${ownerToken}`);
  assert.equal(storedPrescription.status, 200);
  assert.equal(storedPrescription.body.prescriptions.length, 1);
  assert.equal(storedPrescription.body.prescriptions[0].items[0].name, 'Synthetic record');

  const unauthenticated = await request(app).get('/patients/dashboard');
  assert.equal(unauthenticated.status, 401);
});

test('patient profile aliases require authentication', async () => {
  const response = await request(app).get('/patients/profile');
  assert.equal(response.status, 401);
  assert.equal(response.body.error.code, 'AUTHENTICATION_REQUIRED');
});
