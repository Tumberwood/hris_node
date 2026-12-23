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
      b.nama_jabatan atasan
    FROM m_jabatan as a
    LEFT JOIN m_jabatan as b on b.id = a.id_m_jabatan_atasan
    ${where}
    ORDER BY a.id ASC
  `);
  return { m_jabatan_table: rows };
};

// Ambil satu data untuk edit
exports.getDataById = async (id) => {
  const rows = await queryAsync('SELECT * FROM m_jabatan WHERE id = ?', [id]);
  return rows[0];
};

// Insert data baru dan generate kode otomatis
exports.insertData = async (data, userId) => {
  
  // // 1. Insert data dulu
  // const result = await queryAsync(
  //   'INSERT INTO m_jabatan (created_by, start_at, nama_jabatan) VALUES (?,?,?)',
  //   [userId, start_at, nama_jabatan]
  // );
  // const insertId = result.insertId;
  
  const insert_data = {
    created_by: userId,
    start_at: data.start_at,
    nama_jabatan: data.nama_jabatan,
    id_m_jabatan_atasan: data.id_m_jabatan_atasan,
    urutan: data.urutan,
  };

  const columns = Object.keys(insert_data).join(', ');
  const placeholders = Object.keys(insert_data).map(() => '?').join(', ');
  const values = Object.values(insert_data);

  const sql = `INSERT INTO m_jabatan (${columns}) VALUES (${placeholders})`;
  const result = await queryAsync(sql, values);


  return { id: result.insertId, table: 'm_jabatan' };
};

// Update data yang sudah ada
exports.updateData = async (id, data) => {
  const update_data = {
    start_at: data.start_at,
    nama_jabatan: data.nama_jabatan,
    id_m_jabatan_atasan: data.id_m_jabatan_atasan,
    urutan: data.urutan,
  };

  const setClause = Object.keys(update_data).map(key => `${key} = ?`).join(', ');
  const values = [...Object.values(update_data), id];

  const sql = `UPDATE m_jabatan SET ${setClause} WHERE id = ?`;
  await queryAsync(sql, values);
  return { id, table: 'm_jabatan' };
};

// Hapus data permanen
exports.deleteData = async (id) => {
  await queryAsync('DELETE FROM m_jabatan WHERE id = ?', [id]);
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.nonaktifData = async (id) => {
  await queryAsync('UPDATE m_jabatan SET is_active = 0 WHERE id = ?', [id]);
  return { id, table: 'm_jabatan' };
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.aktifkanData = async (id) => {
  await queryAsync('UPDATE m_jabatan SET is_active = 1 WHERE id = ?', [id]);
};

// select2_m_jabatan
// data-url="/api/data/m_jabatan/select2_m_jabatan"
exports.select2_m_jabatan = async (data = {}) => {

  const search = (data.search || '').trim();
  const page = Number(data.page) || 1;

  const limit = 20;
  const offset = (page - 1) * limit;

  const rows = await queryAsync(`
      SELECT 
        a.id as id,
        a.nama_jabatan as nama
      FROM m_jabatan a
      WHERE a.is_active = 1
        AND (
              a.nama_jabatan LIKE CONCAT('%', ?, '%')
              OR a.id = ?
            )
      ORDER BY a.nama_jabatan ASC
      LIMIT ? OFFSET ?
  `, [search, search, limit, offset]);

  return { select2_m_jabatan: rows };
};


// select2_m_assign
// data-url="/api/data/m_jabatan/select2_m_assign"
exports.select2_m_assign = async (data = {}) => {

  const search = (data.search || '').trim();
  const page = Number(data.page) || 1;

  const limit = 20;
  const offset = (page - 1) * limit;

  const rows = await queryAsync(`
      SELECT 
        a.id as id,
        a.nama_jabatan as nama
      FROM m_jabatan a
      WHERE a.is_active = 1
        AND a.nama_jabatan LIKE 'ACT%'
        AND (
              a.nama_jabatan LIKE CONCAT('%', ?, '%')
              OR a.id = ?
            )
      ORDER BY a.nama_jabatan ASC
      LIMIT ? OFFSET ?
  `, [search, search, limit, offset]);

  return { select2_m_assign: rows };
};


// select2_m_agama
// data-url="/api/data/m_agama/select2_m_agama"
exports.select2_m_agama = async (data = {}) => {

  const search = (data.search || '').trim();
  const page = Number(data.page) || 1;

  const limit = 20;
  const offset = (page - 1) * limit;

  const rows = await queryAsync(`
      SELECT 
        a.id as id,
        a.nama_agama as nama
      FROM m_agama a
      WHERE (
              a.nama_agama LIKE CONCAT('%', ?, '%')
              OR a.id = ?
            )
      ORDER BY a.nama_agama ASC
      LIMIT ? OFFSET ?
  `, [search, search, limit, offset]);

  return { select2_m_agama: rows };
};