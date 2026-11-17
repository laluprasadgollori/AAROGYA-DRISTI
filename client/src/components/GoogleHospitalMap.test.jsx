import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import i18n from '../i18n/i18n.js';
import { GoogleHospitalMap } from './GoogleHospitalMap.jsx';

afterEach(() => {
  cleanup();
  delete window.google;
});

describe('Google hospital map', () => {
  it('keeps hospital results usable when the browser Maps key is absent', () => {
    render(<GoogleHospitalMap apiKey="" hospitals={[]} />);

    expect(screen.getByRole('status')).toHaveTextContent(i18n.t('patient.mapNotConfigured'));
  });

  it('renders markers with hospital information and a viewport-safe map region', async () => {
    const map = { fitBounds: vi.fn() };
    const listeners = [];
    const markers = [];
    const bounds = { extend: vi.fn() };
    const infoWindow = {
      setContent: vi.fn(),
      open: vi.fn(),
      close: vi.fn(),
    };
    const maps = {
      Map: vi.fn(function Map() {
        return map;
      }),
      Marker: vi.fn(function Marker(options) {
        this.options = options;
        this.addListener = vi.fn((event, callback) => {
          listeners.push(callback);
          return { remove: vi.fn() };
        });
        this.setMap = vi.fn();
        markers.push(this);
      }),
      LatLngBounds: vi.fn(function LatLngBounds() {
        return bounds;
      }),
      InfoWindow: vi.fn(function InfoWindow() {
        return infoWindow;
      }),
    };
    window.google = { maps };

    const hospitals = [
      {
        name: 'Verified District Hospital',
        address: 'Demo City, Andhra Pradesh',
        phone: '+910000000001',
        location: { type: 'Point', coordinates: [83.2, 17.7] },
      },
      {
        name: 'Verified Primary Health Centre',
        address: 'Demo Village, Andhra Pradesh',
        location: { type: 'Point', coordinates: [83.3, 17.8] },
      },
    ];
    const { getByRole } = render(
      <GoogleHospitalMap apiKey="restricted-browser-key" hospitals={hospitals} />,
    );

    await waitFor(() => expect(markers).toHaveLength(2));
    expect(getByRole('region')).toHaveClass('h-72', 'w-full', 'sm:h-96');
    expect(map.fitBounds).toHaveBeenCalledWith(bounds, 40);
    expect(markers[0].options).toMatchObject({
      position: { lat: 17.7, lng: 83.2 },
      title: 'Verified District Hospital',
    });

    listeners[0]();
    const content = infoWindow.setContent.mock.calls[0][0];
    expect(content.textContent).toContain('Verified District Hospital');
    expect(content.textContent).toContain('Demo City, Andhra Pradesh');
    expect(content.querySelector('a')).toHaveAttribute('href', 'tel:+910000000001');
  });
});
