import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import i18n from '../i18n/i18n.js';
import { doctorApi } from '../services/doctorApi.js';
import { DoctorDashboardPage } from './DoctorDashboardPage.jsx';
import { DoctorPatientsPage } from './DoctorPatientsPage.jsx';

vi.mock('../services/doctorApi.js', () => ({
  doctorApi: {
    getDashboard: vi.fn(),
    getPatients: vi.fn(),
    requestPatientAccess: vi.fn(),
  },
}));

afterEach(async () => {
  cleanup();
  vi.clearAllMocks();
  await i18n.changeLanguage('en');
});

function renderPage(page) {
  return render(<MemoryRouter>{page}</MemoryRouter>);
}

describe('doctor workspace', () => {
  it('renders the database-backed doctor profile and overview metrics', async () => {
    doctorApi.getDashboard.mockResolvedValueOnce({
      doctor: {
        doctorId: 'DEMO-DOCTOR-01',
        name: 'Synthetic Doctor',
        qualification: 'MBBS (demo)',
        specialization: ['Primary care'],
        hospitalName: 'Synthetic Hospital',
        department: 'General Medicine',
        experienceYears: 5,
        availability: [],
      },
      overview: {
        assignedPatients: 2,
        appointmentRequests: 1,
        confirmedAppointments: 3,
        consultationHistory: 4,
        prescriptions: 1,
        unreadNotifications: 2,
      },
    });

    renderPage(<DoctorDashboardPage />);

    expect(await screen.findByRole('heading', { name: 'Synthetic Doctor' })).toBeVisible();
    expect(screen.getByText('DEMO-DOCTOR-01')).toBeInTheDocument();
    expect(screen.getByText('Synthetic Hospital')).toBeInTheDocument();
    expect(screen.getByText('General Medicine')).toBeInTheDocument();
    expect(screen.getByText(/Patient records remain blocked until the patient approves access/)).toBeInTheDocument();
  });

  it('submits a scoped access request without fetching clinical data', async () => {
    doctorApi.getPatients.mockResolvedValueOnce([
      {
        id: 'synthetic-patient-id',
        name: 'Synthetic Patient',
        patientCode: 'AD-2026-910001',
        village: 'Demo Village',
        access: [],
      },
    ]);
    doctorApi.requestPatientAccess.mockResolvedValueOnce({
      requestId: 'request-id',
      status: 'pending',
      scope: 'clinical_case',
    });

    renderPage(<DoctorPatientsPage />);
    expect(await screen.findByText('Synthetic Patient')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Purpose (explain why this information is needed)'), {
      target: { value: 'Review the assigned care record for follow-up planning.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Request patient approval' }));

    await waitFor(() =>
      expect(doctorApi.requestPatientAccess).toHaveBeenCalledWith({
        patientId: 'synthetic-patient-id',
        scope: 'clinical_case',
        purpose: 'Review the assigned care record for follow-up planning.',
        language: 'en',
      }),
    );
    expect(await screen.findByText(/Patient records remain blocked until they decide/)).toBeInTheDocument();
  });
});
