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
    sqlFixed = sqlFixed.replace(/values/i, 'OUTPUT INSERTED.kd_company AS insertId VALUES');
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
      a.kd_company as id
    FROM m_company as a
    ${where}
    ORDER BY a.kd_company ASC
  `);
  return { m_company_table: rows };
};

// Ambil satu data untuk edit
exports.getDataById = async (id) => {
  const rows = await queryAsync('SELECT * FROM m_company WHERE kd_company = ?', [id]);
  return rows[0];
};

// Insert data baru dan generate kode otomatis
exports.insertData = async (data, userId) => {
  var { start_at, nama_company } = data;
  console.log('start_at: '+start_at);
  
  const row = await queryAsync(`
    SELECT 
      CAST(MAX(CAST(a.kd_company AS BIGINT)) + 1 AS VARCHAR(50)) AS c_id
    FROM m_company a
    `
  );
  
  
  const id_increment = row[0].c_id;
  
  // 1. Insert data dulu
  const result = await queryAsync(
    'INSERT INTO m_company (kd_company, created_by, start_at, nama_company) VALUES (?,?,?,?)',
    [id_increment, userId, start_at, nama_company]
  );
  const insertId = result.insertId;

  return { id: result.insertId, table: 'm_company' };
};

// Update data yang sudah ada
exports.updateData = async (id, data) => {
  var { start_at, nama_company } = data;
  await queryAsync(
    'UPDATE m_company SET start_at = ?, nama_company = ? WHERE kd_company = ?',
    [start_at, nama_company, id]
  );
  return { id, table: 'm_company' };
};

// Hapus data permanen
exports.deleteData = async (id) => {
  await queryAsync('DELETE FROM m_company WHERE kd_company = ?', [id]);
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.nonaktifData = async (id) => {
  await queryAsync('UPDATE m_company SET is_active = 0 WHERE kd_company = ?', [id]);
  return { id, table: 'm_company' };
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.aktifkanData = async (id) => {
  await queryAsync('UPDATE m_company SET is_active = 1 WHERE kd_company = ?', [id]);
};

// select2_m_company
exports.select2_m_company = async () => {
  const rows = await queryAsync(`
    SELECT 
      a.kd_company as id,
      a.nama_company nama
    FROM m_company a
    WHERE a.is_active = 1
    ORDER BY a.nama_company ASC
  `);
  return { select2_m_company: rows };
};

// select2_m_bank_group
exports.select2_m_bank_group = async () => {
  const rows = await queryAsync(`
    SELECT 
      a.kd_bank_group as id,
      a.nama_bank_group nama
    FROM m_bank_group a
    WHERE a.nama_bank_group LIKE '%bank%'
    ORDER BY a.nama_bank_group ASC
  `);
  return { select2_m_bank_group: rows };
};

// select2_m_unit
exports.select2_m_unit = async () => {
  const rows = await queryAsync(`
    SELECT 
      a.kd_model_unit as id,
      a.nama_model_unit nama
    FROM m_model_unit a
    ORDER BY a.nama_model_unit ASC
  `);
  return { select2_m_unit: rows };
};