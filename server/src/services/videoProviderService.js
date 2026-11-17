import { dailyVideoProvider } from './dailyVideoProvider.js';
import { HttpError } from '../utils/httpError.js';

function createUnavailableProvider(name) {
  const unavailable = async () => {
    throw new HttpError(
      503,
      'This video provider is not supported by the current client. Configure Daily to enable video visits.',
      'VIDEO_PROVIDER_UNAVAILABLE',
    );
  };

  return {
    name,
    configured: false,
    createRoom: unavailable,
    createMeetingToken: unavailable,
    deleteRoom: unavailable,
  };
}

export function getVideoProvider(providerName = process.env.VIDEO_PROVIDER || 'daily') {
  const normalized = String(providerName || 'daily').toLowerCase();
  if (normalized !== 'daily') return createUnavailableProvider(normalized);

  return {
    name: 'daily',
    configured: dailyVideoProvider.configured,
    createRoom: (name, notBefore, expiresAt) =>
      dailyVideoProvider.createRoom(name, notBefore, expiresAt),
    createMeetingToken: (options) => dailyVideoProvider.createMeetingToken(options),
    deleteRoom: (name) => dailyVideoProvider.deleteRoom(name),
  };
}

export const activeVideoProvider = getVideoProvider();
