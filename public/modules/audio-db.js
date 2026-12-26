// IndexedDB binary storage for local Audio Lab WAV blobs + URL cache

const DB_NAME = 'memehunter_audio_v1';
const STORE_NAME = 'blobs';
const memoryFallback = new Map();
const objectUrlCache = new Map();

let dbPromise = null;

function openDb() {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

export async function saveAudioBlob(key, blob) {
  if (!key || !blob) return false;
  if (objectUrlCache.has(key)) {
    try { URL.revokeObjectURL(objectUrlCache.get(key)); } catch {}
    objectUrlCache.delete(key);
  }
  memoryFallback.set(key, blob);
  const db = await openDb();
  if (!db) return true;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(blob, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function getAudioBlob(key) {
  if (!key) return null;
  if (memoryFallback.has(key)) return memoryFallback.get(key);
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => {
        const val = req.result || null;
        if (val) memoryFallback.set(key, val);
        resolve(val);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function deleteAudioBlob(key) {
  if (!key) return;
  if (objectUrlCache.has(key)) {
    try { URL.revokeObjectURL(objectUrlCache.get(key)); } catch {}
    objectUrlCache.delete(key);
  }
  memoryFallback.delete(key);
  const db = await openDb();
  if (!db) return;
  try {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(key);
  } catch {}
}

export async function getAudioBlobUrl(key) {
  if (!key) return '';
  if (objectUrlCache.has(key)) return objectUrlCache.get(key);
  const blob = await getAudioBlob(key);
  if (!blob) return '';
  const url = URL.createObjectURL(blob);
  objectUrlCache.set(key, url);
  return url;
}

export function extractWaveformPeaks(samples, buckets = 48) {
  if (!samples || !samples.length) return [];
  const step = Math.max(1, Math.floor(samples.length / buckets));
  const raw = [];
  let maxVal = 0.001;
  for (let i = 0; i < buckets; i++) {
    const start = i * step;
    const end = Math.min(samples.length, start + step);
    let peak = 0;
    for (let j = start; j < end; j++) {
      const a = Math.abs(samples[j]);
      if (a > peak) peak = a;
    }
    raw.push(peak);
    if (peak > maxVal) maxVal = peak;
  }
  return raw.map((v) => Number(Math.max(0.08, Math.min(1, v / maxVal)).toFixed(2)));
}
