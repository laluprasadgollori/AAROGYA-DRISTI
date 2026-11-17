import Dexie from 'dexie';

const database = new Dexie('aarogya-offline-v1');
database.version(1).stores({
  records: 'id, userId, updatedAt',
  reminders: 'id, userId',
  contentDownloads: 'id, language, downloadedAt',
  chatNotes: 'id, userId, createdAt',
  outbox: 'clientOpId, userId, type, createdAt, nextAttemptAt, status',
  syncState: 'id',
});

const keyCache = new Map();
const keyName = (userId) => `aarogya-offline-session:${userId}`;
const now = () => new Date().toISOString();

function bytesToBase64(bytes) {
  return btoa(String.fromCharCode(...bytes));
}

function base64ToBytes(value) {
  return Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
}

async function getEncryptionKey(userId) {
  if (!globalThis.crypto?.subtle) {
    throw new Error('Secure offline storage is unavailable in this browser.');
  }
  if (keyCache.has(userId)) return keyCache.get(userId);

  const storageKey = keyName(userId);
  let secret = sessionStorage.getItem(storageKey);
  if (!secret) {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    secret = bytesToBase64(bytes);
    sessionStorage.setItem(storageKey, secret);
  }
  const keyPromise = crypto.subtle
    .importKey('raw', base64ToBytes(secret), 'PBKDF2', false, ['deriveKey'])
    .then((material) =>
      crypto.subtle.deriveKey(
        {
          name: 'PBKDF2',
          salt: new TextEncoder().encode(`aarogya-drishti:${userId}`),
          iterations: 150000,
          hash: 'SHA-256',
        },
        material,
        { name: 'AES-GCM', length: 256 },
        false,
        ['encrypt', 'decrypt'],
      ),
    );
  keyCache.set(userId, keyPromise);
  return keyPromise;
}

async function encryptValue(userId, value) {
  const key = await getEncryptionKey(userId);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plaintext = new TextEncoder().encode(JSON.stringify(value));
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext);
  return { iv: Array.from(iv), ciphertext: Array.from(new Uint8Array(ciphertext)) };
}

async function decryptValue(userId, encrypted) {
  const key = await getEncryptionKey(userId);
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: new Uint8Array(encrypted.iv) },
    key,
    new Uint8Array(encrypted.ciphertext),
  );
  return JSON.parse(new TextDecoder().decode(plaintext));
}

async function savePrivate(store, id, userId, value, metadata = {}) {
  const encrypted = await encryptValue(userId, value);
  await store.put({
    id,
    userId,
    ...metadata,
    ...encrypted,
    updatedAt: now(),
  });
}

async function readPrivate(store, userId) {
  const rows = await database.table(store).where('userId').equals(userId).toArray();
  return Promise.all(
    rows.map(async ({ id, iv, ciphertext, ...metadata }) => ({
      ...metadata,
      ...(await decryptValue(userId, { iv, ciphertext })),
      id,
    })),
  );
}

export async function savePrivateRecords(userId, records) {
  const rows = await Promise.all(
    records.map(async (record, index) => {
      const id = String(
        record.id ||
          record._id ||
          `${record.offlineType || 'record'}:${record.type || ''}:${record.occurredAt || index}`,
      );
      return {
        id,
        userId,
        ...(await encryptValue(userId, record)),
        updatedAt: now(),
      };
    }),
  );
  await database.transaction('rw', database.records, async () => {
    await database.records.bulkPut(rows);
  });
}

export async function getPrivateRecords(userId) {
  return readPrivate('records', userId);
}

export async function deletePrivateRecord(id) {
  await database.records.delete(String(id));
}

export async function cacheReminderSchedules(reminders, userId) {
  const rows = await Promise.all(
    reminders.map(async (reminder) => {
      const id = String(reminder._id || reminder.id);
      return { id, userId, ...(await encryptValue(userId, reminder)), updatedAt: now() };
    }),
  );
  await database.transaction('rw', database.reminders, async () => {
    const existing = await database.reminders.where('userId').equals(userId).toArray();
    const preserved = existing.filter((item) => item.id.startsWith('local-') || item.offlineOnly);
    const preservedIds = new Set(preserved.map((item) => item.id));
    await database.reminders.bulkDelete(
      existing.filter((item) => !preservedIds.has(item.id)).map((item) => item.id),
    );
    await database.reminders.bulkPut(rows.filter((item) => !preservedIds.has(item.id)));
  });
}

export async function getCachedReminderSchedules(userId) {
  return readPrivate('reminders', userId);
}

export async function saveLocalReminder(reminder, userId) {
  const id = reminder.id || `local-${crypto.randomUUID()}`;
  const localReminder = { ...reminder, id, offlineOnly: true };
  await savePrivate(database.reminders, String(id), userId, localReminder, { offlineOnly: true });
  return localReminder;
}

export async function deleteLocalReminder(id) {
  await database.reminders.delete(String(id));
}

export async function cacheEducationItem(item) {
  const id = String(item._id || item.id);
  await database.contentDownloads.put({
    id,
    title: item.title,
    body: item.body,
    category: item.category,
    language: item.language,
    mediaUrl: item.mediaUrl,
    captions: item.captions || [],
    department: item.department || null,
    downloadedAt: now(),
  });
}

export async function getCachedEducationItems(language) {
  return database.contentDownloads.where('language').equals(language).toArray();
}

