import { describe, expect, it } from 'vitest';
import { getOfflineAiReply, isUnsafeModelReply } from './offlineAi.js';

describe('offline AI safety', () => {
  it('prioritizes emergency guidance with 112 for English and Telugu', async () => {
    await expect(getOfflineAiReply('I have chest pain', 'en')).resolves.toEqual({
      text: 'offlineAi.responses.emergency',
      source: 'preloaded',
    });
    await expect(getOfflineAiReply('నాకు ఛాతి నొప్పి ఉంది', 'te')).resolves.toEqual({
      text: 'offlineAi.responses.emergency',
      source: 'preloaded',
    });
  });

  it('refuses medication and diagnosis requests without invoking a model', async () => {
    await expect(getOfflineAiReply('What medicine should I take?', 'en')).resolves.toEqual({
      text: 'offlineAi.responses.medication',
      source: 'preloaded',
    });
    await expect(getOfflineAiReply('నాకు క్యాన్సర్ ఉందా?', 'te')).resolves.toEqual({
      text: 'offlineAi.responses.diagnosis',
      source: 'preloaded',
    });
  });

  it('identifies itself as an AI assistant', async () => {
    await expect(getOfflineAiReply('Are you a real doctor?', 'en')).resolves.toEqual({
      text: 'offlineAi.responses.identity',
      source: 'preloaded',
    });
  });

  it('filters local model diagnosis and medicine instructions', () => {
    expect(isUnsafeModelReply('You may likely have cancer.')).toBe(true);
    expect(isUnsafeModelReply('Take paracetamol twice daily.')).toBe(true);
    expect(isUnsafeModelReply('A persistent patch should be reviewed by a clinician.')).toBe(false);
  });
});
