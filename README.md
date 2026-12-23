# hris_node

Aplikasi HRIS PSG (Node.js / Express / Handlebars) dengan backend **MariaDB (XAMPP)**.

## Setup

1. Salin `.env.example` menjadi `.env` dan sesuaikan kredensial database / SMTP.
2. Import dump MariaDB ke database `hris_node` (mis. lewat phpMyAdmin atau `mysql -u root hris_node < hris_node_import.sql`).
   Dump selalu diawali `DROP TABLE IF EXISTS` untuk setiap tabel sehingga aman di-import ulang.
3. `npm install`
4. `npm start` → `http://localhost:5010`

## Skema primary key & foreign key

Seluruh tabel master memakai `id BIGINT AUTO_INCREMENT` sebagai primary key.
Kolom referensi dinamai `id_<nama_tabel_yang_dijoin>` (contoh: `m_cabang.id_m_company` → `m_company.id`,
`m_karyawan.id_m_jabatan` → `m_jabatan.id`). Kode lama `kd_*` sudah tidak dipakai.

### Reproduksi migrasi `kd_*` → `id` / `id_<tabel>`

Dari dump lama (berkolom `kd_*`):

```bash
node tools/migrate_kd_to_id.js --dump path/ke/dump_lama.sql
node tools/codemod_kd_to_id.js
node tools/finalize_code_id.js
```

- `tools/migrate_kd_to_id.js` memetakan kode lama ke `id` baru, menulis `tools/kd_to_id_mapping.json`,
  dan memastikan tidak ada kolom `kd_` atau referensi menggantung.
- `tools/codemod_kd_to_id.js` mengubah identifier di `app.js`, `models/`, `views/`, `utils/` berdasarkan mapping.
- `tools/finalize_code_id.js` merapikan pembangkitan id manual (AUTO_INCREMENT), `result.insertId`,
  dan kolom PK tersembunyi di view.
