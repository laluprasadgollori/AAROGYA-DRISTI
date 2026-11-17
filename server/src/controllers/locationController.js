import { env } from '../config/env.js';
import { Hospital } from '../models/index.js';
import { writeAuditLog } from '../services/auditService.js';
import {
  getPlaceDetails,
  isGooglePlacesConfigured,
  searchNearbyPlaces,
  searchPlacesByText,
} from '../services/googlePlacesService.js';
import { HttpError } from '../utils/httpError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const maxResults = 20;

function addressText(address = {}) {
  return [
    address.village,
    address.city,
    address.mandal,
    address.district,
    address.state,
    address.pinCode,
  ]
    .filter(Boolean)
    .join(', ');
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function safeHttpUrl(value) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) ? url.toString() : null;
  } catch {
    return null;
  }
}

function isHospitalPlace(place) {
  return place?.primaryType === 'hospital' || place?.types?.includes('hospital');
}

function distanceMeters(origin, coordinates) {
  if (!origin || !coordinates) return null;
  const [longitude, latitude] = coordinates;
  const radians = (value) => (value * Math.PI) / 180;
  const latitudeDelta = radians(latitude - origin.latitude);
  const longitudeDelta = radians(longitude - origin.longitude);
  const distance =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(radians(origin.latitude)) *
      Math.cos(radians(latitude)) *
      Math.sin(longitudeDelta / 2) ** 2;
  const clampedDistance = Math.min(1, Math.max(0, distance));
  return 6371000 * 2 * Math.atan2(Math.sqrt(clampedDistance), Math.sqrt(1 - clampedDistance));
}

function toDirectoryHospital(hospital, origin) {
  const location = hospital.location?.coordinates?.length === 2 ? hospital.location : undefined;
  return {
    id: String(hospital._id),
    hospitalId: String(hospital._id),
    name: hospital.name,
    type: hospital.type || null,
    phone: hospital.phone || null,
    contactEmail: hospital.contactEmail || null,
    contactPerson: hospital.contactPerson || null,
    website: null,
    address: addressText(hospital.address),
    departments: hospital.departments || [],
    location,
    distanceMeters: distanceMeters(origin, location?.coordinates),
    placeId: null,
    mapsUri: null,
    source: 'verified_directory',
  };
}

function toGoogleHospital(place, origin) {
  const coordinates =
    Number.isFinite(place.location?.longitude) && Number.isFinite(place.location?.latitude)
      ? [place.location.longitude, place.location.latitude]
      : null;
  return {
    id: place.id,
    hospitalId: null,
    name: place.displayName?.text || '',
    type: place.primaryType || 'hospital',
    phone: place.nationalPhoneNumber || null,
    contactEmail: null,
    contactPerson: null,
    website: safeHttpUrl(place.websiteUri),
    address: place.formattedAddress || '',
    departments: [],
    location: coordinates ? { type: 'Point', coordinates } : null,
    distanceMeters: distanceMeters(origin, coordinates),
    placeId: place.id,
    mapsUri: place.googleMapsUri || null,
    source: 'google_places',
  };
}

function mergeHospitalResults(places, directoryHospitals, origin) {
  const results = places.map((place) => toGoogleHospital(place, origin));
  for (const hospital of directoryHospitals) {
    const directory = toDirectoryHospital(hospital, origin);
    const matchingPlace = results.find((place) => {
      const sameName =
        place.name.trim().toLocaleLowerCase() === directory.name.trim().toLocaleLowerCase();
      const placeOrigin = place.location
        ? {
            latitude: place.location.coordinates[1],
            longitude: place.location.coordinates[0],
          }
        : null;
      const distance = distanceMeters(placeOrigin, directory.location?.coordinates);
      const sameAddress =
        Boolean(place.address && directory.address) &&
        place.address.trim().toLocaleLowerCase() === directory.address.trim().toLocaleLowerCase();
      return sameName && ((distance !== null && distance <= 150) || sameAddress);
    });
    if (matchingPlace) {
      matchingPlace.hospitalId = directory.hospitalId;
      matchingPlace.departments = directory.departments;
      matchingPlace.type = directory.type || matchingPlace.type;
      matchingPlace.phone ||= directory.phone;
      matchingPlace.contactEmail ||= directory.contactEmail;
      matchingPlace.contactPerson ||= directory.contactPerson;
      matchingPlace.source = 'google_places_and_verified_directory';
    } else {
      results.push(directory);
    }
  }
  return results
    .filter((hospital) => hospital.name)
    .sort((left, right) => {
      if (left.distanceMeters === null && right.distanceMeters === null)
        return left.name.localeCompare(right.name);
      if (left.distanceMeters === null) return 1;
      if (right.distanceMeters === null) return -1;
      return left.distanceMeters - right.distanceMeters;
    })
    .slice(0, maxResults);
}

