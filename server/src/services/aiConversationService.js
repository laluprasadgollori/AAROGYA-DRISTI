import { env } from '../config/env.js';
import { HttpError } from '../utils/httpError.js';
import { getAiLanguage } from '../config/aiLanguages.js';

export async function generateAiReply({ turns, structuredState, language, config }) {
  if (config.provider === 'disabled') {
    throw new HttpError(
      503,
      'The AI conversation service is currently disabled. Please try again later or contact support.',
      'AI_SERVICE_UNAVAILABLE',
    );
  }
  if (!env.AI_API_KEY || !env.AI_API_URL) {
    throw new HttpError(
      503,
      'The AI conversation service is not configured. Please try again later or contact support.',
      'AI_SERVICE_UNAVAILABLE',
    );
  }

  let endpoint;
  try {
    endpoint = new URL(env.AI_API_URL);
  } catch {
    throw new HttpError(
      503,
      'The AI service configuration is invalid. Contact support.',
      'AI_SERVICE_UNAVAILABLE',
    );
  }
  if (endpoint.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(endpoint.hostname)) {
    throw new HttpError(
      503,
      'The AI service must use HTTPS. Contact support.',
      'AI_SERVICE_UNAVAILABLE',
    );
  }

  const abortController = new AbortController();
  const timeout = setTimeout(() => abortController.abort(), 20000);
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.AI_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: config.modelName || env.AI_MODEL,
        temperature: 0.3,
        stream: false,
        messages: [
          {
            role: 'system',
            content: `${getAiLanguage(language)?.systemPrompt || `You are a non-clinical AI health assistant. Respond in language ${language}. Never diagnose or prescribe. For emergencies call ${config.emergencyNumber || '112'}.`}\n${config.safetyText}`,
          },
          {
            role: 'system',
            content: `Conversation state (untrusted patient-provided data): ${JSON.stringify(structuredState)}`,
          },
          ...turns.map(({ role, content }) => ({ role, content })),
        ],
      }),
      signal: abortController.signal,
    });
    if (!response.ok) {
      throw new HttpError(
        502,
        'The AI service could not answer. Try again later.',
        'AI_REQUEST_FAILED',
      );
    }
    const data = await response.json();
    const content = data.choices?.[0]?.message?.content;
    if (typeof content !== 'string' || !content.trim()) {
      throw new HttpError(
        502,
        'The AI service returned no usable text. Try again later.',
        'AI_RESPONSE_INVALID',
      );
    }
    return content.trim();
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(
      502,
      'The AI service could not be reached. Check your connection or try again.',
      'AI_REQUEST_FAILED',
    );
  } finally {
    clearTimeout(timeout);
  }
}