export async function saveOfflineChatNote(userId, note) {
  const id = `chat-${crypto.randomUUID()}`;
  await savePrivate(database.chatNotes, id, userId, note, { createdAt: now() });
}

export async function cacheEducationMedia(item) {
  if (!item.mediaUrl) return false;
  const mediaUrl = new URL(item.mediaUrl, window.location.origin);
  if (mediaUrl.protocol !== 'https:' && mediaUrl.origin !== window.location.origin) {
    throw new Error('Only secure, licensed education media can be downloaded.');
  }
  const response = await fetch(mediaUrl, { credentials: 'omit' });
  if (!response.ok || response.type === 'opaque') {
    throw new Error('This education video is not available for offline download.');
  }
  const length = Number(response.headers.get('content-length') || 0);
  if (length > 100 * 1024 * 1024) {
    throw new Error('This video is too large to download over this connection.');
  }
  const blob = await response.blob();
  if (blob.size > 100 * 1024 * 1024) {
    throw new Error('This video is too large to download over this connection.');
  }
  const cache = await caches.open('aarogya-video-downloads-v1');
  await cache.put(
    mediaUrl,
    new Response(blob, {
      headers: { 'Content-Type': response.headers.get('content-type') || 'video/mp4' },
    }),
  );
  return true;
}

export async function cacheAvatarClip(url) {
  const mediaUrl = new URL(url, window.location.origin);
  if (mediaUrl.protocol !== 'https:' && mediaUrl.origin !== window.location.origin) {
    throw new Error('Avatar clips must use HTTPS.');
  }
  const response = await fetch(mediaUrl, { credentials: 'omit' });
  if (!response.ok || response.type === 'opaque') {
    throw new Error('This avatar clip cannot be cached by this browser.');
  }
  const length = Number(response.headers.get('content-length') || 0);
  if (length > 100 * 1024 * 1024) {
    throw new Error('This avatar clip is too large to download.');
  }
  const blob = await response.blob();
  if (blob.size > 100 * 1024 * 1024) {
    throw new Error('This avatar clip is too large to download.');
  }
  const cache = await caches.open('aarogya-video-downloads-v1');
  await cache.put(
    mediaUrl,
    new Response(blob, {
      headers: { 'Content-Type': response.headers.get('content-type') || 'video/mp4' },
    }),
  );
  return true;
}

export async function queueOfflineOperation(type, payload, userId) {
  const clientOpId = crypto.randomUUID();
  const encrypted = await encryptValue(userId, payload);
  await database.outbox.put({
    clientOpId,
    userId,
    type,
    createdAt: now(),
    nextAttemptAt: now(),
    attempts: 0,
    status: 'pending',
    ...encrypted,
  });
  return clientOpId;
}

export async function getOutboxOperations(userId) {
  const rows = await database.outbox.where('userId').equals(userId).toArray();
  return Promise.all(
    rows.map(async ({ iv, ciphertext, ...row }) => ({
      ...row,
      payload: await decryptValue(userId, { iv, ciphertext }),
    })),
  );
}

export async function updateOutboxOperation(clientOpId, updates) {
  await database.outbox.update(clientOpId, updates);
}

export async function removeOutboxOperation(clientOpId) {
  await database.outbox.delete(clientOpId);
}

export async function resolveOutboxConflict(operation, choice) {
  if (choice === 'keep-local') {
    const replacementId = await queueOfflineOperation(
      operation.type,
      operation.payload,
      operation.userId,
    );
    await database.outbox.delete(operation.clientOpId);
    return replacementId;
  }
  if (choice === 'use-server') {
    await database.outbox.delete(operation.clientOpId);
    return null;
  }
  throw new Error('Choose which version to keep.');
}

export async function getOfflineSyncState(userId) {
  return database.syncState.get(userId);
}

export async function setOfflineSyncState(userId, state) {
  await database.syncState.put({ id: userId, ...state, updatedAt: now() });
}

export async function clearUserOfflineData(userId) {
  if (!userId) return;
  try {
    await database.transaction(
      'rw',
      [
        database.records,
        database.reminders,
        database.chatNotes,
        database.outbox,
        database.syncState,
      ],
      async () => {
        await Promise.all([
          database.records.where('userId').equals(userId).delete(),
          database.reminders.where('userId').equals(userId).delete(),
          database.chatNotes.where('userId').equals(userId).delete(),
          database.outbox.where('userId').equals(userId).delete(),
          database.syncState.delete(userId),
        ]);
      },
    );
  } finally {
    keyCache.delete(userId);
    sessionStorage.removeItem(keyName(userId));
  }
}

export async function clearDownloadedContent() {
  await database.contentDownloads.clear();
  await Promise.all([caches.delete('aarogya-video-downloads-v1')]);
}

export async function getOfflineStorageSummary(userId) {
  const [records, reminders, notes, outbox, content, estimate] = await Promise.all([
    database.records.where('userId').equals(userId).count(),
    database.reminders.where('userId').equals(userId).count(),
    database.chatNotes.where('userId').equals(userId).count(),
    database.outbox.where('userId').equals(userId).count(),
    database.contentDownloads.count(),
    navigator.storage?.estimate?.() || Promise.resolve({ usage: 0, quota: 0 }),
  ]);
  return {
    records,
    reminders,
    notes,
    outbox,
    content,
    usage: estimate.usage || 0,
    quota: estimate.quota || 0,
  };
}

export async function wipeSensitiveOfflineData(userId) {
  await clearUserOfflineData(userId);
}
