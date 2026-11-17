import test from 'node:test';
import assert from 'node:assert/strict';
import { env } from '../src/config/env.js';
import {
  getPlaceDetails,
  searchNearbyPlaces,
  searchPlacesByText,
} from '../src/services/googlePlacesService.js';
import {
  locationDirectionsQuerySchema,
  locationSearchQuerySchema,
  nearbyHospitalsQuerySchema,
} from '../src/validators/locationValidators.js';
import { hospitalRegistryCreateSchema } from '../src/validators/adminValidators.js';

test('location inputs validate PIN search, coordinate pairs, filters, and directions targets', () => {
  assert.equal(locationSearchQuerySchema.safeParse({ query: '530001' }).success, true);
  assert.equal(
    locationSearchQuerySchema.safeParse({ query: 'Paderu', latitude: '17.7' }).success,
    false,
  );
  assert.equal(
    locationSearchQuerySchema.safeParse({
      query: 'Paderu',
      type: 'phc',
      department: 'Cardiology',
    }).success,
    true,
  );
  assert.equal(
    nearbyHospitalsQuerySchema.safeParse({ latitude: '', longitude: '83.2' }).success,
    false,
  );
  assert.equal(
    locationDirectionsQuerySchema.safeParse({ hospitalId: '507f1f77bcf86cd799439011' }).success,
    true,
  );
  assert.equal(
    locationDirectionsQuerySchema.safeParse({
      placeId: 'ChIJsyntheticPlaceId',
      originLatitude: '17.7',
      originLongitude: '83.2',
    }).success,
    true,
  );
  assert.equal(
    locationDirectionsQuerySchema.safeParse({
      placeId: 'ChIJsyntheticPlaceId',
      originLatitude: '17.7',
    }).success,
    false,
  );
  assert.equal(
    hospitalRegistryCreateSchema.safeParse({
      code: 'LOC-001',
      name: 'Synthetic Community Hospital',
      type: 'community_health_centre',
      address: { pinCode: '530001' },
    }).success,
    true,
  );
});

test('Google Places uses server-side credentials, bounded nearby search, and explicit fields', async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = env.MAPS_KEY;
  let request;
  env.MAPS_KEY = 'test-server-only-key';
  globalThis.fetch = async (url, options) => {
    request = { url: String(url), options };
    return new Response(JSON.stringify({ places: [{ id: 'ChIJsyntheticPlaceId' }] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  try {
    const places = await searchNearbyPlaces({ latitude: 17.7, longitude: 83.2, radius: 8000 });
    const body = JSON.parse(request.options.body);
    assert.equal(places[0].id, 'ChIJsyntheticPlaceId');
    assert.equal(request.options.headers['X-Goog-Api-Key'], 'test-server-only-key');
    assert.equal(request.url.includes('test-server-only-key'), false);
    assert.equal(body.locationRestriction.circle.radius, 8000);
    assert.equal(body.includedTypes[0], 'hospital');
    assert.match(request.options.headers['X-Goog-FieldMask'], /places\.nationalPhoneNumber/);
  } finally {
    globalThis.fetch = originalFetch;
    env.MAPS_KEY = originalKey;
  }
});

test('Google Places text and detail requests use search text and opaque place IDs', async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = env.MAPS_KEY;
  const calls = [];
  env.MAPS_KEY = 'test-server-only-key';
  globalThis.fetch = async (url, options) => {
    calls.push({ url: String(url), options });
    return new Response(JSON.stringify({ id: 'ChIJsyntheticPlaceId', places: [] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  try {
    await searchPlacesByText({ query: '530001' });
    await getPlaceDetails('ChIJsyntheticPlaceId');
    assert.match(calls[0].url, /places:searchText$/);
    assert.equal(JSON.parse(calls[0].options.body).textQuery, '530001 hospitals');
    assert.match(calls[1].url, /places\/ChIJsyntheticPlaceId$/);
    assert.equal(calls[1].options.headers['X-Goog-Api-Key'], 'test-server-only-key');
  } finally {
    globalThis.fetch = originalFetch;
    env.MAPS_KEY = originalKey;
  }
});

test('Google Places fails explicitly when the server key is missing', async () => {
  const originalKey = env.MAPS_KEY;
  env.MAPS_KEY = undefined;

  try {
    await assert.rejects(searchNearbyPlaces({ latitude: 17.7, longitude: 83.2, radius: 8000 }), {
      statusCode: 503,
      code: 'MAPS_NOT_CONFIGURED',
    });
  } finally {
    env.MAPS_KEY = originalKey;
  }
});
