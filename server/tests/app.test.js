import test from 'node:test';
import assert from 'node:assert/strict';

process.env.NODE_ENV = 'test';
process.env.PORT = '4000';
process.env.MONGO_URI = 'mongodb://127.0.0.1:27017/aarogya_drishti_api_test';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-with-more-than-32-characters';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-with-more-than-32-characters';
process.env.PATIENT_DEDUPE_SECRET = 'test-patient-dedupe-secret-with-more-than-32-characters';
process.env.MFA_ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.REPORT_ENCRYPTION_KEY =
  'abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789';
process.env.CLIENT_URL = 'http://localhost:5173';

const [{ default: app }, { default: request }] = await Promise.all([
  import('../src/app.js'),
  import('supertest'),
]);

test('versioned health route reports database readiness and returns a request ID', async () => {
  const response = await request(app).get('/api/v1/health');

  assert.equal(response.status, 503);
  assert.equal(response.body.status, 'degraded');
  assert.equal(response.body.services.api, 'ok');
  assert.equal(response.body.services.database, 'disconnected');
  assert.match(response.headers['x-request-id'], /^[a-f\d-]{36}$/i);
  assert.match(response.headers['content-security-policy'], /https:\/\/\*\.daily\.co/);
  assert.match(response.headers['content-security-policy'], /https:\/\/maps\.googleapis\.com/);
  assert.doesNotMatch(response.headers['content-security-policy'], /unsafe-eval/);
});

test('unknown routes use the consistent 404 error response shape', async () => {
  const response = await request(app).get('/api/v1/not-a-route');

  assert.equal(response.status, 404);
  assert.equal(response.body.error.code, 'NOT_FOUND');
  assert.equal(response.body.error.requestId, response.headers['x-request-id']);
  assert.doesNotMatch(JSON.stringify(response.body), /stack|node_modules/i);
});

test('video consultation and doctor appointment routes require authentication', async () => {
  const [patientJoin, doctorQueue] = await Promise.all([
    request(app)
      .post('/api/v1/appointments/507f1f77bcf86cd799439011/video-session')
      .send({ consentAccepted: true }),
    request(app).get('/api/v1/doctor/appointments'),
  ]);

  assert.equal(patientJoin.status, 401);
  assert.equal(patientJoin.body.error.code, 'AUTHENTICATION_REQUIRED');
  assert.equal(doctorQueue.status, 401);
  assert.equal(doctorQueue.body.error.code, 'AUTHENTICATION_REQUIRED');
});

test('hospital, doctor, and appointment management routes require authentication', async () => {
  const recordId = '507f1f77bcf86cd799439011';
  const responses = await Promise.all([
    request(app).post('/api/hospitals').send({}),
    request(app).get('/api/hospitals'),
    request(app).get(`/api/hospitals/${recordId}`),
    request(app).put(`/api/hospitals/${recordId}`).send({ name: 'Clinic' }),
    request(app).post('/api/doctors').send({}),
    request(app).get('/api/doctors'),
    request(app).get(`/api/doctors/${recordId}`),
    request(app).put(`/api/doctors/${recordId}`).send({ name: 'Doctor' }),
    request(app).get('/api/v1/doctors/dashboard'),
    request(app).get('/api/appointments/available-slots'),
    request(app).get('/api/appointments'),
    request(app).post('/api/appointments').send({}),
    request(app).patch(`/api/appointments/${recordId}/status`).send({ status: 'cancelled' }),
    request(app).post(`/api/appointments/${recordId}/reschedule`).send({}),
    request(app).post(`/api/appointments/${recordId}/cancel`).send({}),
  ]);

  for (const response of responses) {
    assert.equal(response.status, 401);
    assert.equal(response.body.error.code, 'AUTHENTICATION_REQUIRED');
  }
});

