import { OfflineTrackMeta, ReciterVoiceId } from '../types';

const DB_NAME = 'bolti-ramayan-offline-db';
const DB_VERSION = 1;
const STORE_NAME = 'audio_tracks';

export interface StoredAudioEntry {
  cacheKey: string;
  trackId: string;
  voice: ReciterVoiceId;
  mimeType: string;
  sizeBytes: number;
  savedAt: number;
  blob: Blob;
}

export function makeCacheKey(trackId: string, voice: ReciterVoiceId): string {
  return `${trackId}::${voice}`;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not supported in this browser.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'cacheKey' });
        store.createIndex('trackId', 'trackId', { unique: false });
        store.createIndex('voice', 'voice', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open offline storage.'));
  });
}

export async function saveAudioOffline(
  trackId: string,
  voice: ReciterVoiceId,
  blob: Blob
): Promise<OfflineTrackMeta> {
  const db = await openDatabase();
  const cacheKey = makeCacheKey(trackId, voice);
  const entry: StoredAudioEntry = {
    cacheKey,
    trackId,
    voice,
    mimeType: blob.type || 'audio/wav',
    sizeBytes: blob.size,
    savedAt: Date.now(),
    blob,
  };

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(entry);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to save audio offline.'));
  });

  db.close();
  return {
    cacheKey,
    trackId,
    voice,
    sizeBytes: entry.sizeBytes,
    mimeType: entry.mimeType,
    savedAt: entry.savedAt,
  };
}

export async function getOfflineAudioBlob(
  trackId: string,
  voice: ReciterVoiceId
): Promise<Blob | null> {
  const db = await openDatabase();
  const cacheKey = makeCacheKey(trackId, voice);

  const result = await new Promise<StoredAudioEntry | undefined>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(cacheKey);
    req.onsuccess = () => resolve(req.result as StoredAudioEntry | undefined);
    req.onerror = () => reject(req.error);
  });

  db.close();
  return result?.blob ?? null;
}

export async function listOfflineTracks(): Promise<OfflineTrackMeta[]> {
  try {
    const db = await openDatabase();
    const entries = await new Promise<StoredAudioEntry[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as StoredAudioEntry[]) ?? []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return entries.map(({ blob: _blob, ...meta }) => meta);
  } catch {
    return [];
  }
}

export async function deleteOfflineAudio(cacheKey: string): Promise<void> {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(cacheKey);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function clearAllOfflineAudio(): Promise<void> {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}
