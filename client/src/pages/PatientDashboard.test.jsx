import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import i18n from '../i18n/i18n.js';
import { PatientDashboard, PatientFeaturePage } from './PatientPages.jsx';

const { markNotificationRead, useAuthMock } = vi.hoisted(() => ({
  markNotificationRead: vi.fn(),
  useAuthMock: vi.fn(),
}));

vi.mock('../hooks/useAuth.js', () => ({ useAuth: useAuthMock }));
vi.mock('../services/patientApi.js', () => ({
  patientApi: {
    getDashboard: vi.fn().mockResolvedValue({
      patient: {
        name: 'Synthetic Patient',
        patientCode: 'AD-2026-000001',
        age: 42,
        sex: 'female',
        village: 'Demo Village',
        district: 'Demo District',
        emergencyContact: { name: 'Demo Contact', phone: '9000000000' },
      },
    }),
    getAppointments: vi.fn().mockResolvedValue([]),
    getReminders: vi.fn().mockResolvedValue({ reminders: [] }),
    getNotifications: vi.fn().mockResolvedValue([]),
    getProfile: vi.fn().mockResolvedValue({ patientCode: 'AD-2026-000001' }),
    getMedicalRecords: vi.fn().mockResolvedValue([]),
    getPrescriptions: vi.fn().mockResolvedValue([]),
    getContent: vi.fn().mockResolvedValue([
      {
        _id: 'synthetic-education',
        title: 'Synthetic health education',
        body: 'General prevention guidance.',
        language: 'en',
        category: 'wellbeing',
        department: 'Cardiology',
        mediaUrl: 'https://example.test/education.mp4',
        captions: [{ language: 'te', url: 'https://example.test/education-te.vtt' }],
      },
    ]),
    getEducationProgress: vi
      .fn()
      .mockResolvedValue([{ contentId: 'synthetic-education', progressPercent: 40 }]),
    getDepartments: vi.fn().mockResolvedValue(['Cardiology']),
    uploadProfilePhoto: vi.fn(),
    markNotificationRead,
  },
}));

beforeEach(() => {
  useAuthMock.mockReturnValue({ user: { name: 'Synthetic Patient', role: 'patient' } });
  markNotificationRead.mockResolvedValue({});
});

afterEach(async () => {
  cleanup();
  await i18n.changeLanguage('en');
});

function renderDashboard() {
  return render(
    <MemoryRouter>
      <PatientDashboard />
    </MemoryRouter>,
  );
}

function renderPatientFeature(feature) {
  return render(
    <MemoryRouter>
      <PatientFeaturePage feature={feature} />
    </MemoryRouter>,
  );
}

