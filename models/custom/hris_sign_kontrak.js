const db = require('../../utils/db');
const moment = require('moment');
const { getUserId } = require('../../utils/asyncContext');  // ambil id_users
const CodeGenerator = require('../../utils/generateCode');   // pastikan path benar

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
    where = `WHERE a.is_active IN (${data.is_active})`;
  }

  const rows = await queryAsync(`
  SELECT 
    a.*,
    FORMAT(a.tanggal, 'dd MMM yyyy') tgl,
    nama_karyawan,
    nama_cabang
  FROM hris_sign_kontrak a
  JOIN m_karyawan ON m_karyawan.kd_karyawan = a.kd_karyawan
  JOIN m_cabang ON m_cabang.kd_cabang = a.kd_cabang
  ${where}
  ORDER BY a.id ASC
  `);
  return { hris_sign_kontrak_table: rows };
};

// Ambil satu data untuk edit
exports.getDataById = async (id) => {
  const rows = await queryAsync('SELECT * FROM hris_sign_kontrak WHERE id = ?', [id]);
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
    kd_cabang: data.kd_cabang,
    tanggal: moment(data.tanggal, 'DD MMM YYYY').format('YYYY-MM-DD'),
    keterangan: data.keterangan,
  };

  const columns = Object.keys(insert_data).join(', ');
  const placeholders = Object.keys(insert_data).map(() => '?').join(', ');
  const values = Object.values(insert_data);

  const sql = `INSERT INTO hris_sign_kontrak (${columns}) VALUES (${placeholders})`;
  const result = await queryAsync(sql, values);
  
  return { id: result.insertId, table: 'hris_sign_kontrak' };
};

// Update data yang sudah ada
exports.updateData = async (id, data) => {
  var { start_at} = data;

  // 1. update data dulu
  const update_data = {
    start_at: start_at,
    kd_karyawan: data.kd_karyawan,
    kd_cabang: data.kd_cabang,
    tanggal: moment(data.tanggal, 'DD MMM YYYY').format('YYYY-MM-DD'),
    keterangan: data.keterangan,
  };

  const setClause = Object.keys(update_data).map(key => `${key} = ?`).join(', ');
  const values = [...Object.values(update_data), id];

  const sql = `UPDATE hris_sign_kontrak SET ${setClause} WHERE id = ?`;
  await queryAsync(sql, values);
  return { id, table: 'hris_sign_kontrak' };
};

// Hapus data permanen
exports.deleteData = async (id) => {
  await queryAsync('DELETE FROM hris_sign_kontrak WHERE id = ?', [id]);
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.nonaktifData = async (id) => {
  await queryAsync('UPDATE hris_sign_kontrak SET is_active = 0 WHERE id = ?', [id]);
  return { id, table: 'hris_sign_kontrak' };
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.aktifkanData = async (id) => {
  await queryAsync('UPDATE hris_sign_kontrak SET is_active = 1 WHERE id = ?', [id]);
};

// select2_hris_sign_kontrak
// data-url="/api/data/hris_sign_kontrak/select2_hris_sign_kontrak"
exports.select2_hris_sign_kontrak = async (data = {}) => {

  const search = (data.search || '').trim();
  const page   = Number(data.page) || 1;

  const limit  = 20;
  const offset = (page - 1) * limit;

  const rows = await queryAsync(`
      SELECT 
        a.id as id,
        m.nama_karyawan as nama
      FROM hris_sign_kontrak a
      JOIN m_karyawan m 
        ON m.kd_karyawan = a.kd_karyawan
      WHERE a.is_active = 1
        AND (
              m.nama_karyawan LIKE '%' + ? + '%'
              OR a.id = ?
            )
      ORDER BY m.nama_karyawan ASC
      OFFSET ? ROWS
      FETCH NEXT ? ROWS ONLY
  `, [search, search, offset, limit]);

  return { select2_hris_sign_kontrak: rows };
};