async function findVerifiedHospitals({ query, latitude, longitude, radius, type, department }) {
  const filter = { isActive: true, isVerified: true, isSynthetic: { $ne: true } };
  if (type) filter.type = type;
  if (department) filter.departments = new RegExp(`^${escapeRegex(department)}$`, 'i');
  if (latitude !== undefined) {
    filter.location = {
      $near: {
        $geometry: { type: 'Point', coordinates: [longitude, latitude] },
        $maxDistance: radius,
      },
    };
  } else if (query) {
    const expression = new RegExp(escapeRegex(query), 'i');
    filter.$or = [
      { name: expression },
      { 'address.village': expression },
      { 'address.city': expression },
      { 'address.mandal': expression },
      { 'address.district': expression },
      { 'address.state': expression },
      { 'address.pinCode': expression },
    ];
  }
  let hospitals = Hospital.find(filter)
    .select(
      'name type phone address departments location facilities openingHours contactEmail contactPerson',
    )
    .limit(maxResults);
  if (latitude === undefined) hospitals = hospitals.sort({ name: 1 });
  return hospitals.lean();
}

function detailFromPlace(place) {
  return {
    id: place.id,
    hospitalId: null,
    name: place.displayName?.text || '',
    type: place.primaryType || 'hospital',
    phone: place.nationalPhoneNumber || null,
    contactEmail: null,
    contactPerson: null,
    website: safeHttpUrl(place.websiteUri),
    address: place.formattedAddress || '',
    departments: [],
    location:
      Number.isFinite(place.location?.longitude) && Number.isFinite(place.location?.latitude)
        ? { type: 'Point', coordinates: [place.location.longitude, place.location.latitude] }
        : null,
    placeId: place.id,
    mapsUri: place.googleMapsUri || null,
    source: 'google_places',
  };
}

function buildGoogleMapsDirections({ placeId, destination, origin }) {
  const query = new URLSearchParams({ api: '1', travelmode: 'driving' });
  if (placeId) query.set('destination_place_id', placeId);
  query.set('destination', destination);
  if (origin) query.set('origin', `${origin.latitude},${origin.longitude}`);
  return `https://www.google.com/maps/dir/?${query.toString()}`;
}

async function recordLocationSearch(req, action, resultCount, source) {
  await writeAuditLog({
    req,
    actor: req.user,
    action: 'read',
    resourceType: 'LocationHospitalSearch',
    reasonCode: action,
    metadata: { resultCount, source },
  });
}

export const getNearbyHospitals = asyncHandler(async (req, res) => {
  const { latitude, longitude, radius, type, department } = req.query;
  const origin = { latitude, longitude };
  const filtered = Boolean(type || department);
  const [places, directory] = await Promise.all([
    isGooglePlacesConfigured() && !filtered
      ? searchNearbyPlaces({ latitude, longitude, radius })
      : [],
    findVerifiedHospitals({ latitude, longitude, radius, type, department }),
  ]);
  const hospitals = mergeHospitalResults(places, directory, origin);
  const source = places.length ? 'google_places_and_verified_directory' : 'verified_directory';
  await recordLocationSearch(req, 'nearby_hospitals', hospitals.length, source);
  res.json({
    hospitals,
    source,
    searchCenter: origin,
    radiusMeters: radius,
    distanceMethod: 'straight_line',
    departmentFilterSource: department ? 'verified_directory' : undefined,
    typeFilterSource: type ? 'verified_directory' : undefined,
  });
});

