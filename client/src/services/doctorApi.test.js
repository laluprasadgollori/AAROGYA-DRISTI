import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from './apiClient.js';
import { doctorApi } from './doctorApi.js';

vi.mock('./apiClient.js', () => ({
  apiClient: {
    post: vi.fn(),
  },
}));

afterEach(() => vi.resetAllMocks());

describe('doctor prescription API', () => {
  it('creates a prescription through the patient-consent-protected endpoint', async () => {
    const prescription = { _id: 'prescription-id' };
    const values = {
      patientId: '507f1f77bcf86cd799439011',
      items: [{ name: 'Clinician-prescribed medicine', instructions: 'As directed' }],
    };
    apiClient.post.mockResolvedValueOnce({ data: { prescription } });

    await expect(doctorApi.createPrescription(values)).resolves.toEqual(prescription);
    expect(apiClient.post).toHaveBeenCalledWith('/prescriptions', values);
  });
});
