/**
 * IndexedDB layer — offline-first persistence for SaathiRelay
 */
const DB_NAME = 'saathi-relay';
const DB_VERSION = 1;

const STORES = {
  profile: 'profile',
  requests: 'requests',
  responses: 'responses',
  relayLog: 'relayLog',
  outbox: 'outbox',
};

let dbPromise = null;

function openDB() {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = (e) => {
      const db = e.target.result;

      if (!db.objectStoreNames.contains(STORES.profile)) {
        db.createObjectStore(STORES.profile, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.requests)) {
        const store = db.createObjectStore(STORES.requests, { keyPath: 'id' });
        store.createIndex('status', 'status', { unique: false });
        store.createIndex('createdAt', 'createdAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.responses)) {
        const store = db.createObjectStore(STORES.responses, { keyPath: 'id' });
        store.createIndex('requestId', 'requestId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.relayLog)) {
        const store = db.createObjectStore(STORES.relayLog, { keyPath: 'id' });
        store.createIndex('timestamp', 'timestamp', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.outbox)) {
        db.createObjectStore(STORES.outbox, { keyPath: 'id' });
      }
    };

    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

  return dbPromise;
}

function tx(storeName, mode = 'readonly') {
  return openDB().then((db) => {
    const transaction = db.transaction(storeName, mode);
    return transaction.objectStore(storeName);
  });
}

function promisifyRequest(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function getProfile() {
  const store = await tx(STORES.profile);
  return promisifyRequest(store.get('local'));
}

export async function saveProfile(profile) {
  const store = await tx(STORES.profile, 'readwrite');
  return promisifyRequest(store.put({ ...profile, id: 'local' }));
}

export async function saveRequest(request) {
  const store = await tx(STORES.requests, 'readwrite');
  return promisifyRequest(store.put(request));
}

export async function getRequest(id) {
  const store = await tx(STORES.requests);
  return promisifyRequest(store.get(id));
}

export async function getAllRequests() {
  const store = await tx(STORES.requests);
  return promisifyRequest(store.getAll());
}

export async function saveResponse(response) {
  const store = await tx(STORES.responses, 'readwrite');
  return promisifyRequest(store.put(response));
}

export async function getResponsesForRequest(requestId) {
  const store = await tx(STORES.responses);
  const index = store.index('requestId');
  return promisifyRequest(index.getAll(requestId));
}

export async function getAllResponses() {
  const store = await tx(STORES.responses);
  return promisifyRequest(store.getAll());
}

export async function addRelayLogEntry(entry) {
  const store = await tx(STORES.relayLog, 'readwrite');
  return promisifyRequest(store.put(entry));
}

export async function getRelayLog(limit = 50) {
  const store = await tx(STORES.relayLog);
  const all = await promisifyRequest(store.getAll());
  return all.sort((a, b) => b.timestamp - a.timestamp).slice(0, limit);
}

export async function addOutbox(item) {
  const store = await tx(STORES.outbox, 'readwrite');
  return promisifyRequest(store.put(item));
}

export async function getOutbox() {
  const store = await tx(STORES.outbox);
  return promisifyRequest(store.getAll());
}

export async function removeOutbox(id) {
  const store = await tx(STORES.outbox, 'readwrite');
  return promisifyRequest(store.delete(id));
}

export function generateId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}
