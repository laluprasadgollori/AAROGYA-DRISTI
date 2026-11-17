import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateReferralPriorityRules } from '../src/services/referralService.js';
import { createReferralSchema } from '../src/validators/doctorValidators.js';

test('priority suggestions recognize a persistent lesion with bleeding or swallowing difficulty', () => {
  const urgent = evaluateReferralPriorityRules({
    findings: { ulcer: { present: true, durationDays: 15 }, bleeding: { present: true } },
  });
  const swallowing = evaluateReferralPriorityRules({
    symptoms: {
      whitePatch: { present: true, durationDays: 21 },
      swallowingDifficulty: { present: true },
    },
  });
  assert.equal(urgent.suggestedPriority, 'urgent');
  assert.equal(urgent.isDiagnosis, false);
  assert.equal(swallowing.suggestedPriority, 'urgent');
});

test('priority suggestions reserve specialist for persistent lesions and ignore other symptoms as lesions', () => {
  assert.equal(
    evaluateReferralPriorityRules({
      findings: { visibleGrowth: { present: true, durationDays: 15 } },
    }).suggestedPriority,
    'specialist',
  );
  assert.equal(
    evaluateReferralPriorityRules({
      findings: { pain: { present: true, durationDays: 30 }, bleeding: { present: true } },
    }).suggestedPriority,
    'routine',
  );
});

test('omitted referral priority remains omitted so the rule suggestion supplies the default', () => {
  const parsed = createReferralSchema.parse({
    patientId: '507f1f77bcf86cd799439011',
    specialty: 'Oral medicine',
    reason: 'Request an in-person specialist review.',
  });
  assert.equal(parsed.priority, undefined);
});
