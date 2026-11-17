import { env } from '../config/env.js';
import { HttpError } from '../utils/httpError.js';

const placesBaseUrl = 'https://places.googleapis.com/v1';
const searchFields =
  'places.id,places.displayName,places.formattedAddress,places.location,places.nationalPhoneNumber,places.websiteUri,places.primaryType,places.types,places.googleMapsUri';
const detailFields =
  'id,displayName,formattedAddress,location,nationalPhoneNumber,websiteUri,primaryType,types,googleMapsUri';

export function isGooglePlacesConfigured() {
  return Boolean(env.MAPS_KEY);
}

async function requestPlaces(url, body, fieldMask, allowNotFound = false) {
  if (!isGooglePlacesConfigured()) {
    throw new HttpError(
      503,
      'Google Places is not configured. Contact the administrator.',
      'MAPS_NOT_CONFIGURED',
    );
  }
  const abortController = new AbortController();
  const timeout = setTimeout(() => abortController.abort(), 8000);
  try {
    const response = await fetch(url, {
      method: body ? 'POST' : 'GET',
      headers: {
        'X-Goog-Api-Key': env.MAPS_KEY,
        'X-Goog-FieldMask': fieldMask,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: abortController.signal,
    });
    if (!response.ok) {
      if (response.status === 404 && allowNotFound) return null;
      throw new HttpError(
        502,
        'Google Places could not complete the hospital search. Try again later.',
        'PLACES_PROVIDER_FAILED',
      );
    }
    return await response.json();
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(
      502,
      'Google Places could not be reached. Try again later.',
      'PLACES_PROVIDER_FAILED',
    );
  } finally {
    clearTimeout(timeout);
  }
}

export async function searchNearbyPlaces({ latitude, longitude, radius }) {
  const data = await requestPlaces(
    `${placesBaseUrl}/places:searchNearby`,
    {
      includedTypes: ['hospital'],
      maxResultCount: 20,
      locationRestriction: {
        circle: { center: { latitude, longitude }, radius },
      },
      regionCode: 'IN',
    },
    searchFields,
  );
  return data?.places || [];
}

export async function searchPlacesByText({ query, latitude, longitude }) {
  const data = await requestPlaces(
    `${placesBaseUrl}/places:searchText`,
    {
      textQuery: `${query} hospitals`,
      includedType: 'hospital',
      strictTypeFiltering: true,
      maxResultCount: 20,
      regionCode: 'IN',
      ...(latitude !== undefined
        ? {
            locationBias: {
              circle: {
                center: { latitude, longitude },
                radius: 30000,
              },
            },
          }
        : {}),
    },
    searchFields,
  );
  return data?.places || [];
}

export async function getPlaceDetails(placeId) {
  return requestPlaces(
    `${placesBaseUrl}/places/${encodeURIComponent(placeId)}`,
    null,
    detailFields,
    true,
  );
}
