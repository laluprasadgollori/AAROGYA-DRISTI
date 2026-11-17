import { env } from '../config/env.js';
import { HttpError } from '../utils/httpError.js';

const disclaimers = {
  en: 'Informational only. This is not a diagnosis. Please discuss report questions with a qualified clinician.',
  te: 'ఇది సమాచార ప్రయోజనాల కోసం మాత్రమే; వైద్య నిర్ధారణ కాదు. నివేదిక గురించి అర్హత కలిగిన వైద్య నిపుణుడితో చర్చించండి.',
};

export async function explainReportTerms(terms, language) {
  if (!env.AI_API_KEY || !env.AI_API_URL) {
    throw new HttpError(
      503,
      'Report explanations are unavailable because the AI service is not configured. Contact support or ask your clinician.',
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

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.AI_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: env.AI_MODEL,
        temperature: 0.2,
        messages: [
          {
            role: 'system',
            content:
              'Explain only the user-supplied medical report terms in plain, neutral language. Do not diagnose, assess cancer, prescribe, or infer what the report means for a specific patient. Say that a clinician should explain patient-specific findings. Return a short explanation, not a diagnosis.',
          },
          {
            role: 'user',
            content: JSON.stringify({ terms, language }),
          },
        ],
      }),
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new HttpError(
        502,
        'The explanation service could not answer. Try again later or ask your clinician.',
        'AI_REQUEST_FAILED',
      );
    }
    const data = await response.json();
    const explanation = data.choices?.[0]?.message?.content;
    if (typeof explanation !== 'string' || !explanation.trim()) {
      throw new HttpError(
        502,
        'The explanation service returned no usable text. Try again later.',
        'AI_RESPONSE_INVALID',
      );
    }
    return { explanation: explanation.trim(), disclaimer: disclaimers[language] };
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(
      502,
      'The explanation service could not be reached. Check your connection or ask your clinician.',
      'AI_REQUEST_FAILED',
    );
  } finally {
    clearTimeout(timeout);
  }
}
