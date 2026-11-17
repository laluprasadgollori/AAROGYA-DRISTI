import test from 'node:test';
import assert from 'node:assert/strict';

Object.assign(process.env, {
  NODE_ENV: 'test',
  PORT: '4000',
  MONGO_URI: 'mongodb://127.0.0.1:27017/aarogya_drishti_test',
  JWT_ACCESS_SECRET: 'test-access-secret-with-more-than-32-characters',
  JWT_REFRESH_SECRET: 'test-refresh-secret-with-more-than-32-characters',
  PATIENT_DEDUPE_SECRET: 'test-patient-dedupe-secret-with-more-than-32-characters',
  MFA_ENCRYPTION_KEY: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
  REPORT_ENCRYPTION_KEY: 'abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789',
  CLIENT_URL: 'http://localhost:5173',
});

const [
  { createDailyVideoProvider },
  { getVideoProvider },
  { isVideoAppointmentParticipant, isVideoJoinAllowed },
  { createAppointmentSchema, videoConsentSchema },
] = await Promise.all([
  import('../src/services/dailyVideoProvider.js'),
  import('../src/services/videoProviderService.js'),
  import('../src/controllers/videoController.js'),
  import('../src/validators/patientValidators.js'),
]);

test('unsupported video providers do not report configured or issue placeholder sessions', async () => {
  for (const name of ['jitsi', 'livekit', 'twilio', 'unknown']) {
    const provider = getVideoProvider(name);
    assert.equal(provider.name, name);
    assert.equal(provider.configured, false);
    await assert.rejects(
      provider.createRoom('test-room', new Date(), new Date(Date.now() + 60_000)),
      (error) => error.code === 'VIDEO_PROVIDER_UNAVAILABLE',
    );
  }
});

test('video booking mode is validated and explicit consent is required', () => {
  const appointment = {
    hospitalId: '507f1f77bcf86cd799439011',
    doctorId: '507f1f77bcf86cd799439012',
    startsAt: '2026-11-11T05:30:00.000Z',
    type: 'consultation',
  };
  assert.equal(createAppointmentSchema.parse(appointment).mode, 'in_person');
  assert.equal(createAppointmentSchema.safeParse({ ...appointment, mode: 'video' }).success, true);
  assert.equal(
    createAppointmentSchema.safeParse({ ...appointment, type: 'screening', mode: 'video' }).success,
    false,
  );
  assert.equal(videoConsentSchema.safeParse({ consentAccepted: true }).success, true);
  assert.equal(videoConsentSchema.safeParse({ consentAccepted: false }).success, false);
});

test('video joining is limited to confirmed video appointments and the join window', () => {
  const startsAt = new Date('2026-11-11T05:30:00.000Z');
  const appointment = {
    mode: 'video',
    status: 'scheduled',
    startsAt,
    endsAt: new Date(startsAt.getTime() + 30 * 60 * 1000),
  };

  assert.equal(
    isVideoJoinAllowed(appointment, new Date(startsAt.getTime() - 15 * 60 * 1000)),
    true,
  );
  assert.equal(
    isVideoJoinAllowed(appointment, new Date(startsAt.getTime() - 15 * 60 * 1000 - 1)),
    false,
  );
  assert.equal(
    isVideoJoinAllowed(appointment, new Date(appointment.endsAt.getTime() + 30 * 60 * 1000)),
    true,
  );
  assert.equal(isVideoJoinAllowed({ ...appointment, status: 'requested' }, startsAt), false);
  assert.equal(isVideoJoinAllowed({ ...appointment, mode: 'in_person' }, startsAt), false);
});

test('only the booked patient and assigned doctor are video participants', () => {
  const appointment = {
    patientRef: 'patient-1',
    doctorRef: 'doctor-1',
  };
  assert.equal(
    isVideoAppointmentParticipant(
      { _id: 'patient-user', role: 'patient' },
      appointment,
      'patient-1',
    ).allowed,
    true,
  );
  assert.equal(
    isVideoAppointmentParticipant({ _id: 'doctor-1', role: 'doctor' }, appointment).allowed,
    true,
  );
  assert.equal(
    isVideoAppointmentParticipant(
      { _id: 'patient-user', role: 'patient' },
      appointment,
      'patient-2',
    ).allowed,
    false,
  );
  assert.equal(
    isVideoAppointmentParticipant({ _id: 'doctor-2', role: 'doctor' }, appointment).allowed,
    false,
  );
  assert.equal(
    isVideoAppointmentParticipant(
      { _id: 'worker-1', role: 'health_worker' },
      appointment,
      'patient-1',
    ).allowed,
    false,
  );
});

test('Daily rooms are private, two-person, start with media off, and do not enable recording', async () => {
  const calls = [];
  const provider = createDailyVideoProvider({
    apiKey: 'test-api-key',
    domain: 'https://aarogya-demo.daily.co',
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      return {
        ok: true,
        status: 200,
        json: async () =>
          url.endsWith('/rooms')
            ? {
                name: 'ad-test-appointment',
                url: 'https://aarogya-demo.daily.co/ad-test-appointment',
              }
            : { token: 'ephemeral-test-token' },
      };
    },
  });
  const start = new Date('2026-11-11T05:15:00.000Z');
  const expiry = new Date('2026-11-11T06:30:00.000Z');

  const room = await provider.createRoom('ad-test-appointment', start, expiry);
  const token = await provider.createMeetingToken({
    roomName: room.name,
    displayName: 'Patient',
    notBefore: start,
    expiresAt: expiry,
  });

  assert.equal(room.url, 'https://aarogya-demo.daily.co/ad-test-appointment');
  assert.equal(token, 'ephemeral-test-token');
  const roomProperties = JSON.parse(calls[0].options.body);
  assert.equal(roomProperties.privacy, 'private');
  assert.equal(roomProperties.properties.max_participants, 2);
  assert.equal(roomProperties.properties.start_video_off, true);
  assert.equal(roomProperties.properties.start_audio_off, true);
  assert.equal('enable_recording' in roomProperties.properties, false);

  const tokenProperties = JSON.parse(calls[1].options.body).properties;
  assert.equal(tokenProperties.room_name, 'ad-test-appointment');
  assert.equal(tokenProperties.user_name, 'Patient');
  assert.equal(tokenProperties.enable_recording_ui, false);
  assert.match(tokenProperties.user_id, /^[a-f\d-]{36}$/i);
  assert.equal(calls[0].options.headers.Authorization, 'Bearer test-api-key');
});

test('Daily room URLs outside the configured domain are rejected', async () => {
  const provider = createDailyVideoProvider({
    apiKey: 'test-api-key',
    domain: 'https://aarogya-demo.daily.co',
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        name: 'ad-test-appointment',
        url: 'https://other.example/room',
      }),
    }),
  });

  await assert.rejects(
    provider.createRoom('ad-test-appointment', new Date(), new Date(Date.now() + 60_000)),
    { code: 'VIDEO_PROVIDER_ERROR' },
  );
});