describe('patient dashboard', () => {
  it('renders the patient welcome, quick links, and emergency number', async () => {
    renderDashboard();

    expect(
      await screen.findByRole('heading', { name: 'Welcome, Synthetic Patient' }),
    ).toBeVisible();
    expect(screen.getByRole('link', { name: /Open AI assistant/ })).toHaveAttribute(
      'href',
      '/workspace/patient/ai-doctor',
    );
    expect(
      screen
        .getAllByRole('link', { name: /Manage reminders/ })
        .some((link) => link.getAttribute('href') === '/workspace/patient/reminders'),
    ).toBe(true);
    expect(screen.getByRole('link', { name: '112' })).toHaveAttribute('href', 'tel:112');
    expect(screen.getByText('Patient code: AD-2026-000001')).toBeInTheDocument();
    expect(screen.getByText('Age: 42')).toBeInTheDocument();
    expect(screen.getByText('Village: Demo Village')).toBeInTheDocument();
    expect(screen.getByText('District: Demo District')).toBeInTheDocument();
    expect(
      screen
        .getAllByRole('link')
        .some((link) => link.getAttribute('href') === '/workspace/patient/medical-records'),
    ).toBe(true);
    expect(screen.getByText('You have no upcoming appointments.')).toBeInTheDocument();
  });

  it('keeps notification read actions connected to the existing API', async () => {
    const { patientApi } = await import('../services/patientApi.js');
    patientApi.getNotifications.mockResolvedValueOnce([
      {
        _id: 'synthetic-notification',
        title: 'Synthetic reminder',
        body: 'This is a demo notification.',
      },
    ]);

    renderDashboard();
    fireEvent.click(await screen.findByRole('button', { name: 'Mark as read' }));

    await waitFor(() =>
      expect(markNotificationRead).toHaveBeenCalledWith('synthetic-notification'),
    );
  });

  it('shows database-backed medical records and clinician-recorded prescriptions', async () => {
    const { patientApi } = await import('../services/patientApi.js');
    patientApi.getMedicalRecords.mockResolvedValueOnce([
      {
        id: 'synthetic-review',
        type: 'clinical_review',
        title: 'Follow-up',
        occurredAt: '2026-01-10T09:00:00.000Z',
        conclusion: 'Synthetic clinician conclusion',
        nextAction: 'Attend the scheduled follow-up.',
      },
    ]);
    patientApi.getPrescriptions.mockResolvedValueOnce([
      {
        _id: 'synthetic-prescription',
        issuedAt: '2026-01-10T09:00:00.000Z',
        clinicianName: 'Demo clinician',
        items: [{ name: 'Demo entry', instructions: 'As recorded by the clinician' }],
      },
    ]);

    const records = renderPatientFeature('medical-records');
    expect(await screen.findByText('Synthetic clinician conclusion')).toBeInTheDocument();
    records.unmount();

    renderPatientFeature('prescriptions');
    expect(await screen.findByText('As recorded by the clinician')).toBeInTheDocument();
    expect(screen.getByText(/Only prescriptions recorded by a clinician/)).toBeInTheDocument();
  });

  it('filters published education by language and department and renders captions and saved progress', async () => {
    const { patientApi } = await import('../services/patientApi.js');
    const { container } = renderPatientFeature('content');

    expect(await screen.findByText('Synthetic health education')).toBeInTheDocument();
    expect(screen.getByRole('slider')).toHaveValue('40');
    expect(
      container.querySelector('track[src="https://example.test/education-te.vtt"]'),
    ).toHaveAttribute('srclang', 'te');

    fireEvent.change(screen.getAllByRole('combobox')[0], { target: { value: 'te' } });
    await waitFor(() =>
      expect(patientApi.getContent).toHaveBeenLastCalledWith('te', undefined, ''),
    );

    fireEvent.change(screen.getAllByRole('combobox')[1], {
      target: { value: 'wellbeing' },
    });
    await waitFor(() =>
      expect(patientApi.getContent).toHaveBeenLastCalledWith('te', 'wellbeing', ''),
    );

    fireEvent.change(screen.getAllByRole('combobox')[2], {
      target: { value: 'Cardiology' },
    });
    await waitFor(() =>
      expect(patientApi.getContent).toHaveBeenLastCalledWith('te', 'wellbeing', 'Cardiology'),
    );
  });

  it('uploads the selected profile photo and displays the returned private image URL', async () => {
    const { patientApi } = await import('../services/patientApi.js');
    patientApi.uploadProfilePhoto.mockResolvedValueOnce({
      patientCode: 'AD-2026-000001',
      name: 'Synthetic Patient',
      profilePhotoUrl: '/api/v1/patients/synthetic/profile/photo?token=short-lived',
    });
    const file = new File(['synthetic image bytes'], 'profile.png', { type: 'image/png' });
    renderPatientFeature('profile');

    fireEvent.change(await screen.findByLabelText('Upload profile photo'), {
      target: { files: [file] },
    });

    await waitFor(() => expect(patientApi.uploadProfilePhoto).toHaveBeenCalledWith(file));
    expect(await screen.findByRole('img', { name: 'Profile photo' })).toHaveAttribute(
      'src',
      '/api/v1/patients/synthetic/profile/photo?token=short-lived',
    );
  });
});
