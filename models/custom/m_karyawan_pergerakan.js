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

  if (/^\s*insert/i.test(sql) && !/OUTPUT\s+INSERTED/i.test(sql)) {
    // Sisipkan sebelum VALUES
  }

  const result = await request.query(sqlFixed);

  const queryType = sql.trim().split(' ')[0].toLowerCase();

  if (queryType === 'select') {
    return result.recordset; // Array langsung
  } else if (queryType === 'insert') {
    // Assign insertId otomatis jika ada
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
        DATE_FORMAT(a.tanggal, '%d %b %Y') AS tgl,
        a.id as id,
        b.nama_jabatan jabatan,
        nama_status_karyawan status_karyawan,
        nama_golongan_karyawan golongan_karyawan,
        nama_sub_golongan_karyawan sub_golongan_karyawan,
        nama_cabang cabang,
        nama_divisi divisi,
        nama_departement departemen
      FROM m_karyawan_pergerakan as a
      JOIN m_jabatan b ON b.id = a.id_m_jabatan
      JOIN m_cabang d ON d.id = a.id_m_cabang
      JOIN m_divisi ON m_divisi.id = a.id_m_divisi
      JOIN m_departement ON m_departement.id = a.id_m_departement
      JOIN m_status_karyawan h ON h.id = a.id_m_status_karyawan
      JOIN m_golongan_karyawan ON m_golongan_karyawan.id = a.id_m_golongan_karyawan
      JOIN m_sub_golongan_karyawan ON m_sub_golongan_karyawan.id = a.id_m_sub_golongan_karyawan
      ${where} AND id_m_karyawan = ? 
      ORDER BY a.id ASC
    `;

    rows = await queryAsync(sql, [id_header]);
  }

  return { m_karyawan_pergerakan: rows };
};

// Ambil satu data untuk edit
exports.getDataById = async (id) => {
  const rows = await queryAsync('SELECT * FROM m_karyawan_pergerakan WHERE id = ?', [id]);
  return rows[0];
};

// Insert data baru dan generate kode otomatis
exports.insertData = async (data, userId) => {
  
  
  const insert_data = {
    created_by: userId,
    start_at: data.start_at,
    id_m_karyawan: data.id_m_karyawan,

    id_m_jabatan: data.id_m_jabatan,
    id_m_golongan_karyawan: data.id_m_golongan_karyawan,
    id_m_sub_golongan_karyawan: data.id_m_sub_golongan_karyawan,
    id_m_cabang: data.id_m_cabang,
    tanggal: data.tanggal ? moment(data.tanggal, 'DD MMM YYYY').format('YYYY-MM-DD') : null,
  };

  const columns = Object.keys(insert_data).join(', ');
  const placeholders = Object.keys(insert_data).map(() => '?').join(', ');
  const values = Object.values(insert_data);

  const sql = `INSERT INTO m_karyawan_pergerakan (${columns}) VALUES (${placeholders})`;
  const result = await queryAsync(sql, values);


  return { id: result.insertId, table: 'm_karyawan_pergerakan' };
};

// Update data yang sudah ada
exports.updateData = async (id, data) => {
  const update_data = {
    start_at: data.start_at,
    id_m_jabatan: data.id_m_jabatan,
    id_m_golongan_karyawan: data.id_m_golongan_karyawan,
    id_m_sub_golongan_karyawan: data.id_m_sub_golongan_karyawan,
    id_m_cabang: data.id_m_cabang,
    tanggal: data.tanggal ? moment(data.tanggal, 'DD MMM YYYY').format('YYYY-MM-DD') : null,
  };

  const setClause = Object.keys(update_data).map(key => `${key} = ?`).join(', ');
  const values = [...Object.values(update_data), id];

  const sql = `UPDATE m_karyawan_pergerakan SET ${setClause} WHERE id = ?`;
  await queryAsync(sql, values);
  return { id, table: 'm_karyawan_pergerakan' };
};

// Hapus data permanen
exports.deleteData = async (id) => {
  await queryAsync('DELETE FROM m_karyawan_pergerakan WHERE id = ?', [id]);
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.nonaktifData = async (id) => {
  await queryAsync('UPDATE m_karyawan_pergerakan SET is_active = 0 WHERE id = ?', [id]);
  return { id, table: 'm_karyawan_pergerakan' };
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.aktifkanData = async (id) => {
  await queryAsync('UPDATE m_karyawan_pergerakan SET is_active = 1 WHERE id = ?', [id]);
};
