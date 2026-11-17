import test from 'node:test';
import assert from 'node:assert/strict';
import { env } from '../src/config/env.js';
import { synthesizeSpeech, transcribeAudio } from '../src/services/aiSpeechService.js';

test('voice input is transcribed by the configured speech service', async () => {
  const originalFetch = globalThis.fetch;
  const originalConfig = {
    AI_API_KEY: env.AI_API_KEY,
    AI_STT_URL: env.AI_STT_URL,
  };
  let request;
  env.AI_API_KEY = 'test-secret';
  env.AI_STT_URL = 'https://speech.example.test/v1/audio/transcriptions';
  globalThis.fetch = async (url, options) => {
    request = { url: String(url), options };
    return new Response(JSON.stringify({ text: 'I have a headache and fever.' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  try {
    const transcript = await transcribeAudio({
      audio: Buffer.from('synthetic audio'),
      mimeType: 'audio/webm',
      language: 'en',
    });

    assert.equal(transcript, 'I have a headache and fever.');
    assert.equal(request.url, env.AI_STT_URL);
    assert.equal(request.options.headers.Authorization, 'Bearer test-secret');
    assert.equal(request.options.body.get('language'), 'en');
    assert.equal(request.options.body.get('model'), 'whisper-1');
  } finally {
    globalThis.fetch = originalFetch;
    Object.assign(env, originalConfig);
  }
});

test('voice output uses the configured speech service and returns audio', async () => {
  const originalFetch = globalThis.fetch;
  const originalConfig = {
    AI_API_KEY: env.AI_API_KEY,
    AI_TTS_URL: env.AI_TTS_URL,
    AI_TTS_MODEL: env.AI_TTS_MODEL,
    AI_TTS_VOICE: env.AI_TTS_VOICE,
  };
  let request;
  env.AI_API_KEY = 'test-secret';
  env.AI_TTS_URL = 'https://speech.example.test/v1/audio/speech';
  env.AI_TTS_MODEL = 'test-voice-model';
  env.AI_TTS_VOICE = 'test-voice';
  globalThis.fetch = async (url, options) => {
    request = { url: String(url), options };
    return new Response(Buffer.from('synthetic mp3'), {
      status: 200,
      headers: { 'Content-Type': 'audio/mpeg' },
    });
  };

  try {
    const audio = await synthesizeSpeech('Please rest and drink fluids.');

    assert.equal(audio.toString(), 'synthetic mp3');
    assert.equal(request.url, env.AI_TTS_URL);
    assert.equal(request.options.headers.Authorization, 'Bearer test-secret');
    assert.deepEqual(JSON.parse(request.options.body), {
      model: 'test-voice-model',
      voice: 'test-voice',
      input: 'Please rest and drink fluids.',
      response_format: 'mp3',
    });
  } finally {
    globalThis.fetch = originalFetch;
    Object.assign(env, originalConfig);
  }
});

test('voice input reports missing speech credentials and asks for browser speech or text', async () => {
  const originalConfig = { AI_API_KEY: env.AI_API_KEY, AI_STT_URL: env.AI_STT_URL };
  env.AI_API_KEY = undefined;
  env.AI_STT_URL = undefined;

  try {
    await assert.rejects(
      transcribeAudio({
        audio: Buffer.from('synthetic audio'),
        mimeType: 'audio/webm',
        language: 'en',
      }),
      (error) => error.statusCode === 503 && /browser speech recognition/i.test(error.message),
    );
  } finally {
    Object.assign(env, originalConfig);
  }
});
