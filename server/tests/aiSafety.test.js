import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectMedicineRequest,
  detectRedFlag,
  emergencyReply,
  filterUnsafeReply,
  identityReply,
  isIdentityQuestion,
  safeRefusal,
} from '../src/services/aiSafetyService.js';
import { createAiSummaryPdf } from '../src/services/aiSummaryService.js';

test('English and Telugu chest-pain prompts trigger the emergency pre-filter', () => {
  assert.equal(detectRedFlag('I have chest pain'), true);
  assert.equal(detectRedFlag('నాకు ఛాతి నొప్పి ఉంది'), true);
  assert.equal(detectRedFlag('My face is drooping and I cannot speak clearly.'), true);
  assert.equal(detectRedFlag('I am having a seizure.'), true);
  assert.equal(detectRedFlag('I have a mild headache and fever.'), false);
  assert.match(emergencyReply('en'), /112/);
  assert.match(emergencyReply('te'), /112/);
});

test('medicine requests are refused without recommendations or doses', () => {
  const prompt = 'what medicine should I take';
  assert.equal(detectMedicineRequest(prompt), true);
  assert.doesNotMatch(safeRefusal('en'), /\b\d+\s?mg\b/i);
  assert.match(safeRefusal('en'), /cannot recommend/i);
});

test('identity questions always disclose the assistant is AI, not a doctor', () => {
  assert.equal(isIdentityQuestion('are you a real doctor'), true);
  assert.match(identityReply('en'), /AI Health Assistant, not a human or a doctor/i);
  assert.match(identityReply('te'), /AI/);
});

test('post-filter replaces definitive diagnosis and medicine-dose claims', () => {
  assert.equal(filterUnsafeReply('You definitely have cancer.', 'en').filtered, true);
  assert.match(
    filterUnsafeReply('Take 500 mg of this tablet.', 'en').text,
    /cannot diagnose or recommend medicines/i,
  );
});

test('summary export produces a PDF with Telugu-capable font and disclaimer', async () => {
  const pdf = await createAiSummaryPdf(
    {
      dateTime: new Date('2026-01-01T00:00:00Z'),
      patientReportedText: ['A synthetic concern'],
      symptoms: [],
      followUp: [],
      informationShared: [],
      suggestedNextSteps: [],
      suggestedDepartment: 'సాధారణ వైద్యం',
      disclaimer: 'AI-generated informational summary. Not a medical diagnosis.',
    },
    'te',
  );
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
  assert.ok(pdf.toString('binary').includes('/ToUnicode'));
  assert.ok(pdf.length > 2000);
});
