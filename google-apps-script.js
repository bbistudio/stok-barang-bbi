/**
 * google-apps-script.js
 * Tempel kode ini di Google Spreadsheet -> Extensions -> Apps Script.
 * Deploy sebagai Web App (Execute as: Me, Who has access: Anyone).
 */

const SHEET_NAME = 'STOK_BBI';
const DRIVE_FOLDER_NAME = 'BBI_STOK_FOTO';

function doGet() {
  return jsonResponse(listAllItems());
}

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonResponse({ ok: true, message: 'Web App aktif. Gunakan URL Deploy, bukan tombol Run.' });
    }
    const body = JSON.parse(e.postData.contents || '{}');

    if (body.action === 'ping') {
      return jsonResponse({ ok: true, message: 'pong' });
    }

    if (body.action === 'list') {
      return jsonResponse(listAllItems());
    }

    if (body.action === 'upsert' && body.item) {
      const sheet = getOrCreateSheet();
      const item = body.item;

      let photoUrl = '';
      if (item.photoDataUrl && item.photoDataUrl.startsWith('data:image/')) {
        photoUrl = savePhotoToDrive(item.photoId, item.photoDataUrl);
      }

      const rowValues = [
        item.id,
        item.photoId,
        photoUrl ? `=IMAGE("${photoUrl}")` : '',
        photoUrl || '',
        item.manualCode,
        item.category,
        item.type,
        item.condition,
        item.length,
        item.width,
        item.height,
        item.dimensions,
        item.qty,
        item.location,
        item.notes,
        item.operator,
        item.createdAt,
        item.updatedAt,
        item.productName || '',
      ];

      const existingRow = findRowById(sheet, item.id);
      if (existingRow > 0) {
        // Jika foto baru tidak dikirim saat revisi, pertahankan foto lama
        if (!photoUrl) {
          rowValues[2] = sheet.getRange(existingRow, 3).getFormula() || '';
          rowValues[3] = sheet.getRange(existingRow, 4).getValue() || '';
        }
        sheet.getRange(existingRow, 1, 1, rowValues.length).setValues([rowValues]);
      } else {
        sheet.appendRow(rowValues);
      }

      return jsonResponse({ ok: true, id: item.id, photoUrl });
    }

    if (body.action === 'delete' && body.id) {
      const sheet = getOrCreateSheet();
      const row = findRowById(sheet, body.id);
      if (row > 0) {
        sheet.deleteRow(row);
      }
      return jsonResponse({ ok: true, deleted: body.id });
    }

    return jsonResponse({ ok: false, error: 'Unknown action' });
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err) });
  }
}

function getOrCreateSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheets()[0] || ss.insertSheet(SHEET_NAME);
  if (sheet.getLastRow() === 0) {
    const headers = [
      'ID Sistem',
      'ID Foto',
      'Preview Foto',
      'URL Foto Drive',
      'Kode Manual',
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
      'Nama Produk',
    ];
    sheet.appendRow(headers);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold').setBackground('#eff6ff');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function findRowById(sheet, id) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return -1;
  const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  for (let i = 0; i < ids.length; i++) {
    if (String(ids[i][0]) === String(id)) {
      return i + 2;
    }
  }
  return -1;
}

function savePhotoToDrive(photoId, dataUrl) {
  const folders = DriveApp.getFoldersByName(DRIVE_FOLDER_NAME);
  const folder = folders.hasNext() ? folders.next() : DriveApp.createFolder(DRIVE_FOLDER_NAME);

  const parts = dataUrl.split(',');
  const mimeMatch = parts[0].match(/data:(.*?);base64/);
  const mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';
  const bytes = Utilities.base64Decode(parts[1]);
  const fileName = `${photoId}.jpg`;

  // Hapus file lama dengan nama sama jika ada (revisi foto)
  const existing = folder.getFilesByName(fileName);
  while (existing.hasNext()) {
    existing.next().setTrashed(true);
  }

  const blob = Utilities.newBlob(bytes, mimeType, fileName);
  const file = folder.createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return `https://drive.google.com/uc?export=view&id=${file.getId()}`;
}

function listAllItems() {
  const sheet = getOrCreateSheet();
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return { ok: true, items: [] };

  const rows = sheet.getRange(2, 1, lastRow - 1, 19).getValues();
  const items = rows
    .filter((r) => r[0])
    .map((r) => ({
      id: String(r[0]),
      photoId: String(r[1] || ''),
      photoUrl: String(r[3] || ''),
      manualCode: String(r[4] || ''),
      productName: String(r[18] || ''),
      category: String(r[5] || 'chair'),
      type: String(r[6] || 'std product'),
      condition: String(r[7] || 'barang overall bagus'),
      length: Number(r[8]) || 0,
      width: Number(r[9]) || 0,
      height: Number(r[10]) || 0,
      qty: Math.max(1, Number(r[12]) || 1),
      location: String(r[13] || ''),
      notes: String(r[14] || ''),
      operator: String(r[15] || ''),
      createdAt: r[16] ? new Date(r[16]).toISOString() : new Date().toISOString(),
      updatedAt: r[17] ? new Date(r[17]).toISOString() : new Date().toISOString(),
      syncStatus: 'synced',
    }));

  return { ok: true, items };
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
