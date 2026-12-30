/**
 * db.js — Lightweight IndexedDB storage for PRODUK STOK BBI
 * Stores stock items, compressed photos (linked by photoId), and activity history.
 */

const DB_NAME = 'BBIStockDB';
const DB_VERSION = 1;

const BBIStockDB = (() => {
  let dbPromise = null;

  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains('items')) {
          const itemStore = db.createObjectStore('items', { keyPath: 'id' });
          itemStore.createIndex('updatedAt', 'updatedAt', { unique: false });
          itemStore.createIndex('photoId', 'photoId', { unique: false });
        }
        if (!db.objectStoreNames.contains('photos')) {
          db.createObjectStore('photos', { keyPath: 'photoId' });
        }
        if (!db.objectStoreNames.contains('history')) {
          const histStore = db.createObjectStore('history', { keyPath: 'id' });
          histStore.createIndex('timestamp', 'timestamp', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbPromise;
  }

  async function tx(storeName, mode, fn) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(storeName, mode);
      const store = transaction.objectStore(storeName);
      const request = fn(store);
      transaction.oncomplete = () => resolve(request?.result);
      transaction.onerror = () => reject(transaction.error || request?.error);
    });
  }

  return {
    async getAllItems() {
      const items = await tx('items', 'readonly', (s) => s.getAll());
      return (items || []).sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
    },

    async saveItem(item) {
      return tx('items', 'readwrite', (s) => s.put(item));
    },

    async deleteItem(id) {
      return tx('items', 'readwrite', (s) => s.delete(id));
    },

    async savePhoto(photoRecord) {
      return tx('photos', 'readwrite', (s) => s.put(photoRecord));
    },

    async getPhoto(photoId) {
      if (!photoId) return null;
      return tx('photos', 'readonly', (s) => s.get(photoId));
    },

    async getAllPhotosMap() {
      const list = await tx('photos', 'readonly', (s) => s.getAll());
      const map = new Map();
      for (const p of list || []) {
        map.set(p.photoId, p);
      }
      return map;
    },

    async deletePhoto(photoId) {
      if (!photoId) return;
      return tx('photos', 'readwrite', (s) => s.delete(photoId));
    },

    async addHistory(entry) {
      return tx('history', 'readwrite', (s) => s.put(entry));
    },

    async getAllHistory() {
      const list = await tx('history', 'readonly', (s) => s.getAll());
      return (list || []).sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
    },

    async clearHistory() {
      return tx('history', 'readwrite', (s) => s.clear());
    },

    async exportAllData() {
      const [items, photosMap, history] = await Promise.all([
        this.getAllItems(),
        this.getAllPhotosMap(),
        this.getAllHistory(),
      ]);
      const photos = Array.from(photosMap.values());
      return { exportedAt: new Date().toISOString(), items, photos, history };
    },

    async importAllData(payload) {
      const db = await open();
      return new Promise((resolve, reject) => {
        const transaction = db.transaction(['items', 'photos', 'history'], 'readwrite');
        const itemStore = transaction.objectStore('items');
        const photoStore = transaction.objectStore('photos');
        const histStore = transaction.objectStore('history');

        for (const item of payload.items || []) itemStore.put(item);
        for (const photo of payload.photos || []) photoStore.put(photo);
        for (const h of payload.history || []) histStore.put(h);

        transaction.oncomplete = () => resolve(true);
        transaction.onerror = () => reject(transaction.error);
      });
    },
  };
})();
