/**
 * app.js — PRODUK STOK BBI
 * Lightweight, fast stock & frame inventory app with auto-compressed camera photos,
 * auto ID Foto linking, Google Sheets auto-sync, CSV export, and activity history.
 */

(() => {
  'use strict';

  const SETTINGS_KEY = 'bbi_stok_settings_v1';
  const DEFAULT_GAS_URL = 'https://script.google.com/macros/s/AKfycbxK2WI8JlyEr2oxfHrRSrh6eqDlBhxpYwqpTbtsN8Nbx7d8pl6ndiCNlIe7mW7v38jd/exec';
  const DEFAULT_SUPABASE_URL = '';
  const DEFAULT_SUPABASE_KEY = '';

  const state = {
    items: [],
    photos: new Map(),
    history: [],
    settings: {
      userName: 'Tim Gudang BBI',
      supabaseUrl: DEFAULT_SUPABASE_URL,
      supabaseKey: DEFAULT_SUPABASE_KEY,
      gasUrl: DEFAULT_GAS_URL,
      autoSync: true,
      syncPhoto: true,
    },
    editingId: null,
    pendingPhoto: null, // { photoId, dataUrl, originalSize, compressedSize }
    activeView: 'home',
    editFilterTab: 'all', // 'all' | 'unedited' | 'edited'
  };

  function isVerifiedItem(it) {
    if (!it) return false;
    const hasCode = Boolean(String(it.manualCode || '').trim());
    const hasName = Boolean(String(it.productName || '').trim());
    const hasDims = Number(it.length) > 0 && Number(it.width) > 0 && Number(it.height) > 0;
    return hasCode && hasName && hasDims;
  }

  function isEditedItem(it) {
    if (!it) return false;
    if (isVerifiedItem(it)) return true;
    if (it.edited === true) return true;
    const loc = String(it.location || '').trim().toLowerCase();
    if (loc === 'gudang bbi') return true;
    if (it.createdAt && it.updatedAt) {
      return new Date(it.updatedAt).getTime() - new Date(it.createdAt).getTime() > 1000;
    }
    return false;
  }

  // ---------- DOM Helpers ----------
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  function showProgress(active) {
    const el = $('#top-progress');
    if (active) el.classList.add('active');
    else el.classList.remove('active');
  }

  function toast(message, type = 'info', duration = 2600) {
    const container = $('#toast-container');
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateY(-6px)';
      el.style.transition = 'all 0.18s ease';
      setTimeout(() => el.remove(), 200);
    }, duration);
  }

  function formatBytes(bytes) {
    if (!bytes) return '0 KB';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  function formatTimeAgo(iso) {
    const diff = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
    if (diff < 60) return 'Baru saja';
    if (diff < 3600) return `${Math.floor(diff / 60)} mnt lalu`;
    if (diff < 86400) return `${Math.floor(diff / 3600)} jam lalu`;
    return new Date(iso).toLocaleDateString('id-ID', { day: '2-digit', month: 'short' });
  }

  function generatePhotoId() {
    const now = new Date();
    const yy = String(now.getFullYear()).slice(-2);
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
    return `BBI-${yy}${mm}${dd}-${rand}`;
  }

  function codeToPhotoId(code) {
    const clean = String(code || '')
      .trim()
      .toUpperCase()
      .replace(/[\/\\:*?"<>|]/g, '-');
    if (!clean) return '';
    return clean.startsWith('BBI-') ? clean : `BBI-${clean}`;
  }

  function generateId() {
    return `stk_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function resolvePhotoSrc(item) {
    if (!item) return '';
    const localPhoto = state.photos.get(item.photoId);
    if (localPhoto?.dataUrl) return localPhoto.dataUrl;
    if (!item.photoUrl) return '';
    const m = item.photoUrl.match(/[?&]id=([^&]+)/) || item.photoUrl.match(/\/d\/([^/=]+)/);
    if (m) {
      return `https://lh3.googleusercontent.com/d/${m[1]}=w600`;
    }
    return item.photoUrl;
  }

  function resolvePhotoByHistory(h) {
    if (h.photoId) {
      const local = state.photos.get(h.photoId);
      if (local?.dataUrl) return local.dataUrl;
      const item = state.items.find((it) => it.photoId === h.photoId || it.id === h.itemId);
      if (item) return resolvePhotoSrc(item);
    }
    return '';
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // ---------- Settings ----------
  function loadSettings() {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        state.settings = { ...state.settings, ...parsed };
        if (!state.settings.gasUrl) {
          state.settings.gasUrl = DEFAULT_GAS_URL;
        }
      }
    } catch (_) {}
    applySettingsToUI();
  }

  function saveSettings() {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(state.settings));
    applySettingsToUI();
  }

  function applySettingsToUI() {
    const name = state.settings.userName || 'Tim Gudang BBI';
    $('#user-display-name').textContent = name;
    $('#setting-user-name').value = name;
    if ($('#setting-supabase-url')) $('#setting-supabase-url').value = state.settings.supabaseUrl || '';
    if ($('#setting-supabase-key')) $('#setting-supabase-key').value = state.settings.supabaseKey || '';
    $('#setting-gas-url').value = state.settings.gasUrl || '';
    $('#setting-autosync').checked = !!state.settings.autoSync;
    $('#setting-sync-photo').checked = !!state.settings.syncPhoto;

    const initials = name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0].toUpperCase())
      .join('');
    $('#avatar-initials').textContent = initials || 'BB';

    const pill = $('#sync-pill');
    if (useSupabase()) {
      pill.textContent = state.settings.autoSync ? '⚡ Supabase' : 'Supabase';
      pill.className = 'sync-pill online';
    } else if (state.settings.gasUrl) {
      pill.textContent = state.settings.autoSync ? '● Live' : 'Siap Sync';
      pill.className = 'sync-pill online';
    } else {
      pill.textContent = 'Lokal';
      pill.className = 'sync-pill offline';
    }
  }

  function useSupabase() {
    return Boolean(
      String(state.settings.supabaseUrl || '').trim() &&
      String(state.settings.supabaseKey || '').trim()
    );
  }

  function hasRemoteBackend() {
    return useSupabase() || Boolean(String(state.settings.gasUrl || '').trim());
  }

  // ---------- Navigation ----------
  function navigate(viewName) {
    state.activeView = viewName;
    $$('.view').forEach((v) => v.classList.remove('active'));
    $(`#view-${viewName}`).classList.add('active');

    $$('.nav-item').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.nav === viewName);
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // ---------- Image Compression (Max 800px longest side, adaptive JPEG ~0.68) ----------
  async function compressImageFile(file) {
    const t0 = performance.now();
    showProgress(true);
    const objUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = reject;
        image.src = objUrl;
      });

      const maxDim = 800;
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        if (width >= height) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
      }

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, width, height);

      let quality = 0.68;
      let compressedDataUrl = canvas.toDataURL('image/jpeg', quality);
      let compressedSize = Math.round((compressedDataUrl.length * 3) / 4);

      // Jika masih > 90 KB, turunkan kualitas sedikit agar upload/sync tetap ngebut
      if (compressedSize > 90 * 1024) {
        quality = 0.55;
        compressedDataUrl = canvas.toDataURL('image/jpeg', quality);
        compressedSize = Math.round((compressedDataUrl.length * 3) / 4);
      }

      const ms = Math.round(performance.now() - t0);

      return {
        dataUrl: compressedDataUrl,
        originalSize: file.size,
        compressedSize,
        ms,
      };
    } finally {
      URL.revokeObjectURL(objUrl);
      showProgress(false);
    }
  }

  async function handlePhotoInput(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    try {
      const result = await compressImageFile(file);
      const photoId = $('#field-photo-id').value || generatePhotoId();
      $('#field-photo-id').value = photoId;

      state.pendingPhoto = {
        photoId,
        dataUrl: result.dataUrl,
        originalSize: result.originalSize,
        compressedSize: result.compressedSize,
        updatedAt: new Date().toISOString(),
      };

      setPhotoPreview(result.dataUrl, `${formatBytes(result.originalSize)} → ${formatBytes(result.compressedSize)} (${result.ms}ms)`);
      toast(`Foto terkompresi ${formatBytes(result.compressedSize)} dalam ${result.ms}ms`, 'success');
    } catch (err) {
      console.error(err);
      toast('Gagal memproses foto', 'error');
    }
  }

  function setPhotoPreview(dataUrl, badgeText = '') {
    const img = $('#photo-preview');
    const placeholder = $('#photo-placeholder');
    const badge = $('#compress-badge');
    const wrap = $('#photo-preview-wrap');

    if (dataUrl) {
      img.src = dataUrl;
      img.classList.remove('hidden');
      placeholder.classList.add('hidden');
      wrap.classList.remove('empty');
      if (badgeText) {
        badge.textContent = badgeText;
        badge.classList.remove('hidden');
      } else {
        badge.classList.add('hidden');
      }
    } else {
      img.src = '';
      img.classList.add('hidden');
      placeholder.classList.remove('hidden');
      wrap.classList.add('empty');
      badge.classList.add('hidden');
    }
  }

  // ---------- Modal Add / Edit (Revisi) ----------
  function openModalForNew() {
    state.editingId = null;
    state.pendingPhoto = null;
    $('#modal-title').textContent = 'Input Stok Baru';
    $('#btn-submit-item').textContent = 'Simpan Stok';
    $('#btn-delete-item').classList.add('hidden');

    $('#stock-form').reset();
    $('#field-id').value = '';
    $('#field-photo-id').value = '';
    $('#field-qty').value = 1;
    $('#field-location').value = 'gudang bbi';
    $('#manual-condition-wrap').classList.add('hidden');
    $('#manual-location-wrap').classList.add('hidden');
    setPhotoPreview(null);

    $('#item-modal').classList.remove('hidden');
  }

  function openModalForEdit(itemId) {
    const item = state.items.find((x) => x.id === itemId);
    if (!item) return;

    state.editingId = item.id;
    state.pendingPhoto = null;

    $('#modal-title').textContent = `Revisi Stok — ${item.manualCode}`;
    $('#btn-submit-item').textContent = 'Simpan Revisi';
    $('#btn-delete-item').classList.remove('hidden');

    $('#field-id').value = item.id;
    $('#field-manual-code').value = (item.manualCode || '').toUpperCase();
    $('#field-photo-id').value = codeToPhotoId(item.manualCode) || item.photoId || '';
    $('#field-product-name').value = item.productName || '';
    $('#field-l').value = item.length ?? '';
    $('#field-w').value = item.width ?? '';
    $('#field-h').value = item.height ?? '';
    $('#field-category').value = item.category || 'chair';
    $('#field-type').value = item.type || 'std product';

    const standardConditions = [
      'barang overall bagus',
      'perlu service anyam',
      'anyam ulang',
      'bongkar anyam',
      'frame tinggal coating',
      'frame sudah tercoating',
      'service frame',
      'jadikan bahan owol²',
    ];

    if (standardConditions.includes(item.condition)) {
      $('#field-condition').value = item.condition;
      $('#manual-condition-wrap').classList.add('hidden');
      $('#field-condition-manual').value = '';
    } else {
      $('#field-condition').value = 'manual input';
      $('#manual-condition-wrap').classList.remove('hidden');
      $('#field-condition-manual').value = item.condition || '';
    }

    $('#field-qty').value = item.qty || 1;
    const standardLocations = ['gudang bbi', 'bbi', 'showroom bbi'];
    const targetLocation = isEditedItem(item) ? (item.location || 'gudang bbi') : 'gudang bbi';
    if (standardLocations.includes(targetLocation.toLowerCase())) {
      $('#field-location').value = targetLocation.toLowerCase();
      $('#manual-location-wrap').classList.add('hidden');
      $('#field-location-manual').value = '';
      $('#field-location-manual').required = false;
    } else {
      $('#field-location').value = 'manual input';
      $('#manual-location-wrap').classList.remove('hidden');
      $('#field-location-manual').value = targetLocation;
      $('#field-location-manual').required = true;
    }
    $('#field-notes').value = item.notes || '';

    const imgSrc = resolvePhotoSrc(item);
    const localPhoto = state.photos.get(item.photoId);
    if (localPhoto?.dataUrl) {
      setPhotoPreview(localPhoto.dataUrl, `ID: ${item.photoId} (${formatBytes(localPhoto.compressedSize)})`);
    } else if (imgSrc) {
      setPhotoPreview(imgSrc, `ID: ${item.photoId} (Cloud)`);
    } else {
      setPhotoPreview(null);
    }

    $('#item-modal').classList.remove('hidden');
  }

  function closeModal() {
    $('#item-modal').classList.add('hidden');
  }

  async function handleFormSubmit(e) {
    e.preventDefault();
    const isEdit = Boolean(state.editingId);
    const existing = isEdit ? state.items.find((x) => x.id === state.editingId) : null;

    const condSelect = $('#field-condition').value;
    const conditionValue =
      condSelect === 'manual input'
        ? ($('#field-condition-manual').value.trim() || 'manual input')
        : condSelect;

    const manualCode = $('#field-manual-code').value.trim().toUpperCase();
    const productName = $('#field-product-name').value.trim();
    const photoId = codeToPhotoId(manualCode) || generatePhotoId();
    const now = new Date().toISOString();
    const locSelect = $('#field-location').value;
    const rawLocation =
      locSelect === 'manual input'
        ? ($('#field-location-manual').value.trim() || 'gudang bbi')
        : locSelect;
    // Produk yang sudah di-edit otomatis dipindahkan ke gudang bbi
    const finalLocation = isEdit ? (rawLocation || 'gudang bbi') : rawLocation;

    const item = {
      id: existing ? existing.id : generateId(),
      photoId,
      photoUrl: existing?.photoUrl || '',
      manualCode,
      productName,
      length: Number($('#field-l').value) || 0,
      width: Number($('#field-w').value) || 0,
      height: Number($('#field-h').value) || 0,
      category: $('#field-category').value,
      type: $('#field-type').value,
      condition: conditionValue,
      qty: Math.max(1, Number($('#field-qty').value) || 1),
      location: finalLocation,
      notes: $('#field-notes').value.trim(),
      operator: state.settings.userName || 'Tim Gudang BBI',
      createdAt: existing ? existing.createdAt : now,
      updatedAt: now,
      edited: isEdit ? true : Boolean(existing?.edited),
      marked: Boolean(existing?.marked),
      syncStatus: 'pending',
    };

    showProgress(true);
    try {
      if (state.pendingPhoto) {
        state.pendingPhoto.photoId = photoId;
        await BBIStockDB.savePhoto(state.pendingPhoto);
        state.photos.set(photoId, state.pendingPhoto);
      } else if (existing && existing.photoId && existing.photoId !== photoId) {
        const oldPhoto = state.photos.get(existing.photoId);
        if (oldPhoto) {
          const movedPhoto = { ...oldPhoto, photoId, updatedAt: now };
          await BBIStockDB.savePhoto(movedPhoto);
          state.photos.set(photoId, movedPhoto);
        }
      }

      await BBIStockDB.saveItem(item);

      const histEntry = {
        id: `hist_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        action: isEdit ? 'Revisi Stok' : 'Input Baru',
        itemId: item.id,
        photoId: item.photoId,
        manualCode: item.manualCode,
        summary: `${item.category} • ${item.condition} (${item.length}×${item.width}×${item.height} cm)`,
        operator: item.operator,
        timestamp: now,
      };
      await BBIStockDB.addHistory(histEntry);

      await reloadData();
      closeModal();
      toast(isEdit ? `Revisi ${item.manualCode} tersimpan` : `Stok ${item.manualCode} tersimpan`, 'success');

      if (hasRemoteBackend() && state.settings.autoSync && navigator.onLine) {
        syncAllPending(true);
      }
    } catch (err) {
      console.error(err);
      toast('Gagal menyimpan data', 'error');
    } finally {
      showProgress(false);
    }
  }

  async function handleDeleteItem() {
    if (!state.editingId) return;
    const item = state.items.find((x) => x.id === state.editingId);
    if (!item) return;

    if (!confirm(`Hapus stok "${item.manualCode}" (${item.photoId})?`)) return;

    showProgress(true);
    try {
      await BBIStockDB.deleteItem(item.id);
      if (item.photoId) await BBIStockDB.deletePhoto(item.photoId);

      await BBIStockDB.addHistory({
        id: `hist_${Date.now()}`,
        action: 'Hapus Stok',
        itemId: item.id,
        photoId: item.photoId,
        manualCode: item.manualCode,
        summary: `${item.category} dihapus dari daftar`,
        operator: state.settings.userName,
        timestamp: new Date().toISOString(),
      });

      await reloadData();
      closeModal();
      toast(`Stok ${item.manualCode} dihapus`, 'info');

      if (state.settings.autoSync && navigator.onLine) {
        if (useSupabase()) {
          supabaseDelete(item.id).catch(() => {});
        } else if (state.settings.gasUrl) {
          fetch(state.settings.gasUrl, {
            method: 'POST',
            mode: 'no-cors',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify({ action: 'delete', id: item.id }),
          }).catch(() => {});
        }
      }
    } finally {
      showProgress(false);
    }
  }

  // ---------- Supabase REST + Storage (Format 1:1 Google Sheet) ----------
  function sbHeaders(extra = {}) {
    const key = state.settings.supabaseKey.trim();
    return {
      apikey: key,
      Authorization: `Bearer ${key}`,
      ...extra,
    };
  }

  function sbBaseUrl() {
    return state.settings.supabaseUrl.trim().replace(/\/+$/, '');
  }

  function itemToSupabaseRow(item, photoUrlOverride) {
    const photoUrl = photoUrlOverride ?? item.photoUrl ?? '';
    return {
      id_sistem: item.id,
      id_foto: item.photoId || codeToPhotoId(item.manualCode) || '',
      preview_foto: photoUrl ? `=IMAGE("${photoUrl}")` : '',
      url_foto_drive: photoUrl,
      kode_manual: item.manualCode || '',
      nama_produk: item.productName || '',
      kategori: item.category || 'chair',
      type: item.type || 'std product',
      kondisi: item.condition || 'barang overall bagus',
      l_cm: Number(item.length) || 0,
      w_cm: Number(item.width) || 0,
      h_cm: Number(item.height) || 0,
      ukuran_lxwxh: `${Number(item.length) || 0}x${Number(item.width) || 0}x${Number(item.height) || 0}`,
      qty: Math.max(1, Number(item.qty) || 1),
      lokasi: item.location || '',
      catatan: item.notes || '',
      petugas: item.operator || 'Tim Gudang BBI',
      waktu_input: item.createdAt || new Date().toISOString(),
      waktu_update: item.updatedAt || new Date().toISOString(),
      marked: Boolean(item.marked),
      edited: Boolean(item.edited),
    };
  }

  function supabaseRowToItem(r) {
    return {
      id: String(r.id_sistem),
      photoId: String(r.id_foto || ''),
      photoUrl: String(r.url_foto_drive || ''),
      manualCode: String(r.kode_manual || ''),
      productName: String(r.nama_produk || ''),
      category: String(r.kategori || 'chair'),
      type: String(r.type || 'std product'),
      condition: String(r.kondisi || 'barang overall bagus'),
      length: Number(r.l_cm) || 0,
      width: Number(r.w_cm) || 0,
      height: Number(r.h_cm) || 0,
      qty: Math.max(1, Number(r.qty) || 1),
      location: String(r.lokasi || ''),
      notes: String(r.catatan || ''),
      operator: String(r.petugas || ''),
      createdAt: r.waktu_input || '',
      updatedAt: r.waktu_update || '',
      marked: Boolean(r.marked),
      edited: Boolean(r.edited),
      syncStatus: 'synced',
    };
  }

  async function uploadPhotoToSupabase(photoId, dataUrl) {
    if (!dataUrl || !dataUrl.startsWith('data:image/')) return '';
    const base64 = dataUrl.split(',')[1];
    const bin = atob(base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const blob = new Blob([bytes], { type: 'image/jpeg' });
    const safeName = encodeURIComponent(`${photoId}.jpg`);

    const res = await fetch(`${sbBaseUrl()}/storage/v1/object/bbi-fotos/${safeName}`, {
      method: 'POST',
      headers: sbHeaders({
        'Content-Type': 'image/jpeg',
        'x-upsert': 'true',
      }),
      body: blob,
    });
    if (!res.ok) throw new Error(`Storage HTTP ${res.status}`);
    return `${sbBaseUrl()}/storage/v1/object/public/bbi-fotos/${safeName}?v=${Date.now()}`;
  }

  async function supabaseUpsert(item) {
    let photoUrl = item.photoUrl || '';
    const localPhoto = state.settings.syncPhoto ? state.photos.get(item.photoId) : null;
    if (localPhoto?.dataUrl && (!photoUrl || photoUrl.includes('supabase.co') || item.syncStatus === 'pending')) {
      try {
        photoUrl = await uploadPhotoToSupabase(item.photoId || codeToPhotoId(item.manualCode), localPhoto.dataUrl);
      } catch (photoErr) {
        console.warn('Supabase photo upload warning:', photoErr);
      }
    }

    const row = itemToSupabaseRow(item, photoUrl);
    const res = await fetch(`${sbBaseUrl()}/rest/v1/stok_bbi?on_conflict=id_sistem`, {
      method: 'POST',
      headers: sbHeaders({
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=minimal',
      }),
      body: JSON.stringify(row),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(`Supabase HTTP ${res.status}: ${txt}`);
    }
    item.photoUrl = photoUrl;
    item.syncStatus = 'synced';
    await BBIStockDB.saveItem(item);
    return true;
  }

  async function supabaseDelete(id) {
    const res = await fetch(`${sbBaseUrl()}/rest/v1/stok_bbi?id_sistem=eq.${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: sbHeaders(),
    });
    return res.ok;
  }

  async function pullFromSupabase(silent = false, force = false) {
    const res = await fetch(`${sbBaseUrl()}/rest/v1/stok_bbi?select=*&order=waktu_update.desc`, {
      method: 'GET',
      headers: sbHeaders(),
    });
    if (!res.ok) return 0;
    const rows = await res.json().catch(() => null);
    if (!Array.isArray(rows)) return 0;

    const remoteItems = rows.map(supabaseRowToItem);
    const sig = remoteItems.map((it) => `${it.id}@${it.updatedAt}@${it.marked ? 1 : 0}`).join('|');
    if (!force && sig === lastRemoteSignature) return 0;
    lastRemoteSignature = sig;

    const localMap = new Map(state.items.map((it) => [it.id, it]));
    const remoteMap = new Map(remoteItems.map((it) => [it.id, it]));
    let merged = 0;

    for (const remote of remoteItems) {
      const local = localMap.get(remote.id);
      const remoteTime = new Date(remote.updatedAt || 0).getTime();
      const localTime = local ? new Date(local.updatedAt || 0).getTime() : 0;

      if (!local) {
        await BBIStockDB.saveItem(remote);
        merged++;
      } else if (local.syncStatus === 'synced' && (remoteTime > localTime + 1000 || remote.marked !== Boolean(local.marked))) {
        await BBIStockDB.saveItem(remote);
        merged++;
      }
    }

    for (const local of state.items) {
      if (local.syncStatus === 'synced' && !remoteMap.has(local.id)) {
        await BBIStockDB.deleteItem(local.id);
        if (local.photoId) await BBIStockDB.deletePhoto(local.photoId);
        merged++;
      }
    }

    if (merged > 0) {
      await reloadData();
      if (!silent) toast(`Supabase sync: ${merged} perubahan`, 'success');
    }
    return merged;
  }

  // ---------- Auto-Sync Router (Supabase utama, Google Sheet cadangan) ----------
  async function syncSingleItem(item, silent = false) {
    if (!hasRemoteBackend()) return false;
    const pill = $('#sync-pill');
    const iconSync = $('#icon-sync');
    pill.textContent = 'Syncing...';
    pill.className = 'sync-pill syncing';
    iconSync.classList.add('spin');
    showProgress(true);

    try {
      if (useSupabase()) {
        await supabaseUpsert(item);
        await reloadData();
        if (!silent) toast(`Tersinkron ke Supabase: ${item.manualCode}`, 'success');
        return true;
      }
      const photo = state.settings.syncPhoto ? state.photos.get(item.photoId) : null;
      const payload = {
        action: 'upsert',
        item: {
          ...item,
          dimensions: `${item.length}x${item.width}x${item.height}`,
          photoDataUrl: photo?.dataUrl || '',
        },
      };

      let res;
      try {
        res = await fetch(state.settings.gasUrl, {
          method: 'POST',
          redirect: 'follow',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify(payload),
        });
      } catch (corsErr) {
        // Fallback no-cors untuk browser HP yang memblokir redirect response
        await fetch(state.settings.gasUrl, {
          method: 'POST',
          mode: 'no-cors',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify(payload),
        });
        item.syncStatus = 'synced';
        await BBIStockDB.saveItem(item);
        await reloadData();
        if (!silent) toast(`Terkirim ke Google Sheet: ${item.manualCode}`, 'success');
        return true;
      }

      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json().catch(() => ({ ok: true }));
      if (data && data.ok === false) throw new Error(data.error || 'Sync failed');

      item.syncStatus = 'synced';
      if (data?.photoUrl) item.photoUrl = data.photoUrl;
      await BBIStockDB.saveItem(item);
      await reloadData();
      if (!silent) toast(`Tersinkron ke Google Sheet: ${item.manualCode}`, 'success');
      return true;
    } catch (err) {
      console.error('Sync error:', err);
      item.syncStatus = 'error';
      await BBIStockDB.saveItem(item);
      await reloadData();
      pill.textContent = 'Sync Error';
      pill.className = 'sync-pill error';
      if (!silent) toast(`Gagal sync: ${err.message || 'cek koneksi/URL'}`, 'error');
      return false;
    } finally {
      iconSync.classList.remove('spin');
      showProgress(false);
      applySettingsToUI();
    }
  }

  let lastRemoteSignature = '';

  async function pullFromSheets(silent = false, force = false) {
    if (useSupabase()) {
      try {
        return await pullFromSupabase(silent, force);
      } catch (err) {
        console.warn('Pull from Supabase skipped:', err);
        return 0;
      }
    }
    if (!state.settings.gasUrl) return 0;
    try {
      let res = await fetch(`${state.settings.gasUrl}?t=${Date.now()}`, {
        method: 'GET',
        redirect: 'follow',
      });
      if (!res.ok) {
        res = await fetch(state.settings.gasUrl, {
          method: 'POST',
          redirect: 'follow',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({ action: 'list' }),
        });
      }
      if (!res.ok) return 0;
      const data = await res.json().catch(() => null);
      if (!data || !data.ok || !Array.isArray(data.items)) return 0;

      const sig = data.items.map((it) => `${it.id}@${it.updatedAt || ''}`).join('|');
      if (!force && sig === lastRemoteSignature) {
        return 0;
      }
      lastRemoteSignature = sig;

      const localMap = new Map(state.items.map((it) => [it.id, it]));
      const remoteMap = new Map(data.items.map((it) => [it.id, it]));
      let merged = 0;

      for (const remote of data.items) {
        const local = localMap.get(remote.id);
        const remoteTime = new Date(remote.updatedAt || 0).getTime();
        const localTime = local ? new Date(local.updatedAt || 0).getTime() : 0;

        if (!local) {
          await BBIStockDB.saveItem(remote);
          merged++;
        } else if (local.syncStatus === 'synced' && remoteTime > localTime + 2000) {
          // Jangan pernah menurunkan status item yang sudah terverifikasi/dinamai/ditandai di perangkat ini
          const mergedItem = {
            ...remote,
            marked: Boolean(local.marked),
            edited: Boolean(local.edited || remote.edited),
            productName: remote.productName || local.productName || '',
            length: Number(remote.length) > 0 ? remote.length : (local.length || 0),
            width: Number(remote.width) > 0 ? remote.width : (local.width || 0),
            height: Number(remote.height) > 0 ? remote.height : (local.height || 0),
            location: remote.location || local.location || '',
          };
          await BBIStockDB.saveItem(mergedItem);
          merged++;
        } else if (remote.photoUrl && !local.photoUrl) {
          // Jangan timpa hasil edit lokal; cukup lengkapi URL foto Drive jika belum ada
          local.photoUrl = remote.photoUrl;
          await BBIStockDB.saveItem(local);
          merged++;
        }
      }

      // Hapus item lokal yang sudah dihapus di Google Sheet oleh perangkat lain
      for (const local of state.items) {
        if (local.syncStatus === 'synced' && !remoteMap.has(local.id)) {
          await BBIStockDB.deleteItem(local.id);
          if (local.photoId) await BBIStockDB.deletePhoto(local.photoId);
          merged++;
        }
      }

      if (merged > 0) {
        await reloadData();
        if (!silent) toast(`Live sync: ${merged} perubahan diterapkan`, 'success');
      }
      return merged;
    } catch (err) {
      console.warn('Pull from sheets skipped:', err);
      return 0;
    }
  }

  let isSyncRunning = false;
  let syncQueued = false;

  async function syncAllPending(silent = false) {
    if (isSyncRunning) {
      syncQueued = true;
      return;
    }
    if (!hasRemoteBackend()) {
      if (!silent) {
        toast('Isi Supabase atau URL Google Apps Script di Pengaturan terlebih dahulu', 'error');
        navigate('settings');
      }
      return;
    }

    isSyncRunning = true;
    syncQueued = false;
    try {
      const pending = state.items.filter((i) => i.syncStatus !== 'synced');
      if (!silent || pending.length > 0) showProgress(true);
      let ok = 0;
      for (const item of pending) {
        const success = await syncSingleItem(item, true);
        if (success) ok++;
      }

      const pulled = await pullFromSheets(true, !silent);

      if (pending.length > 0) {
        await BBIStockDB.addHistory({
          id: `hist_${Date.now()}`,
          action: 'Sync Google Sheet',
          itemId: '',
          photoId: '',
          manualCode: `${ok}/${pending.length} item`,
          summary: `Sinkronisasi selesai (${ok} terkirim, ${pulled} masuk)`,
          operator: state.settings.userName,
          timestamp: new Date().toISOString(),
        });
        await reloadData();
      }

      if (!silent) {
        if (pending.length === 0 && pulled === 0) {
          toast('Semua data sudah tersinkronisasi', 'success');
        } else {
          toast(`Sync selesai: ${ok} terkirim, ${pulled} masuk`, ok === pending.length ? 'success' : 'error');
        }
      }
    } finally {
      isSyncRunning = false;
      showProgress(false);
      if (syncQueued) {
        syncQueued = false;
        syncAllPending(true);
      }
    }
  }

  // ---------- CSV Export & JSON Backup ----------
  function csvCell(val) {
    const s = String(val ?? '').replace(/"/g, '""');
    return `"${s}"`;
  }

  async function exportCSV() {
    if (state.items.length === 0) {
      toast('Belum ada data stok untuk di-export', 'info');
      return;
    }
    showProgress(true);

    const headers = [
      'ID Foto',
      'Kode Manual',
      'Nama Produk',
      'Kategori',
      'Type',
      'Kondisi',
      'L (cm)',
      'W (cm)',
      'H (cm)',
      'Ukuran LxWxH',
      'Qty',
      'Lokasi',
      'Catatan',
      'Petugas',
      'Waktu Input',
      'Waktu Update',
      'Status Sync',
    ];

    const rows = state.items.map((it) => [
      it.photoId,
      it.manualCode,
      it.productName || '',
      it.category,
      it.type,
      it.condition,
      it.length,
      it.width,
      it.height,
      `${it.length}x${it.width}x${it.height}`,
      it.qty,
      it.location,
      it.notes,
      it.operator,
      it.createdAt,
      it.updatedAt,
      it.syncStatus,
    ]);

    const csvContent =
      '\uFEFF' +
      [headers, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dateStr = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `stok-bbi-${dateStr}.csv`;
    a.click();
    URL.revokeObjectURL(url);

    await BBIStockDB.addHistory({
      id: `hist_${Date.now()}`,
      action: 'Export CSV',
      itemId: '',
      photoId: '',
      manualCode: `${state.items.length} baris`,
      summary: `Download file stok-bbi-${dateStr}.csv`,
      operator: state.settings.userName,
      timestamp: new Date().toISOString(),
    });
    await reloadData();

    setTimeout(() => showProgress(false), 350);
    toast(`Export CSV berhasil (${state.items.length} item)`, 'success');
  }

  async function backupJSON() {
    showProgress(true);
    try {
      const data = await BBIStockDB.exportAllData();
      const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `backup-stok-bbi-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast('Backup JSON + Foto berhasil diunduh', 'success');
    } finally {
      showProgress(false);
    }
  }

  async function restoreJSON(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    showProgress(true);
    try {
      const text = await file.text();
      const payload = JSON.parse(text);
      await BBIStockDB.importAllData(payload);
      await reloadData();
      toast(`Restore berhasil (${payload.items?.length || 0} produk)`, 'success');
    } catch (err) {
      console.error(err);
      toast('File backup JSON tidak valid', 'error');
    } finally {
      showProgress(false);
    }
  }

  // ---------- Rendering ----------
  function renderHome() {
    const total = state.items.length;
    const verified = state.items.filter(isVerifiedItem).length;
    const needProcess = total - verified;

    $('#stat-total').textContent = total;
    $('#stat-good').textContent = verified;
    $('#stat-service').textContent = needProcess;

    const pendingCount = state.items.filter((i) => i.syncStatus !== 'synced').length;
    const badge = $('#pending-badge');
    if (pendingCount > 0) {
      badge.textContent = pendingCount;
      badge.classList.remove('hidden');
    } else {
      badge.classList.add('hidden');
    }

    // Recent Activity (top 5)
    const recentContainer = $('#home-recent-list');
    const recent = state.history.slice(0, 5);
    if (recent.length === 0) {
      recentContainer.innerHTML = '<div class="empty-state-mini">Belum ada aktivitas input stok.</div>';
    } else {
      recentContainer.innerHTML = recent
        .map((h) => renderHistoryRow(h))
        .join('');
    }

    // Category Chart
    $('#chart-total-label').textContent = `${total} item`;
    const chartEl = $('#category-chart');
    if (total === 0) {
      chartEl.innerHTML = '<div class="empty-state-mini">Tambahkan stok untuk melihat grafik kategori.</div>';
    } else {
      const counts = {};
      for (const item of state.items) {
        counts[item.category] = (counts[item.category] || 0) + 1;
      }
      const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]);
      const maxVal = sorted[0][1] || 1;
      chartEl.innerHTML = sorted
        .map(([cat, count]) => {
          const pct = Math.round((count / maxVal) * 100);
          return `
            <div class="chart-row">
              <div class="chart-label">${escapeHtml(cat)}</div>
              <div class="chart-track"><div class="chart-fill" style="width:${pct}%"></div></div>
              <div class="chart-count">${count}</div>
            </div>
          `;
        })
        .join('');
    }
  }

  function renderHistoryRow(h) {
    const thumbSrc = resolvePhotoByHistory(h);
    const thumbHtml = thumbSrc
      ? `<img class="activity-thumb" src="${thumbSrc}" alt="${escapeHtml(h.photoId)}" loading="lazy" referrerpolicy="no-referrer" />`
      : `<div class="activity-thumb">📦</div>`;

    return `
      <div class="activity-item" data-item-id="${escapeHtml(h.itemId || '')}">
        ${thumbHtml}
        <div class="activity-info">
          <div class="activity-title">${escapeHtml(h.action)} — ${escapeHtml(h.manualCode || '-')}</div>
          <div class="activity-sub">${escapeHtml(h.summary)}</div>
        </div>
        <div class="activity-time">
          <div>${formatTimeAgo(h.timestamp)}</div>
          <div>${escapeHtml(h.operator || '')}</div>
        </div>
      </div>
    `;
  }

  function renderProducts() {
    const q = $('#search-input').value.trim().toLowerCase();
    const cat = $('#filter-category').value;
    const typ = $('#filter-type').value;
    const cond = $('#filter-condition').value;

    const standardConditions = [
      'barang overall bagus',
      'perlu service anyam',
      'anyam ulang',
      'bongkar anyam',
      'frame tinggal coating',
      'frame sudah tercoating',
      'service frame',
      'jadikan bahan owol²',
    ];

    const baseFiltered = state.items.filter((it) => {
      if (cat && it.category !== cat) return false;
      if (typ && it.type !== typ) return false;
      if (cond) {
        if (cond === 'manual') {
          if (standardConditions.includes(it.condition)) return false;
        } else if (it.condition !== cond) {
          return false;
        }
      }
      if (q) {
        const hay = `${it.manualCode} ${it.productName || ''} ${it.photoId} ${it.category} ${it.type} ${it.condition} ${it.location} ${it.notes}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const uneditedCount = baseFiltered.filter((it) => !isVerifiedItem(it)).length;
    const editedCount = baseFiltered.filter((it) => isVerifiedItem(it)).length;

    const countAllEl = $('#tab-count-all');
    const countUneditedEl = $('#tab-count-unedited');
    const countEditedEl = $('#tab-count-edited');
    if (countAllEl) countAllEl.textContent = baseFiltered.length;
    if (countUneditedEl) countUneditedEl.textContent = uneditedCount;
    if (countEditedEl) countEditedEl.textContent = editedCount;

    const filtered = baseFiltered.filter((it) => {
      if (state.editFilterTab === 'unedited') return !isVerifiedItem(it);
      if (state.editFilterTab === 'edited') return isVerifiedItem(it);
      return true;
    });

    const needMoveCount = baseFiltered.filter(
      (it) => isEditedItem(it) && String(it.location || '').trim().toLowerCase() !== 'gudang bbi'
    ).length;
    const moveBtn = $('#btn-move-gudang-bbi');
    if (moveBtn) {
      moveBtn.classList.toggle('hidden', needMoveCount === 0);
    }

    $('#products-count').textContent = `${filtered.length} produk`;
    const listEl = $('#products-list');

    if (filtered.length === 0) {
      listEl.innerHTML = '<div class="section-card empty-state-mini">Tidak ada produk yang cocok.</div>';
      return;
    }

    listEl.innerHTML = filtered
      .map((it) => {
        const imgSrc = resolvePhotoSrc(it);
        const photoHtml = imgSrc
          ? `<img class="product-photo" src="${imgSrc}" alt="${escapeHtml(it.photoId)}" loading="lazy" referrerpolicy="no-referrer" data-lightbox="${escapeHtml(it.id)}" />`
          : `<div class="product-photo">No Foto</div>`;

        const condClass = it.condition === 'barang overall bagus' ? 'cond-good' : 'cond-warn';
        const syncClass = it.syncStatus === 'synced' ? 'sync-ok' : 'sync-pending';
        const syncLabel = it.syncStatus === 'synced' ? 'Synced' : 'Pending';
        const isMarked = Boolean(it.marked);

        return `
          <article class="product-card ${isMarked ? 'is-marked' : ''}" data-card-edit="${escapeHtml(it.id)}">
            <div class="product-header">
              ${photoHtml}
              <div class="product-head-info">
                <div class="product-top">
                  <span class="product-code">${escapeHtml(it.manualCode)}</span>
                  <span class="tag ${syncClass}">${syncLabel}</span>
                </div>
                <div class="product-photo-id">${escapeHtml(codeToPhotoId(it.manualCode) || it.photoId)}</div>
                ${it.productName ? `<div class="product-name">${escapeHtml(it.productName)}</div>` : ''}
              </div>
            </div>
            <div class="product-meta-block">
              <div class="product-tags">
                <span class="tag">${escapeHtml(it.category)}</span>
                <span class="tag">${escapeHtml(it.type)}</span>
                <span class="tag ${condClass}">${escapeHtml(it.condition)}</span>
                <span class="tag ${isVerifiedItem(it) ? 'sync-ok' : 'sync-pending'}">${isVerifiedItem(it) ? 'Terverifikasi' : 'Belum Lengkap'}</span>
              </div>
              <div class="product-dims">
                📐 ${it.length || 0} × ${it.width || 0} × ${it.height || 0} cm • Qty: ${it.qty || 1}
                ${it.location ? ` • 📍 ${escapeHtml(it.location)}` : ''}
              </div>
            </div>
            <div class="product-actions">
              <span class="activity-time">${formatTimeAgo(it.updatedAt)}</span>
              <div class="product-action-btns">
                <button type="button" class="btn-mark-done ${isMarked ? 'active' : ''}" data-mark="${escapeHtml(it.id)}">${isMarked ? '✓ Tertandai' : '○ Tandai'}</button>
                <button type="button" class="btn-edit-sm" data-edit="${escapeHtml(it.id)}">Edit</button>
              </div>
            </div>
          </article>
        `;
      })
      .join('');
  }

  function renderHistory() {
    const container = $('#full-history-list');
    if (state.history.length === 0) {
      container.innerHTML = '<div class="empty-state-mini">Belum ada riwayat pengerjaan.</div>';
      return;
    }
    container.innerHTML = state.history.map((h) => renderHistoryRow(h)).join('');
  }

  let currentZoom = 1;

  function applyLightboxZoom() {
    const img = $('#lightbox-img');
    const level = $('#zoom-level');
    if (img) {
      img.style.transform = `scale(${currentZoom})`;
      img.style.cursor = currentZoom > 1 ? 'zoom-out' : 'zoom-in';
    }
    if (level) level.textContent = `${Math.round(currentZoom * 100)}%`;
  }

  function openLightbox(itemId) {
    const item = state.items.find((x) => x.id === itemId);
    if (!item) return;
    const imgSrc = resolvePhotoSrc(item);
    if (!imgSrc) return;

    currentZoom = 1;
    applyLightboxZoom();
    $('#lightbox-title').textContent = `${item.manualCode} (${codeToPhotoId(item.manualCode) || item.photoId})`;
    $('#lightbox-img').src = imgSrc;
    $('#lightbox-meta').textContent = `${item.category} • ${item.type} • ${item.condition} • ${item.length}×${item.width}×${item.height} cm`;
    $('#lightbox-modal').classList.remove('hidden');
  }

  async function reloadData() {
    const [items, photos, history] = await Promise.all([
      BBIStockDB.getAllItems(),
      BBIStockDB.getAllPhotosMap(),
      BBIStockDB.getAllHistory(),
    ]);
    state.items = items;
    state.photos = photos;
    state.history = history;

    renderHome();
    renderProducts();
    renderHistory();
  }

  // ---------- Event Listeners ----------
  function bindEvents() {
    // Bottom nav & quick links
    document.addEventListener('click', (e) => {
      const navBtn = e.target.closest('[data-nav]');
      if (navBtn) {
        navigate(navBtn.dataset.nav);
        return;
      }

      const lbEl = e.target.closest('[data-lightbox]');
      if (lbEl) {
        openLightbox(lbEl.dataset.lightbox);
        return;
      }

      const markBtn = e.target.closest('[data-mark]');
      if (markBtn) {
        const id = markBtn.dataset.mark;
        const it = state.items.find((x) => x.id === id);
        if (it) {
          it.marked = !it.marked;
          it.updatedAt = new Date().toISOString();
          it.syncStatus = 'pending';
          BBIStockDB.saveItem(it).then(() => {
            renderProducts();
            toast(it.marked ? `${it.manualCode} ditandai terinput` : `Tanda ${it.manualCode} dilepas`, 'info', 1600);
            if (state.settings.autoSync && hasRemoteBackend() && navigator.onLine) {
              syncAllPending(true);
            }
          });
        }
        return;
      }

      const editBtn = e.target.closest('[data-edit]');
      if (editBtn) {
        openModalForEdit(editBtn.dataset.edit);
        return;
      }

      const cardEl = e.target.closest('[data-card-edit]');
      if (cardEl) {
        openModalForEdit(cardEl.dataset.cardEdit);
        return;
      }

      const actItem = e.target.closest('.activity-item[data-item-id]');
      if (actItem && actItem.dataset.itemId) {
        openModalForEdit(actItem.dataset.itemId);
        return;
      }

      const editTabBtn = e.target.closest('[data-edit-tab]');
      if (editTabBtn) {
        state.editFilterTab = editTabBtn.dataset.editTab;
        $$('.edit-tab').forEach((b) => b.classList.toggle('active', b === editTabBtn));
        renderProducts();
        return;
      }

      const metricCard = e.target.closest('.metric-card[data-filter]');
      if (metricCard) {
        const f = metricCard.dataset.filter;
        $('#filter-condition').value = '';
        state.editFilterTab = f === 'service' ? 'unedited' : f === 'bagus' ? 'edited' : 'all';
        $$('.edit-tab').forEach((b) => b.classList.toggle('active', b.dataset.editTab === state.editFilterTab));
        navigate('products');
        renderProducts();
      }
    });

    $('#btn-fab-add').addEventListener('click', openModalForNew);
    $('#btn-hero-add').addEventListener('click', openModalForNew);
    $('#btn-close-modal').addEventListener('click', closeModal);
    $('#item-modal').addEventListener('click', (e) => {
      if (e.target.id === 'item-modal') closeModal();
    });
    $('#btn-close-lightbox').addEventListener('click', () => $('#lightbox-modal').classList.add('hidden'));
    $('#lightbox-modal').addEventListener('click', (e) => {
      if (e.target.id === 'lightbox-modal') $('#lightbox-modal').classList.add('hidden');
    });
    $('#btn-zoom-in').addEventListener('click', () => {
      currentZoom = Math.min(3, +(currentZoom + 0.5).toFixed(1));
      applyLightboxZoom();
    });
    $('#btn-zoom-out').addEventListener('click', () => {
      currentZoom = Math.max(1, +(currentZoom - 0.5).toFixed(1));
      applyLightboxZoom();
    });
    $('#lightbox-img').addEventListener('click', () => {
      currentZoom = currentZoom >= 2.5 ? 1 : +(currentZoom + 1).toFixed(1);
      applyLightboxZoom();
    });
    $('#photo-preview').addEventListener('click', () => {
      if (state.editingId) openLightbox(state.editingId);
    });

    // Ukuran L, W, H otomatis kosong saat diklik jika bernilai 0
    ['#field-l', '#field-w', '#field-h'].forEach((sel) => {
      const el = $(sel);
      if (!el) return;
      el.addEventListener('focus', () => {
        if (el.value === '0') el.value = '';
      });
    });

    $('#btn-profile').addEventListener('click', () => navigate('settings'));
    $('#btn-quick-menu').addEventListener('click', () => navigate('products'));

    // Photo inputs
    $('#input-camera').addEventListener('change', handlePhotoInput);
    $('#input-gallery').addEventListener('change', handlePhotoInput);

    // Kode Manual auto-uppercase + preview ID Foto mengikuti Kode Manual
    $('#field-manual-code').addEventListener('input', (e) => {
      const upper = e.target.value.toUpperCase();
      if (e.target.value !== upper) e.target.value = upper;
      $('#field-photo-id').value = codeToPhotoId(upper);
    });

    // Condition & Location manual input toggle
    $('#field-condition').addEventListener('change', (e) => {
      const isManual = e.target.value === 'manual input';
      $('#manual-condition-wrap').classList.toggle('hidden', !isManual);
      $('#field-condition-manual').required = isManual;
    });
    $('#field-location').addEventListener('change', (e) => {
      const isManual = e.target.value === 'manual input';
      $('#manual-location-wrap').classList.toggle('hidden', !isManual);
      $('#field-location-manual').required = isManual;
    });

    // Form submit & delete
    $('#stock-form').addEventListener('submit', handleFormSubmit);
    $('#btn-delete-item').addEventListener('click', handleDeleteItem);

    // Search & Filters
    $('#search-input').addEventListener('input', renderProducts);
    $('#filter-category').addEventListener('change', renderProducts);
    $('#filter-type').addEventListener('change', renderProducts);
    $('#filter-condition').addEventListener('change', renderProducts);

    // Sync & Export
    $('#btn-move-gudang-bbi')?.addEventListener('click', async () => {
      const targets = state.items.filter(
        (it) => isEditedItem(it) && String(it.location || '').trim().toLowerCase() !== 'gudang bbi'
      );
      if (targets.length === 0) return;
      showProgress(true);
      const now = new Date().toISOString();
      for (const it of targets) {
        it.location = 'gudang bbi';
        it.updatedAt = now;
        it.syncStatus = 'pending';
        await BBIStockDB.saveItem(it);
      }
      await reloadData();
      showProgress(false);
      toast(`${targets.length} produk dipindahkan ke gudang bbi`, 'success');
      if (hasRemoteBackend() && state.settings.autoSync && navigator.onLine) {
        syncAllPending(true);
      }
    });

    $('#btn-sync-now').addEventListener('click', () => syncAllPending(false));
    $('#btn-sync-all').addEventListener('click', () => syncAllPending(false));
    $('#btn-export-top').addEventListener('click', exportCSV);
    $('#btn-export-products').addEventListener('click', exportCSV);
    $('#btn-export-csv-settings').addEventListener('click', exportCSV);
    $('#btn-backup-json').addEventListener('click', backupJSON);
    $('#input-restore-json').addEventListener('change', restoreJSON);

    // Settings
    $('#btn-save-profile').addEventListener('click', () => {
      state.settings.userName = $('#setting-user-name').value.trim() || 'Tim Gudang BBI';
      saveSettings();
      toast('Nama petugas disimpan', 'success');
    });

    $('#btn-save-supabase')?.addEventListener('click', async () => {
      state.settings.supabaseUrl = $('#setting-supabase-url').value.trim().replace(/\/+$/, '');
      state.settings.supabaseKey = $('#setting-supabase-key').value.trim();
      state.settings.autoSync = $('#setting-autosync').checked;
      saveSettings();

      if (!useSupabase()) {
        toast('Isi Supabase URL dan Anon Public Key terlebih dahulu', 'error');
        return;
      }

      showProgress(true);
      try {
        const res = await fetch(`${sbBaseUrl()}/rest/v1/stok_bbi?select=id_sistem&limit=1`, {
          headers: sbHeaders(),
        });
        if (res.ok) {
          toast('Koneksi Supabase berhasil! Menarik data...', 'success');
          lastRemoteSignature = '';
          await syncAllPending(false);
        } else {
          const msg = await res.text().catch(() => '');
          toast(`Supabase HTTP ${res.status}: pastikan sudah jalankan supabase-schema.sql`, 'error', 4000);
          console.error(msg);
        }
      } catch (err) {
        toast('Gagal menghubungi Supabase (cek URL/Key)', 'error');
      } finally {
        showProgress(false);
      }
    });

    $('#btn-migrate-supabase')?.addEventListener('click', async () => {
      state.settings.supabaseUrl = $('#setting-supabase-url').value.trim().replace(/\/+$/, '');
      state.settings.supabaseKey = $('#setting-supabase-key').value.trim();
      saveSettings();

      if (!useSupabase()) {
        toast('Simpan Supabase URL & Anon Key terlebih dahulu', 'error');
        return;
      }

      showProgress(true);
      try {
        if (state.items.length === 0 && state.settings.gasUrl) {
          const res = await fetch(`${state.settings.gasUrl}?t=${Date.now()}`, { redirect: 'follow' });
          const data = await res.json().catch(() => null);
          if (data?.ok && Array.isArray(data.items)) {
            for (const item of data.items) {
              await BBIStockDB.saveItem(item);
            }
            await reloadData();
          }
        }

        if (state.items.length === 0) {
          toast('Tidak ada data untuk dimigrasi', 'info');
          return;
        }

        let ok = 0;
        for (const item of state.items) {
          try {
            await supabaseUpsert(item);
            ok++;
          } catch (err) {
            console.error('Migrate item failed:', item.id, err);
          }
        }
        await reloadData();
        toast(`Migrasi selesai: ${ok}/${state.items.length} produk masuk ke Supabase`, 'success', 3500);
      } finally {
        showProgress(false);
      }
    });

    $('#btn-save-sync').addEventListener('click', async () => {
      state.settings.gasUrl = $('#setting-gas-url').value.trim();
      state.settings.autoSync = $('#setting-autosync').checked;
      state.settings.syncPhoto = $('#setting-sync-photo').checked;
      saveSettings();

      if (!state.settings.gasUrl) {
        toast('URL Web App dikosongkan (Mode Lokal)', 'info');
        return;
      }

      showProgress(true);
      try {
        const res = await fetch(state.settings.gasUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({ action: 'ping' }),
        });
        if (res.ok) toast('Koneksi Google Spreadsheet berhasil!', 'success');
        else toast(`Server merespon HTTP ${res.status}`, 'error');
      } catch (err) {
        toast('Gagal menghubungi URL Apps Script', 'error');
      } finally {
        showProgress(false);
      }
    });

    $('#setting-autosync').addEventListener('change', (e) => {
      state.settings.autoSync = e.target.checked;
      saveSettings();
    });

    $('#btn-clear-history').addEventListener('click', async () => {
      if (!confirm('Bersihkan semua log riwayat pengerjaan?')) return;
      await BBIStockDB.clearHistory();
      await reloadData();
      toast('Riwayat dibersihkan', 'info');
    });
  }

  // ---------- PWA & Service Worker ----------
  let deferredPrompt = null;

  function setupPWA() {
    if ('serviceWorker' in navigator) {
      let refreshing = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!refreshing) {
          refreshing = true;
          window.location.reload();
        }
      });
      navigator.serviceWorker.register('./sw.js').then((reg) => {
        reg.update();
      }).catch((err) => {
        console.warn('SW registration failed:', err);
      });
    }

    const installBtn = $('#btn-install-pwa');
    const installHint = $('#pwa-install-hint');

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredPrompt = e;
      if (installBtn) installBtn.classList.remove('hidden');
    });

    if (installBtn) {
      installBtn.addEventListener('click', async () => {
        if (!deferredPrompt) return;
        deferredPrompt.prompt();
        const { outcome } = await deferredPrompt.userChoice;
        deferredPrompt = null;
        if (outcome === 'accepted') {
          installBtn.classList.add('hidden');
          if (installHint) installHint.textContent = 'Aplikasi berhasil di-install di perangkat Anda!';
          toast('Aplikasi Stok BBI terpasang!', 'success');
        }
      });
    }

    window.addEventListener('appinstalled', () => {
      deferredPrompt = null;
      if (installBtn) installBtn.classList.add('hidden');
      if (installHint) installHint.textContent = 'Aplikasi sudah terpasang di perangkat ini.';
    });
  }

  // ---------- Init ----------
  async function init() {
    loadSettings();
    bindEvents();
    setupPWA();
    await reloadData();

    const canAutoSync = () =>
      state.settings.autoSync &&
      hasRemoteBackend() &&
      navigator.onLine &&
      document.visibilityState === 'visible' &&
      $('#item-modal').classList.contains('hidden');

    if (state.settings.autoSync && hasRemoteBackend() && navigator.onLine) {
      syncAllPending(true);
    }
    window.addEventListener('online', () => {
      if (canAutoSync()) syncAllPending(true);
    });
    document.addEventListener('visibilitychange', () => {
      if (canAutoSync()) syncAllPending(true);
    });
    setInterval(() => {
      if (canAutoSync()) syncAllPending(true);
    }, 20000);
  }

  document.addEventListener('DOMContentLoaded', init);
})();
