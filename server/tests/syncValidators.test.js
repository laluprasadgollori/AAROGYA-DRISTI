import test from 'node:test';
import assert from 'node:assert/strict';
import { syncBatchSchema } from '../src/validators/syncValidators.js';

const operation = {
  clientOpId: '4a04b35e-0b18-49cc-a2c2-a47c71d14a83',
  type: 'learning_progress',
  payload: { contentId: '507f1f77bcf86cd799439011', progressPercent: 40 },
  createdAt: new Date().toISOString(),
};

test('sync batches accept a well-formed operation', () => {
  assert.equal(syncBatchSchema.safeParse({ operations: [operation] }).success, true);
});

test('sync batches reject duplicate operation IDs', () => {
  const result = syncBatchSchema.safeParse({
    operations: [operation, { ...operation, type: 'appointment_request' }],
  });

  assert.equal(result.success, false);
  assert.ok(result.error.issues.some((issue) => issue.path.includes('clientOpId')));
});

test('sync batches reject unsupported operation types', () => {
  const result = syncBatchSchema.safeParse({
    operations: [{ ...operation, type: 'delete_patient' }],
  });

  assert.equal(result.success, false);
});
