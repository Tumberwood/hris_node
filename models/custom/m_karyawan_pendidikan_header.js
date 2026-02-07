const db = require('../../utils/db');
const { getUserId } = require('../../utils/asyncContext');  // ambil id_users
const CodeGenerator = require('../../utils/generateCode');   // pastikan path benar
const moment = require('moment');
const e = require('express');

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
    sqlFixed = sqlFixed.replace(/values/i, 'OUTPUT INSERTED.kd_karyawan_pendidikan AS insertId VALUES');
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

exports.getData = async ({ id_header, is_active, userId }) => {
  let rows = [];

  if (id_header > 0) {
    // Bangun kondisi WHERE
    let where = '';
    if (is_active) {
      where = `WHERE a.is_active IN (${is_active})`;
    }

    const sql = `
      SELECT 
        a.*,
        kd_karyawan_pendidikan as id,
        b.nama_kota kota
      FROM m_karyawan_pendidikan as a
      LEFT JOIN m_kota b on b.kd_kota = a.kd_kota_sekolah
      ${where} ${where ? 'AND' : 'WHERE'} kd_karyawan = ? 
    `;

    rows = await queryAsync(sql, [id_header]);
  } else {
    const sql = `
      SELECT 
        a.*,
        kd_karyawan_pendidikan as id,
        b.nama_kota kota
      FROM m_karyawan_pendidikan as a
      LEFT JOIN m_kota b on b.kd_kota = a.kd_kota_sekolah
      where a.created_by = '${userId}' AND kd_karyawan IS NULL AND a.is_active = 1
    `;

    rows = await queryAsync(sql, [id_header]);
  }

  return { m_karyawan_pendidikan: rows };
};

// Ambil satu data untuk edit
exports.getDataById = async (id) => {
  const rows = await queryAsync('SELECT * FROM m_karyawan_pendidikan WHERE kd_karyawan_pendidikan = ?', [id]);
  return rows[0];
};

// Insert data baru dan generate kode otomatis
exports.insertData = async (data, userId) => {
  
  console.log(data);
  
  const row = await queryAsync(`
    SELECT 
      CAST(MAX(CAST(a.kd_karyawan_pendidikan AS BIGINT)) + 1 AS VARCHAR(50)) AS c_id
    FROM m_karyawan_pendidikan a
    `
  );
  
  const id_increment = row[0].c_id || '1';
  console.log('id_increment: '+id_increment);
  
  
  const insert_data = {
    kd_karyawan_pendidikan: id_increment,
    created_by: data.userId,
    start_at: data.start_at,
    kd_karyawan: data.id_header,
    keterangan: data.keterangan,
  };

  const columns = Object.keys(insert_data).join(', ');
  const placeholders = Object.keys(insert_data).map(() => '?').join(', ');
  const values = Object.values(insert_data);

  const sql = `INSERT INTO m_karyawan_pendidikan (${columns}) VALUES (${placeholders})`;
  const result = await queryAsync(sql, values);

  return { id: result.insertId, table: 'm_karyawan_pendidikan' };
};

exports.updateData = async ({ id, field, value }) => {

  console.log("UPDATE:", { id, field, value });

  // Jika kolom adalah tanggal, convert dulu
  if (field === "tgl_pendidikan") {
    value = moment(value, ['DD MMM YYYY', 'YYYY-MM-DD']).format('YYYY-MM-DD');
  }

  // Validasi agar field tidak kosong atau tidak dikenal
  const allowedFields = [
    'pendidikan', 'nama_sekolah', 'kd_kota_sekolah', 'jurusan', 'nilai', 'tahun_awal', 'tahun_akhir',
    'start_at', 'keterangan'
  ];

  if (!allowedFields.includes(field)) {
    throw new Error(`Field '${field}' tidak valid untuk update.`);
  }

  // SQL update 1 kolom dinamis
  const sql = `
    UPDATE m_karyawan_pendidikan 
    SET ${field} = ? 
    WHERE kd_karyawan_pendidikan = ?
  `;

  await queryAsync(sql, [value, id]);

  // Return format tetap sesuai request sebelumnya
  return { 
    id, 
    table: 'm_karyawan_pendidikan',
    updated_field: field,
    new_value: value
  };
};

// Hapus data permanen
exports.deleteData = async (id) => {
  await queryAsync('DELETE FROM m_karyawan_pendidikan WHERE kd_karyawan_pendidikan = ?', [id]);
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.nonaktifData = async ({id}) => {
  // console.log('id: '+id);
  
  await queryAsync('UPDATE m_karyawan_pendidikan SET is_active = 0 WHERE kd_karyawan_pendidikan = ?', [id]);
  return { id, table: 'm_karyawan_pendidikan' };
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.aktifkanData = async (id) => {
  await queryAsync('UPDATE m_karyawan_pendidikan SET is_active = 1 WHERE kd_karyawan_pendidikan = ?', [id]);
};

exports.hapusDraft = async (data) => {
  try {

    // ambil data terbaru berdasarkan created_on untuk validasi
    const lastRow = await queryAsync(`
      SELECT TOP 1 *
      FROM m_karyawan_pendidikan
      WHERE created_by = ?
      AND (kd_karyawan IS NULL OR kd_karyawan = '')
      ORDER BY created_on DESC
    `, [data.userId]);

    if (!lastRow) {
      return { success: false, msg: "Data tidak ditemukan atau tidak memenuhi syarat." };
    }

    // update menjadi nonaktif
    const sql = `
      UPDATE m_karyawan_pendidikan
      SET is_active = 0
      WHERE created_by = ?
      AND is_active = 1
      AND (kd_karyawan IS NULL OR kd_karyawan = '')
    `;

    await queryAsync(sql, [data.userId]);

    return { success: true, msg: "Data berhasil dinonaktifkan." };

  } catch (err) {
    console.error(err);
    return { success: false, msg: "Error saat menonaktifkan data.", err };
  }
};