test('AI Doctor text, voice, history, summary, and feedback APIs require authentication', async () => {
  const recordId = '507f1f77bcf86cd799439011';
  const responses = await Promise.all([
    request(app).get('/api/ai-doctor/status'),
    request(app).get('/api/v1/ai-doctor/status'),
    request(app).post('/api/ai-doctor/chat').send({ sessionId: recordId, message: 'Headache' }),
    request(app)
      .post(`/api/ai-doctor/voice?sessionId=${recordId}`)
      .set('Content-Type', 'audio/webm')
      .send(Buffer.from('synthetic audio')),
    request(app)
      .post(`/api/ai-doctor/speech-to-text?sessionId=${recordId}`)
      .set('Content-Type', 'audio/webm')
      .send(Buffer.from('synthetic audio')),
    request(app).post('/api/ai-doctor/text-to-speech').send({ sessionId: recordId, text: 'Hello' }),
    request(app).get('/api/ai-doctor/history'),
    request(app).get(`/api/ai-doctor/history/${recordId}`),
    request(app).post('/api/ai-doctor/summary').send({ sessionId: recordId }),
    request(app).post('/api/ai-doctor/feedback').send({ sessionId: recordId, rating: 'helpful' }),
  ]);

  for (const response of responses) {
    assert.equal(response.status, 401);
    assert.equal(response.body.error.code, 'AUTHENTICATION_REQUIRED');
  }
});

test('location and Google Places APIs require patient authentication on both API prefixes', async () => {
  const recordId = '507f1f77bcf86cd799439011';
  const responses = await Promise.all([
    request(app).get('/api/locations/nearby-hospitals?latitude=17.7&longitude=83.2'),
    request(app).get('/api/v1/locations/search?query=530001'),
    request(app).get(`/api/locations/hospital/${recordId}`),
    request(app).get(`/api/v1/locations/directions?hospitalId=${recordId}`),
  ]);

  for (const response of responses) {
    assert.equal(response.status, 401);
    assert.equal(response.body.error.code, 'AUTHENTICATION_REQUIRED');
  }
});

test('medical records, prescriptions, notifications, departments, and education APIs require authentication', async () => {
  const recordId = '507f1f77bcf86cd799439011';
  const responses = await Promise.all([
    request(app).get('/api/medical-records'),
    request(app).post('/api/medical-records'),
    request(app).get('/api/v1/prescriptions'),
    request(app)
      .post('/api/prescriptions')
      .send({
        patientId: recordId,
        items: [{ name: 'Synthetic medicine', instructions: 'As directed' }],
      }),
    request(app).get('/api/notifications'),
    request(app).patch(`/api/v1/notifications/${recordId}/read`),
    request(app).get('/api/departments'),
    request(app).get('/api/v1/education/videos?language=en'),
    request(app).get('/api/education/progress'),
    request(app).post('/api/education/progress').send({
      contentId: recordId,
      progressPercent: 50,
    }),
  ]);

  for (const response of responses) {
    assert.equal(response.status, 401);
    assert.equal(response.body.error.code, 'AUTHENTICATION_REQUIRED');
  }
});

test('screening intake and review routes require authentication', async () => {
  const [queue, intake, review] = await Promise.all([
    request(app).get('/api/v1/screenings'),
    request(app).post('/api/v1/screenings').send({}),
    request(app).post('/api/v1/screenings/507f1f77bcf86cd799439011/reviews').send({}),
  ]);
  for (const response of [queue, intake, review]) {
    assert.equal(response.status, 401);
    assert.equal(response.body.error.code, 'AUTHENTICATION_REQUIRED');
  }
});

test('oral screening, imaging consent, and diagnostic routes require authentication', async () => {
  const [duplicates, registration, consent, diagnostics, report] = await Promise.all([
    request(app).post('/api/v1/screening-patients/duplicates').send({}),
    request(app).post('/api/v1/screening-patients').send({}),
    request(app).get('/api/v1/screenings/507f1f77bcf86cd799439011/imaging-consent'),
    request(app).get('/api/v1/diagnostics'),
    request(app).post('/api/v1/diagnostics/507f1f77bcf86cd799439011/report'),
  ]);
  for (const response of [duplicates, registration, consent, diagnostics, report]) {
    assert.equal(response.status, 401);
    assert.equal(response.body.error.code, 'AUTHENTICATION_REQUIRED');
  }
});

test('legacy auth and profile aliases follow the expected authentication contract', async () => {
  const [me, profile, refresh] = await Promise.all([
    request(app).get('/api/auth/me'),
    request(app).get('/api/users/profile'),
    request(app).post('/api/auth/refresh-token').send({}),
  ]);

  for (const response of [me, profile, refresh]) {
    assert.notEqual(response.status, 404);
  }
  assert.equal(me.status, 401);
  assert.equal(profile.status, 401);
  assert.equal(refresh.status, 401);
});
