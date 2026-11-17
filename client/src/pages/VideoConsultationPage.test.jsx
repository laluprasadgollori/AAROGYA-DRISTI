import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import i18n from '../i18n/i18n.js';
import { VideoConsultationPage } from './VideoConsultationPage.jsx';

const { joinAppointment, useAuthMock, usePatientLoadMock } = vi.hoisted(() => ({
  joinAppointment: vi.fn(),
  useAuthMock: vi.fn(),
  usePatientLoadMock: vi.fn(),
}));

vi.mock('../hooks/useAuth.js', () => ({ useAuth: useAuthMock }));
vi.mock('../hooks/usePatientLoad.js', () => ({ usePatientLoad: usePatientLoadMock }));
vi.mock('../services/videoApi.js', () => ({
  videoApi: {
    getAppointment: vi.fn(),
    joinAppointment,
    leaveAppointment: vi.fn(),
    endAppointment: vi.fn(),
    saveNotes: vi.fn(),
  },
}));

afterEach(async () => {
  cleanup();
  vi.clearAllMocks();
  await i18n.changeLanguage('en');
});

describe('video consultation device preview', () => {
  it('previews the camera locally without creating a server video session', async () => {
    const track = { stop: vi.fn() };
    const stream = {
      getTracks: () => [track],
      getVideoTracks: () => [track],
    };
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: vi.fn().mockResolvedValue(stream) },
    });
    useAuthMock.mockReturnValue({ user: { role: 'patient' } });
    usePatientLoadMock.mockReturnValue({
      data: {
        appointment: {
          startsAt: new Date().toISOString(),
          status: 'scheduled',
          canJoin: true,
          visitEnded: false,
        },
        participantRole: 'patient',
        providerAvailable: true,
      },
      isLoading: false,
      error: false,
      reload: vi.fn(),
    });

    render(
      <MemoryRouter initialEntries={['/video/appointments/synthetic-appointment']}>
        <Routes>
          <Route path="/video/appointments/:id" element={<VideoConsultationPage />} />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: i18n.t('video.checkDevices') }));

    expect(await screen.findByText(i18n.t('video.localPreviewOnly'))).toBeInTheDocument();
    await waitFor(() => expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledOnce());
    expect(joinAppointment).not.toHaveBeenCalled();
  });
});
