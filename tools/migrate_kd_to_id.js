/**
 * Migrasi skema MariaDB dari kode lama `kd_*` ke primary key `id` AUTO_INCREMENT
 * dan foreign key `id_<nama_tabel_yang_dijoin>`.
 *
 * Usage:
 *   node tools/migrate_kd_to_id.js                 # migrasi database saat ini
 *   node tools/migrate_kd_to_id.js --dump file.sql  # restore dump mentah dulu, lalu migrasi
 *
 * Skrip ini juga menulis tools/kd_to_id_mapping.json yang dipakai oleh codemod kode.
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const mysql = require('mysql2/promise');
require('dotenv').config();

const MYSQL_CLI = process.env.MYSQL_CLI || 'C:\\xampp\\mysql\\bin\\mysql.exe';
const MAP_DB = 'hris_id_map';
const MAPPING_FILE = path.join(__dirname, 'kd_to_id_mapping.json');

// Kolom referensi dengan akhiran peran (bukan PK langsung dari tabel master)
const EXPLICIT_REF = {
  kd_karyawan_atasan_l: 'm_karyawan',
  kd_karyawan_atasan_tl: 'm_karyawan',
  kd_karyawan_pengganti: 'm_karyawan',
  kd_karyawan_lama: 'm_karyawan',
  kd_karyawan_baru: 'm_karyawan',
  kd_user_input: 'user_master',
  kd_user_update: 'user_master',
  kd_kota_poh: 'm_kota',
  kd_kota_poo: 'm_kota',
  kd_kota_sekolah: 'm_kota',
  kd_kota_kursus: 'm_kota',
  kd_kota_pendidikan: 'm_kota',
  kd_cabang_penerimaan: 'm_cabang',
  kd_cabang_costing: 'm_cabang',
  kd_jabatan_atasan: 'm_jabatan',
  kd_jabatan_assign: 'm_jabatan',
  kd_jabatan_anak: 'm_jabatan',
  kd_pendidikan_terakhir_anak: 'm_pendidikan',
};

function q(conn, sql, params = []) {
  return conn.execute(sql, params).then(([rows]) => rows);
}

function esc(name) {
  return '`' + String(name).replace(/`/g, '``') + '`';
}

async function main() {
  const args = process.argv.slice(2);
  const dumpIdx = args.indexOf('--dump');
  const dumpPath = dumpIdx >= 0 ? args[dumpIdx + 1] : null;

  if (dumpPath) {
    if (!fs.existsSync(dumpPath)) throw new Error('Dump tidak ditemukan: ' + dumpPath);
    console.log('Restore dump:', dumpPath);
    execFileSync(MYSQL_CLI, ['-u', process.env.DATABASE_USER || 'root', '--default-character-set=utf8mb4', '-e',
      `DROP DATABASE IF EXISTS \`${process.env.DATABASE}\`; CREATE DATABASE \`${process.env.DATABASE}\` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;`], { stdio: 'inherit' });
    execFileSync(MYSQL_CLI, ['-u', process.env.DATABASE_USER || 'root', '--default-character-set=utf8mb4', process.env.DATABASE],
      { input: fs.readFileSync(dumpPath), stdio: ['pipe', 'inherit', 'inherit'], maxBuffer: 100 * 1024 * 1024 });
  }

  const conn = await mysql.createConnection({
    host: process.env.DATABASE_HOST || '127.0.0.1',
    user: process.env.DATABASE_USER,
    password: process.env.DATABASE_PASSWORD,
    database: process.env.DATABASE,
    port: parseInt(process.env.DATABASE_PORT, 10) || 3306,
    multipleStatements: false,
    supportBigNumbers: true,
    bigNumberStrings: true,
  });

  try {
    const schema = process.env.DATABASE;
    const cols = await q(conn, `
      SELECT table_name, column_name, column_type, column_key, extra, ordinal_position
      FROM information_schema.columns
      WHERE table_schema = ?
      ORDER BY table_name, ordinal_position
    `, [schema]);
    const byTable = {};
    for (const c of cols) (byTable[c.table_name] ??= []).push(c);
    const tables = Object.keys(byTable);
    console.log(`Tables: ${tables.length}, kd_ columns: ${cols.filter(c => c.column_name.startsWith('kd_')).length}`);

    if (!cols.some(c => c.column_name.startsWith('kd_'))) {
      console.log('Tidak ada kolom kd_ — migrasi tidak diperlukan.');
      return;
    }

    const masters = {};
    for (const t of tables) {
      const pks = byTable[t].filter(c => c.column_key === 'PRI');
      if (pks.length === 1 && pks[0].column_name.startsWith('kd_')) masters[t] = pks[0].column_name;
    }
    const pkToTable = {};
    for (const [t, pk] of Object.entries(masters)) pkToTable[pk] = t;

    const resolveRef = (col) => {
      if (pkToTable[col]) return { table: pkToTable[col], basePk: col };
      if (EXPLICIT_REF[col]) {
        const t = EXPLICIT_REF[col];
        return { table: t, basePk: masters[t] };
      }
      return null;
    };

    // Bangun rencana pemetaan lengkap
    const plan = [];
    for (const c of cols) {
      if (!c.column_name.startsWith('kd_')) continue;
      const isPk = masters[c.table_name] === c.column_name;
      if (isPk) {
        plan.push({ table: c.table_name, old: c.column_name, new: 'id', refTable: null, isPk: true });
        continue;
      }
      const ref = resolveRef(c.column_name);
      let newName;
      if (ref) {
        const suffix = c.column_name.slice(ref.basePk.length);
        newName = `id_${ref.table}${suffix}`;
      } else {
        newName = `id_${c.column_name.slice(3)}`;
      }
      if (byTable[c.table_name].some(x => x.column_name === newName)) newName += '_ref';
      plan.push({ table: c.table_name, old: c.column_name, new: newName, refTable: ref ? ref.table : null, isPk: false });
    }
    // Kolom id_* lama yang sebenarnya menyimpan kd_* (bukan id auto increment)
    if (byTable.users?.some(c => c.column_name === 'id_user_master' && /char|varchar/i.test(c.column_type))) {
      plan.push({ table: 'users', old: 'id_user_master', new: 'id_user_master', refTable: masters.user_master ? 'user_master' : null, isPk: false, legacyIdColumn: true });
    }

    fs.writeFileSync(MAPPING_FILE, JSON.stringify({ masters, columns: plan }, null, 2));
    console.log(`Mapping ditulis: ${MAPPING_FILE} (${plan.length} kolom, ${Object.keys(masters).length} master)`);

    // 1. Tambahkan id AUTO_INCREMENT pada tabel master + tabel staging pemetaan
    await q(conn, `DROP DATABASE IF EXISTS ${esc(MAP_DB)}`);
    await q(conn, `CREATE DATABASE ${esc(MAP_DB)}`);

    for (const [t, pk] of Object.entries(masters)) {
      await q(conn, `ALTER TABLE ${esc(t)} DROP PRIMARY KEY, ADD COLUMN id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY FIRST, ADD COLUMN __old_pk VARCHAR(30) NULL`);
      await q(conn, `UPDATE ${esc(t)} SET __old_pk = TRIM(${esc(pk)})`);
      await q(conn, `CREATE TABLE ${esc(MAP_DB)}.${esc(t)} (old_code BIGINT NOT NULL PRIMARY KEY, new_id BIGINT NOT NULL)`);
      await q(conn, `INSERT INTO ${esc(MAP_DB)}.${esc(t)} (old_code, new_id) SELECT CAST(TRIM(${esc(pk)}) AS UNSIGNED), id FROM ${esc(t)} WHERE TRIM(${esc(pk)}) REGEXP '^[0-9]+$'`);
    }
    console.log('Step 1 selesai: id AUTO_INCREMENT + tabel pemetaan');

    // 2. Jadikan id AUTO_INCREMENT pada tabel yang sudah punya id INT non-auto_increment
    for (const t of tables) {
      const idCol = byTable[t].find(c => c.column_name === 'id' && c.column_key === 'PRI');
      if (idCol && !/auto_increment/i.test(idCol.extra)) {
        await q(conn, `ALTER TABLE ${esc(t)} MODIFY COLUMN id BIGINT NOT NULL AUTO_INCREMENT`);
      }
    }
    console.log('Step 2 selesai: semua id PRIMARY KEY AUTO_INCREMENT');

    // 3. Konversi kolom kd_* non-PK menjadi id_* BIGINT + remap nilai referensi
    let done = 0;
    for (const p of plan.filter(x => !x.isPk)) {
      // Nilai non-numerik (mis. 'administrator' pada kd_user_input) tidak bisa dipetakan ke id numerik
      await q(conn, `UPDATE ${esc(p.table)} SET ${esc(p.old)} = NULL WHERE ${esc(p.old)} IS NOT NULL AND TRIM(${esc(p.old)}) NOT REGEXP '^[0-9]+$'`);
      await q(conn, `ALTER TABLE ${esc(p.table)} CHANGE COLUMN ${esc(p.old)} ${esc(p.new)} BIGINT NULL`);
      if (p.refTable) {
        await q(conn, `UPDATE ${esc(p.table)} c JOIN ${esc(MAP_DB)}.${esc(p.refTable)} m ON c.${esc(p.new)} = m.old_code SET c.${esc(p.new)} = m.new_id`);
      }
      await q(conn, `UPDATE ${esc(p.table)} SET ${esc(p.new)} = NULL WHERE ${esc(p.new)} = 0`);
      // Hapus nilai lama yang tidak punya pasangan id di tabel master (mis. master kosong)
      if (p.refTable) {
        await q(conn, `UPDATE ${esc(p.table)} c LEFT JOIN ${esc(MAP_DB)}.${esc(p.refTable)} m ON m.new_id = c.${esc(p.new)} SET c.${esc(p.new)} = NULL WHERE c.${esc(p.new)} IS NOT NULL AND m.new_id IS NULL`);
      }
      done++;
    }
    console.log(`Step 3 selesai: ${done} kolom referensi dikonversi & dipetakan`);

    // 4. Hapus kolom PK lama kd_* dan kolom sementara
    for (const [t, pk] of Object.entries(masters)) {
      await q(conn, `ALTER TABLE ${esc(t)} DROP COLUMN ${esc(pk)}`);
      await q(conn, `ALTER TABLE ${esc(t)} DROP COLUMN __old_pk`);
    }
    await q(conn, `DROP DATABASE ${esc(MAP_DB)}`);

    // Verifikasi
    const remaining = await q(conn, `SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = ? AND column_name LIKE 'kd_%'`, [schema]);
    const idTables = await q(conn, `SELECT table_name FROM information_schema.columns WHERE table_schema = ? AND column_name = 'id' AND column_key = 'PRI' AND extra LIKE '%auto_increment%'`, [schema]);
    console.log(`VERIFY: sisa kolom kd_ = ${remaining.length}, tabel dengan id AUTO_INCREMENT = ${idTables.length}/${tables.length}`);
    if (remaining.length) {
      console.log(remaining.map(r => `${r.table_name}.${r.column_name}`).join('\n'));
      throw new Error('Masih ada kolom kd_ yang belum dimigrasi');
    }
    const sample = await q(conn, 'SELECT id, username, id_m_karyawan FROM users LIMIT 3');
    console.log('Sample users:', sample);
  } finally {
    await conn.end();
  }
}

main().catch(err => {
  console.error('MIGRATION FAILED:', err);
  process.exit(1);
});
