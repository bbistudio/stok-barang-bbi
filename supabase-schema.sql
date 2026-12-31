-- ============================================================================
-- SUPABASE SCHEMA UNTUK PRODUK STOK BBI
-- Format kolom disamakan 1:1 dengan Google Spreadsheet (STOK_BBI)
-- Jalankan SQL ini di Supabase -> SQL Editor -> New Query -> Run
-- ============================================================================

create table if not exists public.stok_bbi (
  id_sistem text primary key,
  id_foto text default '',
  preview_foto text default '',
  url_foto_drive text default '',
  kode_manual text default '',
  nama_produk text default '',
  kategori text default 'chair',
  type text default 'std product',
  kondisi text default 'barang overall bagus',
  l_cm numeric default 0,
  w_cm numeric default 0,
  h_cm numeric default 0,
  ukuran_lxwxh text default '0x0x0',
  qty integer default 1,
  lokasi text default 'gudang bbi',
  catatan text default '',
  petugas text default 'Tim Gudang BBI',
  waktu_input timestamptz default now(),
  waktu_update timestamptz default now(),
  marked boolean default false,
  edited boolean default false
);

create index if not exists idx_stok_bbi_waktu_update on public.stok_bbi (waktu_update desc);
create index if not exists idx_stok_bbi_kode_manual on public.stok_bbi (kode_manual);

-- Aktifkan RLS & izinkan akses aplikasi (anon) agar semua HP & browser sinkron cepat
alter table public.stok_bbi enable row level security;

drop policy if exists "Allow anon read stok_bbi" on public.stok_bbi;
create policy "Allow anon read stok_bbi"
  on public.stok_bbi for select
  to anon, authenticated
  using (true);

drop policy if exists "Allow anon insert stok_bbi" on public.stok_bbi;
create policy "Allow anon insert stok_bbi"
  on public.stok_bbi for insert
  to anon, authenticated
  with check (true);

drop policy if exists "Allow anon update stok_bbi" on public.stok_bbi;
create policy "Allow anon update stok_bbi"
  on public.stok_bbi for update
  to anon, authenticated
  using (true)
  with check (true);

drop policy if exists "Allow anon delete stok_bbi" on public.stok_bbi;
create policy "Allow anon delete stok_bbi"
  on public.stok_bbi for delete
  to anon, authenticated
  using (true);

-- Bucket Storage untuk foto produk terkompresi (CDN cepat di Web & Android)
insert into storage.buckets (id, name, public)
values ('bbi-fotos', 'bbi-fotos', true)
on conflict (id) do update set public = true;

drop policy if exists "Public read bbi-fotos" on storage.objects;
create policy "Public read bbi-fotos"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'bbi-fotos');

drop policy if exists "Anon upload bbi-fotos" on storage.objects;
create policy "Anon upload bbi-fotos"
  on storage.objects for insert
  to anon, authenticated
  with check (bucket_id = 'bbi-fotos');

drop policy if exists "Anon update bbi-fotos" on storage.objects;
create policy "Anon update bbi-fotos"
  on storage.objects for update
  to anon, authenticated
  using (bucket_id = 'bbi-fotos');
