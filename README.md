# PRODUK STOK BBI

Aplikasi web ringan & cepat untuk pendataan stok barang dan frame (**Bale Bali International / BBI**), dirancang mobile-first agar nyaman dipakai langsung dari HP di gudang maupun dari desktop.

## Fitur Utama
- **Kamera HP & Auto-Kompresi**: Ambil foto langsung dari kamera handphone atau galeri, otomatis dikompresi ke lebar maks `1024px` (JPEG `0.75`) dengan indikator kecepatan & penghematan ukuran.
- **ID Foto Otomatis**: Setiap foto otomatis mendapat `ID Foto` (`BBI-YYMMDD-XXXX`) sehingga foto selalu terhubung dan tampil otomatis di daftar produk, riwayat, lightbox, maupun Google Spreadsheet.
- **Input Lengkap**:
  - Kode Manual
  - Ukuran `L × W × H` (cm)
  - Kategori (`chair`, `sofa`, `table`, `side tbl`, `coffee table`, `sunbed`, `daybed`, `aksesoris`)
  - Type (`std product`, `custom product`, `customer product`, `ex sample showroom`, `sample RND`)
  - Kondisi (`barang overall bagus`, `perlu service anyam`, `anyam ulang`, `bongkar anyam`, `frame tinggal coating`, `service frame`, `jadikan bahan owol²`, dan `manual input`)
- **Edit / Revisi Ulang**: Setiap data stok dapat dibuka dan direvisi kapan saja, tercatat otomatis di riwayat pengerjaan.
- **Auto-Sync Google Spreadsheet**: Menggunakan `google-apps-script.js` untuk mengirim data & foto terkompresi otomatis ke Google Sheets + Google Drive.
- **Export CSV & Backup JSON**: Export cepat format CSV (UTF-8 BOM) untuk Excel/software lain, serta backup/restore JSON lengkap beserta foto.
- **Riwayat Pengerjaan**: Log kronologis untuk setiap input baru, revisi, hapus, sync, dan export.

## Cara Menghubungkan Google Spreadsheet
1. Buka Google Spreadsheet baru atau yang sudah ada.
2. Klik menu **Extensions → Apps Script**.
3. Salin seluruh isi file [`google-apps-script.js`](./google-apps-script.js) ke editor Apps Script, lalu simpan.
4. Klik **Deploy → New deployment → Web app**:
   - *Execute as*: **Me**
   - *Who has access*: **Anyone**
5. Salin **Web App URL**, buka tab **Pengaturan** di aplikasi, tempel URL tersebut, lalu klik **Simpan & Tes Koneksi**.

## Menjalankan Secara Lokal
Karena aplikasi ini murni HTML/CSS/JS tanpa build step, Anda bisa langsung membuka `index.html` di browser atau menjalankan server lokal:
```bash
npx serve .
```
