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
      a.id as id
    FROM m_company as a
    ${where}
    ORDER BY a.id ASC
  `);
  return { m_company_table: rows };
};

// Ambil satu data untuk edit
exports.getDataById = async (id) => {
  const rows = await queryAsync('SELECT * FROM m_company WHERE id = ?', [id]);
  return rows[0];
};

// Insert data baru dan generate kode otomatis
exports.insertData = async (data, userId) => {
  var { start_at, nama_company } = data;
  console.log('start_at: '+start_at);
  
  // 1. Insert data dulu
  const result = await queryAsync(
    'INSERT INTO m_company (created_by, start_at, nama_company) VALUES (?,?,?)',
    [userId, start_at, nama_company]
  );
  const insertId = result.insertId;

  return { id: result.insertId, table: 'm_company' };
};

// Update data yang sudah ada
exports.updateData = async (id, data) => {
  var { start_at, nama_company } = data;
  await queryAsync(
    'UPDATE m_company SET start_at = ?, nama_company = ? WHERE id = ?',
    [start_at, nama_company, id]
  );
  return { id, table: 'm_company' };
};

// Hapus data permanen
exports.deleteData = async (id) => {
  await queryAsync('DELETE FROM m_company WHERE id = ?', [id]);
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.nonaktifData = async (id) => {
  await queryAsync('UPDATE m_company SET is_active = 0 WHERE id = ?', [id]);
  return { id, table: 'm_company' };
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.aktifkanData = async (id) => {
  await queryAsync('UPDATE m_company SET is_active = 1 WHERE id = ?', [id]);
};

// select2_m_company
// data-url="/api/data/m_company/select2_m_company"
exports.select2_m_company = async (data = {}) => {

  const search = (data.search || '').trim();
  const page = Number(data.page) || 1;

  const limit = 20;
  const offset = (page - 1) * limit;

  const rows = await queryAsync(`
      SELECT 
        a.id as id,
        a.nama_company as nama
      FROM m_company a
      WHERE a.is_active = 1
        AND (
              a.nama_company LIKE CONCAT('%', ?, '%')
              OR a.id = ?
            )
      ORDER BY a.nama_company ASC
      LIMIT ? OFFSET ?
  `, [search, search, limit, offset]);

  return { select2_m_company: rows };
};
