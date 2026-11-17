import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '../i18n/i18n.js';
import { PatientFeaturePage } from './PatientPages.jsx';

const { patientApiMocks } = vi.hoisted(() => ({
  patientApiMocks: {
    searchHospitals: vi.fn(),
    getNearbyHospitals: vi.fn(),
    getHospitalDirections: vi.fn(),
    getLocationHospital: vi.fn(),
  },
}));

vi.mock('../services/patientApi.js', () => ({ patientApi: patientApiMocks }));

beforeEach(async () => {
  await i18n.changeLanguage('en');
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
  delete navigator.geolocation;
});

describe('patient hospital finder', () => {
  it('handles denied location access and still supports PIN search with filters', async () => {
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: vi.fn((success, error) => error({ code: 1 })),
      },
    });
    patientApiMocks.searchHospitals.mockResolvedValueOnce({
      hospitals: [
        {
          id: 'ChIJsyntheticPlaceId',
          placeId: 'ChIJsyntheticPlaceId',
          name: 'Verified Google Places Hospital',
          address: 'Demo City, Andhra Pradesh',
          phone: '+910000000001',
          distanceMeters: null,
          location: { type: 'Point', coordinates: [83.2, 17.7] },
          source: 'google_places',
        },
      ],
      searchCenter: null,
    });
    render(<PatientFeaturePage feature="hospitals" />);

    fireEvent.click(screen.getByRole('button', { name: i18n.t('patient.useLocation') }));
    await waitFor(() =>
      expect(screen.getByText(i18n.t('patient.locationUnavailable'))).toBeInTheDocument(),
    );

    fireEvent.change(screen.getByRole('textbox', { name: i18n.t('patient.searchHospitals') }), {
      target: { value: '530001' },
    });
    fireEvent.change(screen.getByLabelText(i18n.t('patient.hospitalTypeFilter')), {
      target: { value: 'district_hospital' },
    });
    fireEvent.change(screen.getByLabelText(i18n.t('patient.departmentFilter')), {
      target: { value: 'Cardiology' },
    });
    fireEvent.click(screen.getByRole('button', { name: i18n.t('patient.search') }));

    await waitFor(() => {
      expect(patientApiMocks.searchHospitals).toHaveBeenCalledWith({
        query: '530001',
        type: 'district_hospital',
        department: 'Cardiology',
      });
    });
    expect(await screen.findByText('Verified Google Places Hospital')).toBeInTheDocument();
    expect(screen.getByText(i18n.t('patient.hospitalSources.google_places'))).toBeInTheDocument();
    expect(screen.getByText('Demo City, Andhra Pradesh')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: i18n.t('patient.callHospital') })).toHaveAttribute(
      'href',
      'tel:+910000000001',
    );
    expect(screen.getByRole('status')).toHaveTextContent(i18n.t('patient.mapNotConfigured'));
  });
});
