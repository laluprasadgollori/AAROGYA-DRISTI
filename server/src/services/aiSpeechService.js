import { env } from '../config/env.js';
import { HttpError } from '../utils/httpError.js';

const audioTypes = new Set(['audio/webm', 'audio/ogg', 'audio/mp4']);

function assertSecureSpeechEndpoint(value, name) {
  let endpoint;
  try {
    endpoint = new URL(value);
  } catch {
    throw new HttpError(
      503,
      `${name} is not configured correctly. Contact support.`,
      'AI_SPEECH_UNAVAILABLE',
    );
  }
  if (endpoint.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(endpoint.hostname)) {
    throw new HttpError(503, `${name} must use HTTPS. Contact support.`, 'AI_SPEECH_UNAVAILABLE');
  }
  return endpoint;
}

async function postToSpeechProvider(endpoint, requestBody, contentType) {
  if (!env.AI_API_KEY) {
    throw new HttpError(
      503,
      'Cloud speech is not configured. Use browser speech recognition or type your message.',
      'AI_SPEECH_UNAVAILABLE',
    );
  }
  const abortController = new AbortController();
  const timeout = setTimeout(() => abortController.abort(), 20000);
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.AI_API_KEY}`,
        ...(contentType ? { 'Content-Type': contentType } : {}),
      },
      body: requestBody,
      signal: abortController.signal,
    });
    if (!response.ok) {
      throw new HttpError(
        502,
        'The speech service could not respond. Use browser speech or type your message.',
        'AI_SPEECH_FAILED',
      );
    }
    return response;
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(
      502,
      'The speech service could not be reached. Use browser speech or type your message.',
      'AI_SPEECH_FAILED',
    );
  } finally {
    clearTimeout(timeout);
  }
}

export async function transcribeAudio({ audio, mimeType, language }) {
  if (!Buffer.isBuffer(audio) || !audio.length || !audioTypes.has(mimeType)) {
    throw new HttpError(
      415,
      'Record audio as WebM, Ogg, or MP4 and try again.',
      'UNSUPPORTED_AUDIO_TYPE',
    );
  }
  if (!env.AI_STT_URL || !env.AI_API_KEY) {
    throw new HttpError(
      503,
      'Cloud speech recognition is not configured. Use browser speech recognition or type your message.',
      'AI_SPEECH_UNAVAILABLE',
    );
  }
  const endpoint = assertSecureSpeechEndpoint(env.AI_STT_URL, 'AI_STT_URL');
  const form = new FormData();
  form.append('file', new Blob([audio], { type: mimeType }), `speech.${mimeType.split('/')[1]}`);
  form.append('model', 'whisper-1');
  form.append('language', language);
  const response = await postToSpeechProvider(endpoint, form);
  let data;
  try {
    data = await response.json();
  } catch {
    throw new HttpError(
      502,
      'The speech service returned an invalid transcript. Type your message instead.',
      'AI_TRANSCRIPT_INVALID',
    );
  }
  if (typeof data.text !== 'string' || !data.text.trim()) {
    throw new HttpError(
      502,
      'The speech service returned no transcript. Type your message instead.',
      'AI_TRANSCRIPT_INVALID',
    );
  }
  return data.text.trim();
}

export async function synthesizeSpeech(text) {
  if (!env.AI_TTS_URL || !env.AI_API_KEY) {
    throw new HttpError(
      503,
      'Cloud voice is not configured. Browser voice can still be used.',
      'AI_SPEECH_UNAVAILABLE',
    );
  }
  const endpoint = assertSecureSpeechEndpoint(env.AI_TTS_URL, 'AI_TTS_URL');
  const response = await postToSpeechProvider(
    endpoint,
    JSON.stringify({
      model: env.AI_TTS_MODEL,
      voice: env.AI_TTS_VOICE,
      input: text,
      response_format: 'mp3',
    }),
    'application/json',
  );
  const contentType = response.headers.get('content-type');
  if (contentType && !contentType.toLowerCase().startsWith('audio/')) {
    throw new HttpError(
      502,
      'The voice service returned invalid audio. Try browser voice.',
      'AI_AUDIO_INVALID',
    );
  }
  const audio = Buffer.from(await response.arrayBuffer());
  if (!audio.length || audio.length > 15 * 1024 * 1024) {
    throw new HttpError(
      502,
      'The voice service returned invalid audio. Try browser voice.',
      'AI_AUDIO_INVALID',
    );
  }
  return audio;
}
