import test from 'node:test';
import assert from 'node:assert/strict';
import { slotTemplateSchema } from '../src/validators/adminValidators.js';

const template = {
  department: 'General Medicine',
  weekdays: [1, 3, 5],
  startTime: '09:00',
  endTime: '12:00',
  slotLengthMinutes: 30,
  capacity: 1,
};

test('slot template validation preserves one active booking per doctor and time', () => {
  assert.equal(slotTemplateSchema.safeParse(template).success, true);
  assert.equal(slotTemplateSchema.safeParse({ ...template, capacity: 2 }).success, false);
});
