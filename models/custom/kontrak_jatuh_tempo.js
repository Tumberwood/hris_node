const db = require('../../utils/db');
const moment = require('moment');
const { getUserId } = require('../../utils/asyncContext');  // ambil id_users
const CodeGenerator = require('../../utils/generateCode');   // pastikan path benar
const fs = require("fs");
const path = require("path");
const pdf = require('html-pdf-node');

// Helper Promise wrapper
async function queryAsync(sql, params = []) {
  const pool = await db.getPool();
  const request = pool.request();

  // Bind params seperti MySQL
  params.forEach((p, i) => {
    request.input(`p${i}`, p);
  });

  let paramIndex = 0;
  let sqlFixed = sql.replace(/\?/g, () => `@p${paramIndex++}`);

  // Jika query INSERT dan belum ada OUTPUT INSERTED, tambahkan otomatis
  if (/^\s*insert/i.test(sql) && !/OUTPUT\s+INSERTED/i.test(sql)) {
    // Sisipkan OUTPUT INSERTED.id AS insertId sebelum VALUES
    sqlFixed = sqlFixed.replace(/values/i, 'OUTPUT INSERTED.id AS insertId VALUES');
  }

  const result = await request.query(sqlFixed);

  const queryType = sql.trim().split(' ')[0].toLowerCase();

  if (queryType === 'select') {
    return result.recordset; // Array langsung
  } else if (queryType === 'insert') {
    // Assign insertId otomatis jika ada OUTPUT INSERTED.id
    const insertId = result.recordset?.[0]?.insertId ?? null;
    return {
      insertId,
      affectedRows: result.rowsAffected[0] || 0
    };
  } else if (queryType === 'update' || queryType === 'delete') {
    return { affectedRows: result.rowsAffected[0] || 0 };
  } else {
    return result;
  }
}

// Ambil semua data aktif
exports.getData = async (data = {}) => {
  let where = '';
  if (data.is_active) {
    where = `WHERE a.is_active IN (${data.is_active}) AND a.is_confirm = 1`;
  }

  const rows = await queryAsync(`
  SELECT 
    a.*,
    FORMAT(a.tanggal_mulai, 'dd MMM yyyy') tgl_mulai,
    FORMAT(a.tanggal_selesai, 'dd MMM yyyy') tgl_selesai,
    atasan_l.nama_karyawan atasan_l,
    atasan_tl.nama_karyawan atasan_tl,
    b.nama_jabatan jabatan,
    d.nama_cabang cabang,
    m_karyawan.nama_karyawan kandidat
  FROM hris_kontrak_kerja a
  LEFT JOIN m_karyawan atasan_l ON atasan_l.kd_karyawan = a.kd_karyawan_atasan_l
  LEFT JOIN m_karyawan atasan_tl ON atasan_tl.kd_karyawan = a.kd_karyawan_atasan_tl
  LEFT JOIN m_karyawan ON m_karyawan.kd_karyawan = a.kd_karyawan
  LEFT JOIN m_jabatan b ON b.kd_jabatan = a.kd_jabatan
  LEFT JOIN m_cabang d ON d.kd_cabang = a.kd_cabang
  ${where}
  ORDER BY a.id ASC
  `);
  return { kontrak_jatuh_tempo_table: rows };
};

// Ambil satu data untuk edit
exports.getDataById = async (id) => {
  const rows = await queryAsync('SELECT * FROM hris_kontrak_kerja WHERE id = ?', [id]);
  return rows[0];
};

// Insert data baru dan generate kode otomatis
exports.insertData = async (data, userId) => {
  var { start_at} = data;

  // 1. Insert data dulu
  const insert_data = {
    created_by: userId,
    start_at: start_at,
    kd_karyawan: data.kd_karyawan,
    kd_divisi: data.kd_divisi,
    kd_departement: data.kd_departement,
    kd_level_karyawan: data.kd_level_karyawan,
    kd_jabatan: data.kd_jabatan,
    kd_cabang: data.kd_cabang,
    kd_status_karyawan: data.kd_status_karyawan,
    keputusan: data.keputusan,
    jenis: data.jenis,
    tanggal_mulai: moment(data.tanggal_mulai, 'DD MMM YYYY').format('YYYY-MM-DD'),
    tanggal_selesai: moment(data.tanggal_selesai, 'DD MMM YYYY').format('YYYY-MM-DD'),
    kd_karyawan_atasan_l: data.kd_karyawan_atasan_l,
    kd_karyawan_atasan_tl: data.kd_karyawan_atasan_tl ?? '0',
    kd_kota_poh: data.kd_kota_poh,
    keterangan: data.keterangan,
  };

  const columns = Object.keys(insert_data).join(', ');
  const placeholders = Object.keys(insert_data).map(() => '?').join(', ');
  const values = Object.values(insert_data);

  const sql = `INSERT INTO hris_kontrak_kerja (${columns}) VALUES (${placeholders})`;
  const result = await queryAsync(sql, values);

  // 2. Generate kode otomatis setelah insert
  try {
    const generator = new CodeGenerator('hris_kontrak_kerja'); // cukup nama tabel
    await generator.generate(result.insertId, { state: 1 }); // state 1 itu untuk generate kode | state 0 tidak generate kode atau bisa hapus saja coding generate codenya
  } catch (err) {
    console.error('Generate kode gagal:', err);
  }

  
  return { id: result.insertId, table: 'hris_kontrak_kerja' };
};

// Update data yang sudah ada
exports.updateData = async (id, data) => {
  var { start_at} = data;

  // 1. update data dulu
  const update_data = {
    start_at: start_at,
    kelanjutan_kontrak: data.kelanjutan_kontrak,
  };

  const setClause = Object.keys(update_data).map(key => `${key} = ?`).join(', ');
  const values = [...Object.values(update_data), id];

  const sql = `UPDATE hris_kontrak_kerja SET ${setClause} WHERE id = ?`;
  await queryAsync(sql, values);
  return { id, table: 'hris_kontrak_kerja' };
};

// Hapus data permanen
exports.deleteData = async (id) => {
  await queryAsync('DELETE FROM hris_kontrak_kerja WHERE id = ?', [id]);
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.nonaktifData = async (id) => {
  await queryAsync('UPDATE hris_kontrak_kerja SET is_active = 0 WHERE id = ?', [id]);
  return { id, table: 'hris_kontrak_kerja' };
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.aktifkanData = async (id) => {
  await queryAsync('UPDATE hris_kontrak_kerja SET is_active = 1 WHERE id = ?', [id]);
};