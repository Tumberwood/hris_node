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
    sqlFixed = sqlFixed.replace(/values/i, 'OUTPUT INSERTED.kd_cabang AS insertId VALUES');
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
      kd_cabang as id,
      b.nama_company company
    FROM m_cabang as a
    JOIN m_company as b on b.kd_company = a.kd_company
    ${where}
    ORDER BY a.kd_cabang ASC
  `);
  return { m_cabang_table: rows };
};

// Ambil satu data untuk edit
exports.getDataById = async (id) => {
  const rows = await queryAsync('SELECT * FROM m_cabang WHERE kd_cabang = ?', [id]);
  return rows[0];
};

// Insert data baru dan generate kode otomatis
exports.insertData = async (data, userId) => {
  var { start_at, nama_cabang, kode, alamat, kd_company } = data;
  console.log('start_at: '+start_at);
  
  const row = await queryAsync(`
    SELECT 
      CAST(MAX(CAST(a.kd_cabang AS BIGINT)) + 1 AS VARCHAR(50)) AS c_id
    FROM m_cabang a
    `
  );
  
  
  const id_increment = row[0].c_id;
  
  // 1. Insert data dulu
  const result = await queryAsync(
    'INSERT INTO m_cabang (kd_cabang, created_by, start_at, nama_cabang, kode, alamat, kd_company) VALUES (?,?,?,?,?,?,?)',
    [id_increment, userId, start_at, nama_cabang, kode, alamat, kd_company]
  );
  const insertId = result.insertId;

  return { id: result.insertId, table: 'm_cabang' };
};

// Update data yang sudah ada
exports.updateData = async (id, data) => {
  var { start_at, nama_cabang, kode, alamat, kd_company } = data;
  await queryAsync(
    'UPDATE m_cabang SET start_at = ?, nama_cabang = ?, kode = ?, alamat = ?, kd_company = ? WHERE kd_cabang = ?',
    [start_at, nama_cabang, kode, alamat, kd_company, id]
  );
  return { id, table: 'm_cabang' };
};

// Hapus data permanen
exports.deleteData = async (id) => {
  await queryAsync('DELETE FROM m_cabang WHERE kd_cabang = ?', [id]);
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.nonaktifData = async (id) => {
  await queryAsync('UPDATE m_cabang SET is_active = 0 WHERE kd_cabang = ?', [id]);
  return { id, table: 'm_cabang' };
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.aktifkanData = async (id) => {
  await queryAsync('UPDATE m_cabang SET is_active = 1 WHERE kd_cabang = ?', [id]);
};

// select2_m_cabang
// data-url="/api/data/m_cabang/select2_m_cabang"
exports.select2_m_cabang = async (data = {}) => {

  const search = (data.search || '').trim();
  const page = Number(data.page) || 1;

  const limit = 20;
  const offset = (page - 1) * limit;

  const rows = await queryAsync(`
      SELECT 
        a.kd_cabang as id,
        a.nama_cabang as nama
      FROM m_cabang a
      WHERE a.is_active = 1
        AND (
              a.nama_cabang LIKE '%' + ? + '%'
              OR a.kd_cabang = ?
            )
      ORDER BY a.nama_cabang ASC
      OFFSET ? ROWS
      FETCH NEXT ? ROWS ONLY
  `, [search, search, offset, limit]);

  return { select2_m_cabang: rows };
};
