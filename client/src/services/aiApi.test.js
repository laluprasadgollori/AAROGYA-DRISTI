import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('./apiClient.js', () => ({
  apiClient: { get: vi.fn(), post: vi.fn() },
}));

import { apiClient } from './apiClient.js';
import { aiApi } from './aiApi.js';

afterEach(() => vi.clearAllMocks());

describe('AI Doctor conversation APIs', () => {
  it('sends a text conversation to the configured AI chat endpoint', async () => {
    apiClient.post.mockResolvedValueOnce({
      data: { sessionId: 'session-id', reply: 'How long have you had these symptoms?' },
    });
    const onText = vi.fn();

    await expect(aiApi.chat('session-id', 'I have a headache and fever.', onText)).resolves.toBe(
      'How long have you had these symptoms?',
    );

    expect(apiClient.post).toHaveBeenCalledWith('/ai-doctor/chat', {
      sessionId: 'session-id',
      message: 'I have a headache and fever.',
    });
    expect(onText).toHaveBeenCalledWith('How long have you had these symptoms?');
  });

  it('sends recorded voice to the voice conversation endpoint and returns transcript plus reply', async () => {
    const audio = new Blob(['synthetic audio'], { type: 'audio/webm' });
    const result = {
      sessionId: 'session-id',
      transcript: 'I have a headache and fever.',
      reply: 'How long have you had these symptoms?',
    };
    apiClient.post.mockResolvedValueOnce({ data: result });

    await expect(aiApi.voice('session-id', audio)).resolves.toEqual(result);

    expect(apiClient.post).toHaveBeenCalledWith(
      '/ai-doctor/voice',
      audio,
      expect.objectContaining({
        params: { sessionId: 'session-id' },
        headers: { 'Content-Type': 'audio/webm' },
      }),
    );
  });

  it('preserves network failures so the explicitly labeled offline experience can be used', async () => {
    const networkError = Object.assign(new Error('Network unavailable'), { code: 'ERR_NETWORK' });
    apiClient.post.mockRejectedValueOnce(networkError);

    await expect(aiApi.chat('session-id', 'I have a headache.', vi.fn())).rejects.toBe(
      networkError,
    );
  });
});
