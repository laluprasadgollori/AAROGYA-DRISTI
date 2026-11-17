import { useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';

let googleMapsPromise;

function loadGoogleMaps(apiKey) {
  if (window.google?.maps) return Promise.resolve(window.google.maps);
  if (googleMapsPromise) return googleMapsPromise;

  googleMapsPromise = new Promise((resolve, reject) => {
    const callbackName = `aarogyaMapsLoaded${Date.now()}`;
    const script = document.createElement('script');
    const timeout = window.setTimeout(() => {
      delete window[callbackName];
      reject(new Error('Google Maps did not load in time.'));
    }, 15000);

    window[callbackName] = () => {
      window.clearTimeout(timeout);
      delete window[callbackName];
      resolve(window.google.maps);
    };
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&loading=async&callback=${callbackName}`;
    script.async = true;
    script.defer = true;
    script.onerror = () => {
      window.clearTimeout(timeout);
      delete window[callbackName];
      reject(new Error('Google Maps could not be loaded.'));
    };
    document.head.append(script);
  }).catch((error) => {
    googleMapsPromise = null;
    throw error;
  });

  return googleMapsPromise;
}

function coordinateFor(hospital) {
  const coordinates = hospital.location?.coordinates;
  if (!Array.isArray(coordinates) || coordinates.length !== 2) return null;
  const [longitude, latitude] = coordinates;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  return { lat: latitude, lng: longitude };
}

function infoContent(hospital, t) {
  const root = document.createElement('div');
  const name = document.createElement('strong');
  name.textContent = hospital.name;
  root.append(name);

  if (hospital.address) {
    const address = document.createElement('p');
    address.textContent = hospital.address;
    root.append(address);
  }
  if (hospital.phone) {
    const phone = document.createElement('a');
    phone.href = `tel:${hospital.phone}`;
    phone.textContent = `${t('patient.callHospital')}: ${hospital.phone}`;
    root.append(phone);
  }
  return root;
}

export function GoogleHospitalMap({ hospitals, apiKey, center }) {
  const { t } = useTranslation();
  const mapElement = useRef(null);
  const [mapError, setMapError] = useState(false);

  useEffect(() => {
    let active = true;
    let infoWindow;
    let listeners = [];
    let markers = [];
    setMapError(false);
    if (!apiKey) return undefined;

    loadGoogleMaps(apiKey)
      .then((maps) => {
        if (!active || !mapElement.current) return;
        const locatedHospitals = hospitals
          .map((hospital) => ({ hospital, position: coordinateFor(hospital) }))
          .filter(({ position }) => position);
        const firstPosition = locatedHospitals[0]?.position;
        const mapCenter = center
          ? { lat: center.latitude, lng: center.longitude }
          : firstPosition || { lat: 20.5937, lng: 78.9629 };
        const map = new maps.Map(mapElement.current, {
          center: mapCenter,
          zoom: firstPosition || center ? 11 : 5,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: true,
        });
        infoWindow = new maps.InfoWindow();

        if (locatedHospitals.length > 1) {
          const bounds = new maps.LatLngBounds();
          locatedHospitals.forEach(({ position }) => bounds.extend(position));
          map.fitBounds(bounds, 40);
        }

        markers = locatedHospitals.map(({ hospital, position }) => {
          const marker = new maps.Marker({ map, position, title: hospital.name });
          listeners.push(
            marker.addListener('click', () => {
              infoWindow.setContent(infoContent(hospital, t));
              infoWindow.open({ map, anchor: marker });
            }),
          );
          return marker;
        });
      })
      .catch(() => {
        if (active) setMapError(true);
      });

    return () => {
      active = false;
      listeners.forEach((listener) => listener.remove());
      markers.forEach((marker) => marker.setMap(null));
      infoWindow?.close();
    };
  }, [apiKey, center, hospitals, t]);

  return (
    <section className="rounded-2xl border border-border bg-surface">
      {apiKey ? (
        <div
          aria-label={t('patient.hospitalMap')}
          className="h-72 min-h-72 w-full overflow-hidden rounded-2xl sm:h-96 sm:min-h-96"
          ref={mapElement}
          role="region"
        />
      ) : (
        <p className="p-4 text-muted" role="status">
          {t('patient.mapNotConfigured')}
        </p>
      )}
      {mapError && (
        <p className="px-4 pb-4 text-muted" role="status">
          {t('patient.mapUnavailable')}
        </p>
      )}
    </section>
  );
}

GoogleHospitalMap.propTypes = {
  hospitals: PropTypes.arrayOf(
    PropTypes.shape({
      name: PropTypes.string.isRequired,
      phone: PropTypes.string,
      address: PropTypes.string,
      location: PropTypes.shape({
        coordinates: PropTypes.arrayOf(PropTypes.number),
      }),
    }),
  ).isRequired,
  apiKey: PropTypes.string,
  center: PropTypes.shape({
    latitude: PropTypes.number,
    longitude: PropTypes.number,
  }),
};

GoogleHospitalMap.defaultProps = {
  apiKey: '',
  center: null,
};
