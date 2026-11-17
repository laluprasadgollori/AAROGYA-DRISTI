import { describe, expect, it, vi } from 'vitest';
import { friendlyAuthError } from './authErrors.js';

describe('friendlyAuthError', () => {
  const t = vi.fn((key) => key);

  it('distinguishes unreachable API and server failures from generic errors', () => {
    expect(friendlyAuthError(new Error('Network Error'), t)).toBe('errors.network');
    expect(friendlyAuthError({ response: { status: 503 } }, t)).toBe('errors.server');
  });
});
