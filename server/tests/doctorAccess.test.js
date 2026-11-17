import test, { after, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import mongoose from 'mongoose';
import request from 'supertest';

process.env.NODE_ENV = 'test';
process.env.MONGO_URI = 'mongodb://127.0.0.1:27017/aarogya_doctor_access_test';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-with-more-than-32-characters';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-with-more-than-32-characters';
process.env.PATIENT_DEDUPE_SECRET = 'test-patient-dedupe-secret-with-more-than-32-characters';
process.env.MFA_ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.REPORT_ENCRYPTION_KEY =
  'abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789';
process.env.CLIENT_URL = 'http://localhost:5173';

const {
  AuthSession,
  CareAssignment,
  Consent,
  Consultation,
  DoctorAccessConsent,
  DoctorProfile,
  Hospital,
  Notification,
  Patient,
  Prescription,
  Screening,
  User,
} = await import('../src/models/index.js');
const { createPatientDuplicateHash } = await import('../src/models/Patient.js');
const doctorRoutes = (await import('../src/routes/doctorRoutes.js')).default;
const privacyRoutes = (await import('../src/routes/privacyRoutes.js')).default;
const screeningRoutes = (await import('../src/routes/screeningRoutes.js')).default;
const { errorHandler } = await import('../src/middleware/errorHandler.js');
const { signAccessToken } = await import('../src/utils/jwt.js');
const { hashOpaqueToken } = await import('../src/utils/passwords.js');

const app = express();
app.use(express.json());
app.use('/', doctorRoutes);
app.use('/', privacyRoutes);
app.use('/', screeningRoutes);
app.use(errorHandler);

before(async () => {
  await mongoose.connect(process.env.MONGO_URI);
});

beforeEach(async () => {
  await mongoose.connection.dropDatabase();
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

async function createToken(user) {
  const session = await AuthSession.create({
    userRef: user._id,
    refreshTokenHash: hashOpaqueToken(`doctor-access-${user._id}`),
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    lastActivityAt: new Date(),
  });
  return signAccessToken(user, session._id);
}

async function createFixture() {
  const hospital = await Hospital.create({
    code: 'TEST-DA',
    name: 'Synthetic Access Hospital',
    isSynthetic: true,
  });
  const doctor = await User.create({
    name: 'Synthetic Doctor',
    email: 'doctor-access@example.test',
    role: 'doctor',
    doctorType: 'medical_officer',
    hospitalRef: hospital._id,
    isSynthetic: true,
  });
  const patientUser = await User.create({
    name: 'Synthetic Patient',
    email: 'patient-access@example.test',
    role: 'patient',
    isSynthetic: true,
  });
  const patient = await Patient.create({
    patientCode: 'AD-2026-910001',
    name: 'Synthetic Patient',
    age: 40,
    phone: '+919876500001',
    sex: 'unknown',
    village: 'Demo Village',
    hospitalRef: hospital._id,
    userRef: patientUser._id,
    duplicateDetectionHash: createPatientDuplicateHash({
      name: 'Synthetic Patient',
      age: 40,
      village: 'Demo Village',
      phone: '+919876500001',
    }),
    isSynthetic: true,
  });
  await DoctorProfile.create({
    userRef: doctor._id,
    doctorType: 'medical_officer',
    registrationNumber: 'DEMO-DOCTOR-01',
    qualification: 'MBBS (demo)',
    department: 'General Medicine',
    experienceYears: 5,
    hospitalRef: hospital._id,
    specialities: ['Primary care'],
    isSynthetic: true,
  });
  await CareAssignment.create({
    patientRef: patient._id,
    assigneeRef: doctor._id,
    assignedBy: doctor._id,
    isSynthetic: true,
  });
  return {
    hospital,
    doctor,
    patient,
    doctorToken: await createToken(doctor),
    patientToken: await createToken(patientUser),
    otherPatientToken: await createToken(
      await User.create({
        name: 'Synthetic Other Patient',
        email: 'other-patient-access@example.test',
        role: 'patient',
        isSynthetic: true,
      }),
    ),
  };
}

test('patient access requests are assigned-only, patient-decided, append-only, and revoked immediately', async () => {
  const { doctor, hospital, patient, doctorToken, patientToken, otherPatientToken } =
    await createFixture();
  const accessRequest = {
    patientId: String(patient._id),
    scope: 'clinical_case',
    purpose: 'Review the assigned care record for follow-up planning.',
    language: 'en',
  };
  const created = await request(app)
    .post('/consents/request')
    .set('Authorization', `Bearer ${doctorToken}`)
    .send(accessRequest);
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const requestId = created.body.request.requestId;
  assert.equal(created.body.request.status, 'pending');

  const preApproval = await request(app)
    .get(`/doctor/cases/${patient._id}`)
    .set('Authorization', `Bearer ${doctorToken}`);
  assert.equal(preApproval.status, 403);
  assert.equal(preApproval.body.error.code, 'PATIENT_APPROVAL_REQUIRED');

  const patientList = await request(app)
    .get('/consents/patient')
    .set('Authorization', `Bearer ${patientToken}`);
  assert.equal(patientList.status, 200);
  assert.equal(patientList.body.requests[0].doctor.name, doctor.name);
  assert.equal(patientList.body.requests[0].hospitalName, hospital.name);
  assert.equal(patientList.body.requests[0].purpose, accessRequest.purpose);

  const wrongPatientDecision = await request(app)
    .patch(`/consents/${requestId}/approve`)
    .set('Authorization', `Bearer ${otherPatientToken}`);
  assert.equal(wrongPatientDecision.status, 404);

  const rejected = await request(app)
    .patch(`/consents/${requestId}/reject`)
    .set('Authorization', `Bearer ${patientToken}`);
  assert.equal(rejected.status, 200);
  assert.equal(rejected.body.consent.status, 'rejected');
  assert.equal(
    await DoctorAccessConsent.countDocuments({ requestId }),
    2,
    'decisions append an event instead of mutating the pending request',
  );
  await Consent.create({
    patientRef: patient._id,
    consentType: 'data_processing',
    status: 'granted',
    method: 'digital',
    grantedAt: new Date(),
    recordedBy: patient.userRef,
    language: 'en',
    textVersion: '1',
    isSynthetic: true,
  });
  const breakGlass = await request(app)
    .post('/access/break-glass')
    .set('Authorization', `Bearer ${doctorToken}`)
    .send({
      patientId: String(patient._id),
      reason: 'Emergency review required despite the pending refusal.',
    });
  assert.equal(breakGlass.status, 201, JSON.stringify(breakGlass.body));
  const stillBlocked = await request(app)
    .get(`/doctor/cases/${patient._id}`)
    .set('Authorization', `Bearer ${doctorToken}`);
  assert.equal(stillBlocked.status, 403);

  const nextRequest = await request(app)
    .post('/consents/request')
    .set('Authorization', `Bearer ${doctorToken}`)
    .send(accessRequest);
  assert.equal(nextRequest.status, 201);
  const approvedId = nextRequest.body.request.requestId;
  await Consent.create({
    patientRef: patient._id,
    consentType: 'data_processing',
    status: 'granted',
    method: 'digital',
    grantedAt: new Date(),
    recordedBy: patient.userRef,
    language: 'en',
    textVersion: '1',
    isSynthetic: true,
  });
  const approved = await request(app)
    .patch(`/consents/${approvedId}/approve`)
    .set('Authorization', `Bearer ${patientToken}`);
  assert.equal(approved.status, 200);
  assert.equal(approved.body.consent.status, 'approved');
  await Consultation.create({
    patientRef: patient._id,
    doctorRef: doctor._id,
    startedAt: new Date(),
    mode: 'in_person',
    status: 'completed',
    clinicianNotes: 'Synthetic protected consultation note.',
    isSynthetic: true,
  });

  const afterApproval = await request(app)
    .get(`/doctor/cases/${patient._id}`)
    .set('Authorization', `Bearer ${doctorToken}`);
  assert.equal(afterApproval.status, 200);
  assert.deepEqual(afterApproval.body.consultations, []);
  assert.equal(
    afterApproval.body.timeline.some(({ type }) => type === 'consultation'),
    false,
  );

  const consultationRequest = await request(app)
    .post('/consents/request')
    .set('Authorization', `Bearer ${doctorToken}`)
    .send({
      patientId: String(patient._id),
      scope: 'consultations',
      purpose: 'Review consultation notes for the next care plan.',
      language: 'en',
    });
  assert.equal(consultationRequest.status, 201);
  const consultationApproval = await request(app)
    .patch(`/consents/${consultationRequest.body.request.requestId}/approve`)
    .set('Authorization', `Bearer ${patientToken}`);
  assert.equal(consultationApproval.status, 200);
  const afterConsultationApproval = await request(app)
    .get(`/doctor/cases/${patient._id}`)
    .set('Authorization', `Bearer ${doctorToken}`);
  assert.equal(afterConsultationApproval.body.consultations.length, 1);
  assert.equal(
    afterConsultationApproval.body.consultations[0].clinicianNotes,
    'Synthetic protected consultation note.',
  );

  const revoked = await request(app)
    .patch(`/consents/${approvedId}/revoke`)
    .set('Authorization', `Bearer ${patientToken}`);
  assert.equal(revoked.status, 200);
  assert.equal(revoked.body.consent.status, 'revoked');
  const afterRevocation = await request(app)
    .get(`/doctor/cases/${patient._id}`)
    .set('Authorization', `Bearer ${doctorToken}`);
  assert.equal(afterRevocation.status, 403);
});

test('prescription creation requires active patient approval for the prescription scope', async () => {
  const { doctor, patient, doctorToken, patientToken } = await createFixture();
  const values = {
    patientId: String(patient._id),
    items: [{ name: 'Synthetic medicine', instructions: 'As directed' }],
  };
  const denied = await request(app)
    .post('/prescriptions')
    .set('Authorization', `Bearer ${doctorToken}`)
    .send(values);
  assert.equal(denied.status, 403);
  assert.equal(denied.body.error.code, 'PATIENT_APPROVAL_REQUIRED');

  const accessRequest = await request(app)
    .post('/consents/request')
    .set('Authorization', `Bearer ${doctorToken}`)
    .send({
      patientId: String(patient._id),
      scope: 'prescriptions',
      purpose: 'Record a prescription after the patient approved this scope.',
      language: 'en',
    });
  assert.equal(accessRequest.status, 201);
  const approved = await request(app)
    .patch(`/consents/${accessRequest.body.request.requestId}/approve`)
    .set('Authorization', `Bearer ${patientToken}`);
  assert.equal(approved.status, 200);

  const created = await request(app)
    .post('/prescriptions')
    .set('Authorization', `Bearer ${doctorToken}`)
    .send(values);
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal(created.body.prescription.patientRef, String(patient._id));
  assert.equal(created.body.prescription.clinicianRef, String(doctor._id));
  assert.equal(await Prescription.countDocuments({ patientRef: patient._id }), 1);
  const notice = await Notification.findOne({
    userRef: patient.userRef,
    title: 'Health record update',
  }).lean();
  assert.ok(notice);
  assert.doesNotMatch(notice.body, /Synthetic medicine/);
});

test('doctor dashboard and patient list return assigned, minimal records', async () => {
  const { doctorToken, patient } = await createFixture();
  const dashboard = await request(app)
    .get('/doctors/dashboard')
    .set('Authorization', `Bearer ${doctorToken}`);
  assert.equal(dashboard.status, 200);
  assert.equal(dashboard.body.doctor.doctorId, 'DEMO-DOCTOR-01');
  assert.equal(dashboard.body.doctor.qualification, 'MBBS (demo)');
  assert.equal(dashboard.body.overview.assignedPatients, 1);

  const patients = await request(app)
    .get('/doctors/patients')
    .set('Authorization', `Bearer ${doctorToken}`);
  assert.equal(patients.status, 200);
  assert.equal(patients.body.patients.length, 1);
  assert.equal(patients.body.patients[0].id, String(patient._id));
  assert.equal('symptoms' in patients.body.patients[0], false);
  assert.equal('medicalHistory' in patients.body.patients[0], false);
});

test('doctor queue and screening list hide clinical details until patient approval', async () => {
  const { doctor, patient, doctorToken, patientToken } = await createFixture();
  const screeningConsent = await Consent.create({
    patientRef: patient._id,
    consentType: 'screening',
    status: 'granted',
    method: 'digital',
    grantedAt: new Date(),
    recordedBy: patient.userRef,
    isSynthetic: true,
  });
  await Screening.create({
    patientRef: patient._id,
    screenedBy: doctor._id,
    consentRef: screeningConsent._id,
    status: 'completed',
    screenedAt: new Date(),
    isSynthetic: true,
  });

  const beforeApproval = await request(app)
    .get('/doctor/queue')
    .set('Authorization', `Bearer ${doctorToken}`);
  assert.equal(beforeApproval.status, 200);
  assert.equal(beforeApproval.body.cases.length, 1);
  assert.equal(beforeApproval.body.cases[0].accessRequired, true);
  assert.equal(beforeApproval.body.cases[0].screening, null);
  assert.equal(beforeApproval.body.cases[0].referral, null);
  assert.equal(beforeApproval.body.cases[0].priority, null);
  assert.equal('age' in beforeApproval.body.cases[0].patient, false);
  assert.equal('sex' in beforeApproval.body.cases[0].patient, false);

  const screeningListBeforeApproval = await request(app)
    .get('/screenings')
    .set('Authorization', `Bearer ${doctorToken}`);
  assert.equal(
    screeningListBeforeApproval.status,
    200,
    JSON.stringify(screeningListBeforeApproval.body),
  );
  assert.deepEqual(screeningListBeforeApproval.body.screenings, []);

  const accessRequest = await request(app)
    .post('/consents/request')
    .set('Authorization', `Bearer ${doctorToken}`)
    .send({
      patientId: String(patient._id),
      scope: 'clinical_case',
      purpose: 'Review the assigned screening for ongoing care.',
      language: 'en',
    });
  assert.equal(accessRequest.status, 201, JSON.stringify(accessRequest.body));
  const approved = await request(app)
    .patch(`/consents/${accessRequest.body.request.requestId}/approve`)
    .set('Authorization', `Bearer ${patientToken}`);
  assert.equal(approved.status, 200);

  const afterApproval = await request(app)
    .get('/doctor/queue')
    .set('Authorization', `Bearer ${doctorToken}`);
  assert.equal(afterApproval.status, 200);
  assert.equal(afterApproval.body.cases[0].accessRequired, false);
  assert.equal(afterApproval.body.cases[0].screening.status, 'completed');
  const screeningListAfterApproval = await request(app)
    .get('/screenings')
    .set('Authorization', `Bearer ${doctorToken}`);
  assert.equal(screeningListAfterApproval.status, 200);
  assert.equal(screeningListAfterApproval.body.screenings.length, 1);
});
