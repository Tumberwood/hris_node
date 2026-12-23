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

// Ambil semua data aktif
exports.getData = async (data = {}) => {
  let where = '';
  if (data.is_active) {
    where = `WHERE a.is_active IN (${data.is_active})`;
  }

  const rows = await queryAsync(`
    SELECT 
      a.* ,
      a.id as id,
      e.nama_provinsi provinsi
    FROM m_kota as a
    JOIN m_provinsi e ON e.id = a.id_m_provinsi
    ${where}
    ORDER BY a.id ASC
  `);
  return { m_kota_table: rows };
};

// Ambil satu data untuk edit
exports.getDataById = async (id) => {
  const rows = await queryAsync('SELECT * FROM m_kota WHERE id = ?', [id]);
  return rows[0];
};

// Insert data baru dan generate kode otomatis
exports.insertData = async (data, userId) => {
  
  const insert_data = {
    created_by: userId,
    start_at: data.start_at,
    nama_kota: data.nama_kota,
    id_m_provinsi: data.id_m_provinsi,
  };

  const columns = Object.keys(insert_data).join(', ');
  const placeholders = Object.keys(insert_data).map(() => '?').join(', ');
  const values = Object.values(insert_data);

  const sql = `INSERT INTO m_kota (${columns}) VALUES (${placeholders})`;
  const result = await queryAsync(sql, values);


  return { id: result.insertId, table: 'm_kota' };
};

// Update data yang sudah ada
exports.updateData = async (id, data) => {
  const update_data = {
    start_at: data.start_at,
    nama_kota: data.nama_kota,
    id_m_provinsi: data.id_m_provinsi,
  };

  const setClause = Object.keys(update_data).map(key => `${key} = ?`).join(', ');
  const values = [...Object.values(update_data), id];

  const sql = `UPDATE m_kota SET ${setClause} WHERE id = ?`;
  await queryAsync(sql, values);
  return { id, table: 'm_kota' };
};

// Hapus data permanen
exports.deleteData = async (id) => {
  await queryAsync('DELETE FROM m_kota WHERE id = ?', [id]);
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.nonaktifData = async (id) => {
  await queryAsync('UPDATE m_kota SET is_active = 0 WHERE id = ?', [id]);
  return { id, table: 'm_kota' };
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.aktifkanData = async (id) => {
  await queryAsync('UPDATE m_kota SET is_active = 1 WHERE id = ?', [id]);
};

// select2_m_kota
exports.select2_m_kota = async (data = {}) => {

  const search = (data.search || '').trim();
  const page = Number(data.page) || 1;

  const limit = 20;
  const offset = (page - 1) * limit;

  const rows = await queryAsync(`
      SELECT 
        a.id as id,
        a.nama_kota as nama
      FROM m_kota a
      WHERE (
              TRIM(a.nama_kota) LIKE CONCAT('%', ?, '%')
              OR a.id = ?
            )
      ORDER BY TRIM(a.nama_kota) ASC
      LIMIT ? OFFSET ?
  `, [search, search, limit, offset]);

  return { select2_m_kota: rows };
};


// select2_m_provinsi
exports.select2_m_provinsi = async (data = {}) => {

  const search = (data.search || '').trim();
  const page = Number(data.page) || 1;

  const limit = 20;
  const offset = (page - 1) * limit;

  const rows = await queryAsync(`
      SELECT 
        a.id as id,
        a.nama_provinsi as nama
      FROM m_provinsi a
      WHERE (
              a.nama_provinsi LIKE CONCAT('%', ?, '%')
              OR a.id = ?
            )
      ORDER BY a.nama_provinsi ASC
      LIMIT ? OFFSET ?
  `, [search, search, limit, offset]);

  return { select2_m_provinsi: rows };
};
