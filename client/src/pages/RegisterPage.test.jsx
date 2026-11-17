import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import i18n from '../i18n/i18n.js';
import { RegisterPage } from './RegisterPage.jsx';

const { post } = vi.hoisted(() => ({ post: vi.fn() }));
vi.mock('../services/apiClient.js', () => ({ apiClient: { post, get: vi.fn() } }));
vi.mock('../hooks/useConnectivity.js', () => ({
  useConnectivity: () => ({ isOnline: true }),
}));
vi.mock('../services/offlineDatabase.js', () => ({ queueOfflineOperation: vi.fn() }));

afterEach(async () => {
  cleanup();
  vi.clearAllMocks();
  await i18n.changeLanguage('en');
});

describe('registration QR codes', () => {
  it('shows backend validation details on the matching registration field', async () => {
    post.mockRejectedValueOnce({
      response: {
        data: {
          error: {
            code: 'VALIDATION_ERROR',
            details: [{ field: 'emergencyContact.phone', message: 'Enter a valid phone number.' }],
          },
        },
      },
    });

    render(
      <MemoryRouter>
        <RegisterPage />
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'Bala' } });
    fireEvent.change(screen.getByLabelText('Email address'), {
      target: { value: 'bala@example.com' },
    });
    fireEvent.change(screen.getByLabelText('Phone number'), {
      target: { value: '7012345678' },
    });
    fireEvent.change(screen.getByLabelText('Password'), {
      target: { value: 'StrongPass!234' },
    });
    fireEvent.change(screen.getByLabelText('Confirm password'), {
      target: { value: 'StrongPass!234' },
    });
    fireEvent.change(screen.getByLabelText('Sex'), { target: { value: 'male' } });
    fireEvent.change(screen.getByLabelText('Age'), { target: { value: '24' } });
    fireEvent.change(screen.getByLabelText('Village'), { target: { value: 'Koyuru' } });
    fireEvent.change(screen.getByLabelText('Contact name'), {
      target: { value: 'Emergency contact' },
    });
    fireEvent.change(screen.getByLabelText('Contact phone'), {
      target: { value: 'not-a-phone' },
    });
    fireEvent.change(screen.getByLabelText('Relationship'), {
      target: { value: 'Parent' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByText('Enter a valid phone number.')).toBeInTheDocument();
    expect(post).toHaveBeenCalledWith(
      '/auth/register',
      expect.objectContaining({
        emergencyContact: {
          name: 'Emergency contact',
          phone: 'not-a-phone',
          relationship: 'Parent',
        },
      }),
    );
  });

  it('requests a one-time QR code and displays the returned backend URL', async () => {
    const qr = {
      purpose: 'registration',
      qrCodeDataUrl: 'data:image/png;base64,synthetic-qr',
      url: 'http://localhost:5173/register?qr=synthetic-token',
      expiresAt: '2026-11-13T16:30:00.000Z',
    };
    post.mockResolvedValueOnce({ data: qr });

    render(
      <MemoryRouter>
        <RegisterPage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: i18n.t('auth.generateRegistrationQr') }));

    expect(await screen.findByRole('img', { name: i18n.t('auth.registrationQrAlt') })).toHaveAttribute(
      'src',
      qr.qrCodeDataUrl,
    );
    expect(post).toHaveBeenCalledWith('/qr/generate', { purpose: 'registration' });
    expect(screen.getByRole('link', { name: i18n.t('auth.openRegistrationQrLink') })).toHaveAttribute(
      'href',
      qr.url,
    );
  });
});
