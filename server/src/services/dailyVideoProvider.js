import { randomUUID } from 'node:crypto';
import { env } from '../config/env.js';
import { HttpError } from '../utils/httpError.js';

export function createDailyVideoProvider({
  apiKey = env.DAILY_API_KEY,
  domain = env.DAILY_DOMAIN,
  fetchImpl = fetch,
} = {}) {
  const configured = Boolean(apiKey && domain);
  const normalizedDomain = domain?.replace(/\/+$/, '');

  async function request(path, options = {}) {
    if (!configured) {
      throw new HttpError(
        503,
        'Video visits are not configured. Contact support or choose an in-person appointment.',
        'VIDEO_PROVIDER_UNAVAILABLE',
      );
    }

    let response;
    try {
      response = await fetchImpl(`https://api.daily.co/v1${path}`, {
        ...options,
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          ...options.headers,
        },
        signal: AbortSignal.timeout(8000),
      });
    } catch {
      throw new HttpError(
        502,
        'The video service could not be reached. Please try again.',
        'VIDEO_PROVIDER_UNAVAILABLE',
      );
    }

    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new HttpError(
        response.status === 404 ? 404 : 502,
        'The video service could not prepare this visit. Please try again or contact support.',
        response.status === 404 ? 'VIDEO_ROOM_NOT_FOUND' : 'VIDEO_PROVIDER_ERROR',
      );
    }
    return body;
  }

  function validateRoomUrl(roomUrl) {
    let parsed;
    try {
      parsed = new URL(roomUrl);
    } catch {
      throw new HttpError(
        502,
        'The video service returned an invalid room.',
        'VIDEO_PROVIDER_ERROR',
      );
    }

    if (
      parsed.protocol !== 'https:' ||
      parsed.host !== new URL(normalizedDomain).host ||
      !parsed.pathname
    ) {
      throw new HttpError(
        502,
        'The video service returned an invalid room.',
        'VIDEO_PROVIDER_ERROR',
      );
    }
    return parsed.toString();
  }

  async function createRoom(roomName, notBefore, expiresAt) {
    try {
      const room = await request('/rooms', {
        method: 'POST',
        body: JSON.stringify({
          name: roomName,
          privacy: 'private',
          properties: {
            nbf: Math.floor(notBefore.getTime() / 1000),
            exp: Math.floor(expiresAt.getTime() / 1000),
            eject_at_room_exp: true,
            max_participants: 2,
            start_video_off: true,
            start_audio_off: true,
            enable_screenshare: false,
            enable_chat: false,
            enable_prejoin_ui: false,
          },
        }),
      });
      return { name: room.name, url: validateRoomUrl(room.url) };
    } catch (error) {
      if (error.code !== 'VIDEO_PROVIDER_ERROR') throw error;

      try {
        const existing = await request(`/rooms/${encodeURIComponent(roomName)}`);
        return { name: existing.name, url: validateRoomUrl(existing.url) };
      } catch {
        throw error;
      }
    }
  }

  async function createMeetingToken({ roomName, displayName, notBefore, expiresAt }) {
    const result = await request('/meeting-tokens', {
      method: 'POST',
      body: JSON.stringify({
        properties: {
          room_name: roomName,
          user_name: displayName,
          user_id: randomUUID(),
          nbf: Math.floor(notBefore.getTime() / 1000),
          exp: Math.floor(expiresAt.getTime() / 1000),
          eject_at_token_exp: true,
          start_video_off: true,
          start_audio_off: true,
          enable_screenshare: false,
          enable_recording_ui: false,
        },
      }),
    });
    if (typeof result.token !== 'string' || !result.token) {
      throw new HttpError(
        502,
        'The video service returned an invalid access token.',
        'VIDEO_PROVIDER_ERROR',
      );
    }
    return result.token;
  }

  async function deleteRoom(roomName) {
    if (!configured) {
      throw new HttpError(
        503,
        'Video visits are not configured. Contact support.',
        'VIDEO_PROVIDER_UNAVAILABLE',
      );
    }
    try {
      await request(`/rooms/${encodeURIComponent(roomName)}`, { method: 'DELETE' });
    } catch (error) {
      if (error.code !== 'VIDEO_ROOM_NOT_FOUND') throw error;
    }
  }

  return { configured, createRoom, createMeetingToken, deleteRoom };
}

export const dailyVideoProvider = createDailyVideoProvider();
