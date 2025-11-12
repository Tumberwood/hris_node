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
    sqlFixed = sqlFixed.replace(/values/i, 'OUTPUT INSERTED.kd_direktorat AS insertId VALUES');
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
      kd_direktorat as id
    FROM m_direktorat as a
    ${where}
    ORDER BY a.kd_direktorat ASC
  `);
  return { m_direktorat_table: rows };
};

// Ambil satu data untuk edit
exports.getDataById = async (id) => {
  const rows = await queryAsync('SELECT * FROM m_direktorat WHERE kd_direktorat = ?', [id]);
  return rows[0];
};

// Insert data baru dan generate kode otomatis
exports.insertData = async (data, userId) => {
  var { start_at, nama_direktorat } = data;
  console.log('start_at: '+start_at);
  
  const row = await queryAsync(`
    SELECT 
      CAST(MAX(CAST(a.kd_direktorat AS BIGINT)) + 1 AS VARCHAR(50)) AS c_id
    FROM m_direktorat a
    `
  );
  
  
  const id_increment = row[0].c_id || '1';
  
  // 1. Insert data dulu
  const result = await queryAsync(
    'INSERT INTO m_direktorat (kd_direktorat, created_by, start_at, nama_direktorat) VALUES (?,?,?,?)',
    [id_increment, userId, start_at, nama_direktorat]
  );
  const insertId = result.insertId;

  return { id: result.insertId, table: 'm_direktorat' };
};

// Update data yang sudah ada
exports.updateData = async (id, data) => {
  var { start_at, nama_direktorat } = data;
  await queryAsync(
    'UPDATE m_direktorat SET start_at = ?, nama_direktorat = ? WHERE kd_direktorat = ?',
    [start_at, nama_direktorat, id]
  );
  return { id, table: 'm_direktorat' };
};

// Hapus data permanen
exports.deleteData = async (id) => {
  await queryAsync('DELETE FROM m_direktorat WHERE kd_direktorat = ?', [id]);
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.nonaktifData = async (id) => {
  await queryAsync('UPDATE m_direktorat SET is_active = 0 WHERE kd_direktorat = ?', [id]);
  return { id, table: 'm_direktorat' };
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.aktifkanData = async (id) => {
  await queryAsync('UPDATE m_direktorat SET is_active = 1 WHERE kd_direktorat = ?', [id]);
};

// select2_m_direktorat
exports.select2_m_direktorat = async () => {
  const rows = await queryAsync(`
    SELECT 
      a.kd_direktorat as id,
      a.nama_direktorat nama
    FROM m_direktorat a
    WHERE a.is_active = 1
    ORDER BY a.nama_direktorat ASC
  `);
  return { select2_m_direktorat: rows };
};
