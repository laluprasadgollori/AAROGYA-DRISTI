import test from 'node:test';
import assert from 'node:assert/strict';
import { appointmentIntervalsOverlap } from '../src/services/appointmentSlots.js';

test('appointment intervals detect partial and contained overlaps but allow adjacent slots', () => {
  const start = new Date('2026-11-12T03:30:00.000Z');
  const end = new Date('2026-11-12T04:00:00.000Z');

  assert.equal(
    appointmentIntervalsOverlap(
      start,
      end,
      new Date('2026-11-12T03:45:00.000Z'),
      new Date('2026-11-12T04:15:00.000Z'),
    ),
    true,
  );
  assert.equal(
    appointmentIntervalsOverlap(
      start,
      end,
      new Date('2026-11-12T03:35:00.000Z'),
      new Date('2026-11-12T03:40:00.000Z'),
    ),
    true,
  );
  assert.equal(
    appointmentIntervalsOverlap(start, end, end, new Date('2026-11-12T04:30:00.000Z')),
    false,
  );
});
