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
    sqlFixed = sqlFixed.replace(/values/i, 'OUTPUT INSERTED.kd_kota AS insertId VALUES');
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
      a.* ,
      a.kd_kota as id,
      e.nama_provinsi provinsi
    FROM m_kota as a
    JOIN m_provinsi e ON e.kd_provinsi = a.kd_provinsi
    ${where}
    ORDER BY a.kd_kota ASC
  `);
  return { m_kota_table: rows };
};

// Ambil satu data untuk edit
exports.getDataById = async (id) => {
  const rows = await queryAsync('SELECT * FROM m_kota WHERE kd_kota = ?', [id]);
  return rows[0];
};

// Insert data baru dan generate kode otomatis
exports.insertData = async (data, userId) => {
  
  const row = await queryAsync(`
    SELECT 
      CAST(MAX(CAST(a.kd_kota AS BIGINT)) + 1 AS VARCHAR(50)) AS c_id
    FROM m_kota a
    `
  );
  
  const id_increment = row[0].c_id || '1';
  
  const insert_data = {
    kd_kota: id_increment,
    created_by: userId,
    start_at: data.start_at,
    nama_kota: data.nama_kota,
    kd_provinsi: data.kd_provinsi,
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
    kd_provinsi: data.kd_provinsi,
  };

  const setClause = Object.keys(update_data).map(key => `${key} = ?`).join(', ');
  const values = [...Object.values(update_data), id];

  const sql = `UPDATE m_kota SET ${setClause} WHERE kd_kota = ?`;
  await queryAsync(sql, values);
  return { id, table: 'm_kota' };
};

// Hapus data permanen
exports.deleteData = async (id) => {
  await queryAsync('DELETE FROM m_kota WHERE kd_kota = ?', [id]);
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.nonaktifData = async (id) => {
  await queryAsync('UPDATE m_kota SET is_active = 0 WHERE kd_kota = ?', [id]);
  return { id, table: 'm_kota' };
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.aktifkanData = async (id) => {
  await queryAsync('UPDATE m_kota SET is_active = 1 WHERE kd_kota = ?', [id]);
};

// select2_m_kota
exports.select2_m_kota = async (data = {}) => {

  const search = (data.search || '').trim();
  const page = Number(data.page) || 1;

  const limit = 20;
  const offset = (page - 1) * limit;

  const rows = await queryAsync(`
      SELECT 
        a.kd_kota as id,
        a.nama_kota as nama
      FROM m_kota a
      WHERE (
              TRIM(a.nama_kota) LIKE '%' + ? + '%'
              OR a.kd_kota = ?
            )
      ORDER BY TRIM(a.nama_kota) ASC
      OFFSET ? ROWS
      FETCH NEXT ? ROWS ONLY
  `, [search, search, offset, limit]);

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
        a.kd_provinsi as id,
        a.nama_provinsi as nama
      FROM m_provinsi a
      WHERE (
              a.nama_provinsi LIKE '%' + ? + '%'
              OR a.kd_provinsi = ?
            )
      ORDER BY a.nama_provinsi ASC
      OFFSET ? ROWS
      FETCH NEXT ? ROWS ONLY
  `, [search, search, offset, limit]);

  return { select2_m_provinsi: rows };
};
