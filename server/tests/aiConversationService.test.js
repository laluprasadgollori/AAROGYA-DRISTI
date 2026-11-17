import test from 'node:test';
import assert from 'node:assert/strict';
import { env } from '../src/config/env.js';
import { generateAiReply } from '../src/services/aiConversationService.js';

test('text conversation sends patient turns to the configured AI provider', async () => {
  const originalFetch = globalThis.fetch;
  const originalConfig = {
    AI_API_KEY: env.AI_API_KEY,
    AI_API_URL: env.AI_API_URL,
    AI_MODEL: env.AI_MODEL,
  };
  let request;
  env.AI_API_KEY = 'test-secret';
  env.AI_API_URL = 'https://ai.example.test/v1/chat/completions';
  env.AI_MODEL = 'test-model';
  globalThis.fetch = async (url, options) => {
    request = { url: String(url), options };
    return new Response(
      JSON.stringify({
        choices: [{ message: { content: 'How long have you had these symptoms?' } }],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  };

  try {
    const reply = await generateAiReply({
      turns: [{ role: 'user', content: 'I have a headache and fever.' }],
      structuredState: { symptoms: ['headache', 'fever'] },
      language: 'en',
      config: {
        provider: 'openai_compatible',
        modelName: 'test-model',
        safetyText: 'No diagnosis.',
      },
    });

    assert.equal(reply, 'How long have you had these symptoms?');
    assert.equal(request.url, env.AI_API_URL);
    assert.equal(request.options.headers.Authorization, 'Bearer test-secret');
    const payload = JSON.parse(request.options.body);
    assert.equal(payload.model, 'test-model');
    assert.equal(payload.messages.at(-1).content, 'I have a headache and fever.');
  } finally {
    globalThis.fetch = originalFetch;
    Object.assign(env, originalConfig);
  }
});

test('text conversation reports missing service credentials instead of returning a fallback', async () => {
  const originalConfig = { AI_API_KEY: env.AI_API_KEY, AI_API_URL: env.AI_API_URL };
  env.AI_API_KEY = undefined;
  env.AI_API_URL = undefined;

  try {
    await assert.rejects(
      generateAiReply({
        turns: [{ role: 'user', content: 'I have a headache and fever.' }],
        structuredState: {},
        language: 'en',
        config: {
          provider: 'openai_compatible',
          modelName: 'test-model',
          safetyText: 'No diagnosis.',
        },
      }),
      (error) => error.statusCode === 503 && error.code === 'AI_SERVICE_UNAVAILABLE',
    );
  } finally {
    Object.assign(env, originalConfig);
  }
});
