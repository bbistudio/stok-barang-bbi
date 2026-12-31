/**
 * firebase-sync.js — Real-time Cloud Firestore Sync (Google Sheet-compatible schema)
 * Uses Firebase Modular SDK v10 via CDN (zero build step, works on GitHub Pages & Android PWA).
 */

window.BBIFirebase = (() => {
  const SDK_BASE = 'https://www.gstatic.com/firebasejs/10.14.1';
  const COLLECTION_NAME = 'stok_bbi';

  let sdk = null;
  let app = null;
  let auth = null;
  let db = null;
  let unsubSnapshot = null;
  let currentConfigKey = '';

  async function loadSDK() {
    if (sdk) return sdk;
    const [appMod, authMod, fsMod] = await Promise.all([
      import(`${SDK_BASE}/firebase-app.js`),
      import(`${SDK_BASE}/firebase-auth.js`),
      import(`${SDK_BASE}/firebase-firestore.js`),
    ]);
    sdk = { ...appMod, ...authMod, ...fsMod };
    return sdk;
  }

  function isValidConfig(cfg) {
    return Boolean(cfg && cfg.apiKey && cfg.projectId && cfg.appId);
  }

  function toFirestoreDoc(item, photoDataUrl = '') {
    const l = Number(item.length) || 0;
    const w = Number(item.width) || 0;
    const h = Number(item.height) || 0;
    return {
      id: String(item.id),
      photoId: String(item.photoId || ''),
      photoUrl: String(item.photoUrl || ''),
      photoDataUrl: String(photoDataUrl || item.photoDataUrl || ''),
      manualCode: String(item.manualCode || ''),
      productName: String(item.productName || ''),
      category: String(item.category || 'chair'),
      type: String(item.type || 'std product'),
      condition: String(item.condition || 'barang overall bagus'),
      length: l,
      width: w,
      height: h,
      dimensions: `${l}x${w}x${h}`,
      qty: Math.max(1, Number(item.qty) || 1),
      location: String(item.location || ''),
      notes: String(item.notes || ''),
      operator: String(item.operator || ''),
      createdAt: String(item.createdAt || new Date().toISOString()),
      updatedAt: String(item.updatedAt || new Date().toISOString()),
      edited: Boolean(item.edited),
      marked: Boolean(item.marked),
    };
  }

  async function connect(config, { onSnapshotItems, onError, onReady } = {}) {
    if (!isValidConfig(config)) {
      disconnect();
      return false;
    }

    const configKey = `${config.projectId}:${config.apiKey}`;
    if (db && currentConfigKey === configKey && unsubSnapshot) {
      return true;
    }

    disconnect();
    const s = await loadSDK();
    const appName = `bbi_${config.projectId}`;
    const existingApp = s.getApps().find((a) => a.name === appName);
    app = existingApp || s.initializeApp(config, appName);
    auth = s.getAuth(app);
    db = s.getFirestore(app);
    currentConfigKey = configKey;

    if (!auth.currentUser) {
      await s.signInAnonymously(auth);
    }

    const colRef = s.collection(db, COLLECTION_NAME);
    const q = s.query(colRef, s.orderBy('updatedAt', 'desc'));

    unsubSnapshot = s.onSnapshot(
      q,
      (snapshot) => {
        const changes = snapshot.docChanges().map((ch) => ({
          type: ch.type, // 'added' | 'modified' | 'removed'
          data: { ...ch.doc.data(), id: ch.doc.id, syncStatus: 'synced' },
        }));
        if (onSnapshotItems) onSnapshotItems(changes, snapshot.size);
      },
      (err) => {
        console.error('Firestore listener error:', err);
        if (onError) onError(err);
      }
    );

    if (onReady) onReady();
    return true;
  }

  function disconnect() {
    if (unsubSnapshot) {
      unsubSnapshot();
      unsubSnapshot = null;
    }
    db = null;
    currentConfigKey = '';
  }

  function isConnected() {
    return Boolean(db && unsubSnapshot);
  }

  async function upsertItem(item, photoDataUrl = '') {
    if (!db) throw new Error('Firebase belum terhubung');
    const s = await loadSDK();
    const ref = s.doc(db, COLLECTION_NAME, String(item.id));
    const payload = toFirestoreDoc(item, photoDataUrl);
    await s.setDoc(ref, payload, { merge: true });
    return true;
  }

  async function deleteItem(id) {
    if (!db) throw new Error('Firebase belum terhubung');
    const s = await loadSDK();
    await s.deleteDoc(s.doc(db, COLLECTION_NAME, String(id)));
    return true;
  }

  async function migrateBatch(items, photosMap) {
    if (!db) throw new Error('Firebase belum terhubung');
    const s = await loadSDK();
    const chunkSize = 400;
    let total = 0;

    for (let i = 0; i < items.length; i += chunkSize) {
      const batch = s.writeBatch(db);
      const chunk = items.slice(i, i + chunkSize);
      for (const item of chunk) {
        const photo = photosMap.get(item.photoId);
        const ref = s.doc(db, COLLECTION_NAME, String(item.id));
        batch.set(ref, toFirestoreDoc(item, photo?.dataUrl || ''), { merge: true });
        total++;
      }
      await batch.commit();
    }
    return total;
  }

  return {
    isValidConfig,
    connect,
    disconnect,
    isConnected,
    upsertItem,
    deleteItem,
    migrateBatch,
  };
})();
