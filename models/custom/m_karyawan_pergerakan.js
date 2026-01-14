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
    sqlFixed = sqlFixed.replace(/values/i, 'OUTPUT INSERTED.kd_karyawan_pergerakan AS insertId VALUES');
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
        FORMAT(a.tanggal, 'dd MMM yyyy') AS tgl,
        kd_karyawan_pergerakan as id,
        b.nama_jabatan jabatan,
        nama_status_karyawan status_karyawan,
        nama_golongan_karyawan golongan_karyawan,
        nama_sub_golongan_karyawan sub_golongan_karyawan,
        nama_cabang cabang,
        nama_divisi divisi,
        nama_departement departemen
      FROM m_karyawan_pergerakan as a
      LEFT JOIN m_jabatan b ON b.kd_jabatan = a.kd_jabatan
      LEFT JOIN m_cabang d ON d.kd_cabang = a.kd_cabang
      LEFT JOIN m_divisi ON m_divisi.kd_divisi = a.kd_divisi
      LEFT JOIN m_departement ON m_departement.kd_departement = a.kd_departement
      LEFT JOIN m_status_karyawan h ON h.kd_status_karyawan = a.kd_status_karyawan
      LEFT JOIN m_golongan_karyawan ON m_golongan_karyawan.kd_golongan_karyawan = a.kd_golongan_karyawan
      LEFT JOIN m_sub_golongan_karyawan ON m_sub_golongan_karyawan.kd_sub_golongan_karyawan = a.kd_sub_golongan_karyawan
      ${where} AND kd_karyawan = ? 
      ORDER BY a.kd_karyawan_pergerakan ASC
    `;

    rows = await queryAsync(sql, [id_header]);
  }

  return { m_karyawan_pergerakan: rows };
};

// Ambil satu data untuk edit
exports.getDataById = async (id) => {
  const rows = await queryAsync('SELECT * FROM m_karyawan_pergerakan WHERE kd_karyawan_pergerakan = ?', [id]);
  return rows[0];
};

// Insert data baru dan generate kode otomatis
exports.insertData = async (data, userId) => {
  
  const row = await queryAsync(`
    SELECT 
      CAST(MAX(CAST(a.kd_karyawan_pergerakan AS BIGINT)) + 1 AS VARCHAR(50)) AS c_id
    FROM m_karyawan_pergerakan a
    `
  );
  
  const id_increment = row[0].c_id || '1';
  console.log('id_increment: '+id_increment);
  
  
  const insert_data = {
    kd_karyawan_pergerakan: id_increment,
    created_by: userId,
    start_at: data.start_at,
    kd_karyawan: data.id_m_karyawan,

    kd_jabatan: data.kd_jabatan,
    kd_golongan_karyawan: data.kd_golongan_karyawan,
    kd_sub_golongan_karyawan: data.kd_sub_golongan_karyawan,
    kd_cabang: data.kd_cabang,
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
    kd_jabatan: data.kd_jabatan,
    kd_golongan_karyawan: data.kd_golongan_karyawan,
    kd_sub_golongan_karyawan: data.kd_sub_golongan_karyawan,
    kd_cabang: data.kd_cabang,
    tanggal: data.tanggal ? moment(data.tanggal, 'DD MMM YYYY').format('YYYY-MM-DD') : null,
  };

  const setClause = Object.keys(update_data).map(key => `${key} = ?`).join(', ');
  const values = [...Object.values(update_data), id];

  const sql = `UPDATE m_karyawan_pergerakan SET ${setClause} WHERE kd_karyawan_pergerakan = ?`;
  await queryAsync(sql, values);
  return { id, table: 'm_karyawan_pergerakan' };
};

// Hapus data permanen
exports.deleteData = async (id) => {
  await queryAsync('DELETE FROM m_karyawan_pergerakan WHERE kd_karyawan_pergerakan = ?', [id]);
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.nonaktifData = async (id) => {
  await queryAsync('UPDATE m_karyawan_pergerakan SET is_active = 0 WHERE kd_karyawan_pergerakan = ?', [id]);
  return { id, table: 'm_karyawan_pergerakan' };
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.aktifkanData = async (id) => {
  await queryAsync('UPDATE m_karyawan_pergerakan SET is_active = 1 WHERE kd_karyawan_pergerakan = ?', [id]);
};