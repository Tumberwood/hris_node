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
    sqlFixed = sqlFixed.replace(/values/i, 'OUTPUT INSERTED.kd_unit_dibawa AS insertId VALUES');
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
      kd_unit_dibawa as id
    FROM m_unit_dibawa as a
    ${where}
    ORDER BY a.kd_unit_dibawa ASC
  `);
  return { m_unit_dibawa_table: rows };
};

// Ambil satu data untuk edit
exports.getDataById = async (id) => {
  const rows = await queryAsync('SELECT * FROM m_unit_dibawa WHERE kd_unit_dibawa = ?', [id]);
  return rows[0];
};

// Insert data baru dan generate kode otomatis
exports.insertData = async (data, userId) => {
  var { start_at, nama_unit_dibawa } = data;
  console.log('start_at: '+start_at);
  
  const row = await queryAsync(`
    SELECT 
      CAST(MAX(CAST(a.kd_unit_dibawa AS BIGINT)) + 1 AS VARCHAR(50)) AS c_id
    FROM m_unit_dibawa a
    `
  );
  
  const id_increment = row[0].c_id || '1';
  
  // 1. Insert data dulu
  const result = await queryAsync(
    'INSERT INTO m_unit_dibawa (kd_unit_dibawa, created_by, start_at, nama_unit_dibawa) VALUES (?,?,?,?)',
    [id_increment, userId, start_at, nama_unit_dibawa]
  );
  const insertId = result.insertId;

  return { id: result.insertId, table: 'm_unit_dibawa' };
};

// Update data yang sudah ada
exports.updateData = async (id, data) => {
  var { start_at, nama_unit_dibawa } = data;
  await queryAsync(
    'UPDATE m_unit_dibawa SET start_at = ?, nama_unit_dibawa = ? WHERE kd_unit_dibawa = ?',
    [start_at, nama_unit_dibawa, id]
  );
  return { id, table: 'm_unit_dibawa' };
};

// Hapus data permanen
exports.deleteData = async (id) => {
  await queryAsync('DELETE FROM m_unit_dibawa WHERE kd_unit_dibawa = ?', [id]);
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.nonaktifData = async (id) => {
  await queryAsync('UPDATE m_unit_dibawa SET is_active = 0 WHERE kd_unit_dibawa = ?', [id]);
  return { id, table: 'm_unit_dibawa' };
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.aktifkanData = async (id) => {
  await queryAsync('UPDATE m_unit_dibawa SET is_active = 1 WHERE kd_unit_dibawa = ?', [id]);
};

// select2_m_unit_dibawa
// data-url="/api/data/m_unit_dibawa/select2_m_unit_dibawa"
exports.select2_m_unit_dibawa = async (data = {}) => {

  const search = (data.search || '').trim();
  const page = Number(data.page) || 1;

  const limit = 20;
  const offset = (page - 1) * limit;

  const rows = await queryAsync(`
      SELECT 
        a.kd_unit_dibawa as id,
        a.nama_unit_dibawa as nama
      FROM m_unit_dibawa a
      WHERE a.is_active = 1
        AND (
              a.nama_unit_dibawa LIKE '%' + ? + '%'
              OR a.kd_unit_dibawa = ?
            )
      ORDER BY a.nama_unit_dibawa ASC
      OFFSET ? ROWS
      FETCH NEXT ? ROWS ONLY
  `, [search, search, offset, limit]);

  return { select2_m_unit_dibawa: rows };
};