export const searchHospitals = asyncHandler(async (req, res) => {
  const { query, latitude, longitude, type, department } = req.query;
  const origin = latitude === undefined ? null : { latitude, longitude };
  const filtered = Boolean(type || department);
  const [places, directory] = await Promise.all([
    isGooglePlacesConfigured() && !filtered
      ? searchPlacesByText({ query, latitude, longitude })
      : [],
    findVerifiedHospitals({ query, type, department }),
  ]);
  const hospitals = mergeHospitalResults(places, directory, origin);
  const source = places.length ? 'google_places_and_verified_directory' : 'verified_directory';
  await recordLocationSearch(req, 'manual_hospital_search', hospitals.length, source);
  res.json({
    hospitals,
    source,
    searchCenter: origin,
    distanceMethod: origin ? 'straight_line' : undefined,
    departmentFilterSource: department ? 'verified_directory' : undefined,
    typeFilterSource: type ? 'verified_directory' : undefined,
  });
});

export const getHospitalDetails = asyncHandler(async (req, res) => {
  const { id } = req.params;
  let hospital;
  if (/^[a-f\d]{24}$/i.test(id)) {
    const record = await Hospital.findOne({
      _id: id,
      isActive: true,
      isVerified: true,
      isSynthetic: { $ne: true },
    })
      .select(
        'name type phone contactEmail contactPerson facilities address openingHours departments location',
      )
      .lean();
    if (record) hospital = toDirectoryHospital(record, null);
    if (record) {
      Object.assign(hospital, {
        contactEmail: record.contactEmail || null,
        contactPerson: record.contactPerson || null,
        facilities: record.facilities || [],
        openingHours: record.openingHours || {},
      });
    }
  } else if (isGooglePlacesConfigured()) {
    const place = await getPlaceDetails(id);
    if (isHospitalPlace(place) && place.displayName?.text) hospital = detailFromPlace(place);
  } else if (!env.MAPS_KEY) {
    throw new HttpError(
      503,
      'Google Places is not configured for this hospital record. Contact the administrator.',
      'MAPS_NOT_CONFIGURED',
    );
  }
  if (!hospital) throw new HttpError(404, 'Hospital not found.', 'NOT_FOUND');
  await writeAuditLog({
    req,
    actor: req.user,
    action: 'read',
    resourceType: 'LocationHospital',
    reasonCode: hospital.source,
  });
  res.json({ hospital });
});

export const getHospitalDirections = asyncHandler(async (req, res) => {
  const { hospitalId, placeId, originLatitude, originLongitude } = req.query;
  const origin =
    originLatitude === undefined ? null : { latitude: originLatitude, longitude: originLongitude };
  let destination;
  let destinationPlaceId;
  if (hospitalId) {
    const hospital = await Hospital.findOne({
      _id: hospitalId,
      isActive: true,
      isVerified: true,
      isSynthetic: { $ne: true },
    })
      .select('name address location')
      .lean();
    if (!hospital) throw new HttpError(404, 'Hospital not found.', 'NOT_FOUND');
    const formattedAddress = addressText(hospital.address);
    if (hospital.location?.coordinates?.length === 2) {
      destination = hospital.location.coordinates.slice().reverse().join(',');
    } else if (formattedAddress) {
      destination = [hospital.name, formattedAddress].filter(Boolean).join(', ');
    } else {
      throw new HttpError(
        409,
        'This hospital has no recorded address or map location for directions.',
        'HOSPITAL_LOCATION_UNAVAILABLE',
      );
    }
  } else {
    if (!isGooglePlacesConfigured()) {
      throw new HttpError(
        503,
        'Google Places is not configured for this hospital. Contact the administrator.',
        'MAPS_NOT_CONFIGURED',
      );
    }
    const place = await getPlaceDetails(placeId);
    if (!isHospitalPlace(place) || !place.displayName?.text)
      throw new HttpError(404, 'Hospital not found.', 'NOT_FOUND');
    destinationPlaceId = place.id;
    if (Number.isFinite(place.location?.latitude) && Number.isFinite(place.location?.longitude)) {
      destination = `${place.location.latitude},${place.location.longitude}`;
    } else if (place.formattedAddress) {
      destination = [place.displayName.text, place.formattedAddress].filter(Boolean).join(', ');
    } else {
      throw new HttpError(
        409,
        'This hospital has no recorded address or map location for directions.',
        'HOSPITAL_LOCATION_UNAVAILABLE',
      );
    }
  }
  const url = buildGoogleMapsDirections({
    placeId: destinationPlaceId,
    destination,
    origin,
  });
  await writeAuditLog({
    req,
    actor: req.user,
    action: 'read',
    resourceType: 'LocationHospitalDirections',
    reasonCode: 'google_maps_directions',
  });
  res.json({ url });
});
