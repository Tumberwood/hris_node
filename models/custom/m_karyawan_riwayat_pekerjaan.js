const db = require('../../utils/db');
const { getUserId } = require('../../utils/asyncContext');  // ambil id_users
const CodeGenerator = require('../../utils/generateCode');   // pastikan path benar
const moment = require('moment');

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
    sqlFixed = sqlFixed.replace(/values/i, 'OUTPUT INSERTED.kd_karyawan_riwayat_pekerjaan AS insertId VALUES');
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

exports.getData = async ({ id_header, is_active }) => {
  if (is_active) {
    where = `WHERE a.is_active IN (${is_active})`;
  }
  const sql = `
    SELECT 
      a.*,
      FORMAT(tgl_mulai, 'dd MMM yyyy') AS tanggal_mulai,
      FORMAT(tgl_berakhir, 'dd MMM yyyy') AS tanggal_berakhir,
      kd_karyawan_riwayat_pekerjaan as id
    FROM m_karyawan_riwayat_pekerjaan as a
    ${where} AND kd_karyawan = ? 
    ORDER BY a.kd_karyawan_riwayat_pekerjaan ASC
  `;

  const rows = await queryAsync(sql, [id_header]);

  return { m_karyawan_riwayat_pekerjaan: rows };
};

// Ambil satu data untuk edit
exports.getDataById = async (id) => {
  const rows = await queryAsync('SELECT * FROM m_karyawan_riwayat_pekerjaan WHERE kd_karyawan_riwayat_pekerjaan = ?', [id]);
  return rows[0];
};

// Insert data baru dan generate kode otomatis
exports.insertData = async (data, userId) => {
  
  const row = await queryAsync(`
    SELECT 
      CAST(MAX(CAST(a.kd_karyawan_riwayat_pekerjaan AS BIGINT)) + 1 AS VARCHAR(50)) AS c_id
    FROM m_karyawan_riwayat_pekerjaan a
    `
  );
  
  const id_increment = row[0].c_id || '1';
  console.log('id_increment: '+id_increment);
  
  
  const insert_data = {
    kd_karyawan_riwayat_pekerjaan: id_increment,
    created_by: userId,
    start_at: data.start_at,
    kd_karyawan: data.id_m_karyawan,
    nama_posisi: data.nama_posisi,
    nama_perusahaan: data.nama_perusahaan,
    alasan_berhenti_kerja: data.alasan_berhenti_kerja,
    nilai_gaji_terakhir: data.nilai_gaji_terakhir,
    tgl_mulai: moment(data.tgl_mulai, 'DD MMM YYYY').format('YYYY-MM-DD'),
    tgl_berakhir: moment(data.tgl_berakhir, 'DD MMM YYYY').format('YYYY-MM-DD'),
  };

  const columns = Object.keys(insert_data).join(', ');
  const placeholders = Object.keys(insert_data).map(() => '?').join(', ');
  const values = Object.values(insert_data);

  const sql = `INSERT INTO m_karyawan_riwayat_pekerjaan (${columns}) VALUES (${placeholders})`;
  const result = await queryAsync(sql, values);


  return { id: result.insertId, table: 'm_karyawan_riwayat_pekerjaan' };
};

// Update data yang sudah ada
exports.updateData = async (id, data) => {
  const update_data = {
    start_at: data.start_at,
    nama_posisi: data.nama_posisi,
    nama_perusahaan: data.nama_perusahaan,
    alasan_berhenti_kerja: data.alasan_berhenti_kerja,
    nilai_gaji_terakhir: data.nilai_gaji_terakhir,
    tgl_mulai: moment(data.tgl_mulai, 'DD MMM YYYY').format('YYYY-MM-DD'),
    tgl_berakhir: moment(data.tgl_berakhir, 'DD MMM YYYY').format('YYYY-MM-DD'),
  };

  const setClause = Object.keys(update_data).map(key => `${key} = ?`).join(', ');
  const values = [...Object.values(update_data), id];

  const sql = `UPDATE m_karyawan_riwayat_pekerjaan SET ${setClause} WHERE kd_karyawan_riwayat_pekerjaan = ?`;
  await queryAsync(sql, values);
  return { id, table: 'm_karyawan_riwayat_pekerjaan' };
};

// Hapus data permanen
exports.deleteData = async (id) => {
  await queryAsync('DELETE FROM m_karyawan_riwayat_pekerjaan WHERE kd_karyawan_riwayat_pekerjaan = ?', [id]);
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.nonaktifData = async (id) => {
  await queryAsync('UPDATE m_karyawan_riwayat_pekerjaan SET is_active = 0 WHERE kd_karyawan_riwayat_pekerjaan = ?', [id]);
  return { id, table: 'm_karyawan_riwayat_pekerjaan' };
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.aktifkanData = async (id) => {
  await queryAsync('UPDATE m_karyawan_riwayat_pekerjaan SET is_active = 1 WHERE kd_karyawan_riwayat_pekerjaan = ?', [id]);
};