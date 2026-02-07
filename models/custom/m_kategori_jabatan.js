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
    sqlFixed = sqlFixed.replace(/values/i, 'OUTPUT INSERTED.kd_kategori_jabatan AS insertId VALUES');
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
      kd_kategori_jabatan as id
    FROM m_kategori_jabatan as a
    ${where}
    ORDER BY a.kd_kategori_jabatan ASC
  `);
  return { m_kategori_jabatan_table: rows };
};

// Ambil satu data untuk edit
exports.getDataById = async (id) => {
  const rows = await queryAsync('SELECT * FROM m_kategori_jabatan WHERE kd_kategori_jabatan = ?', [id]);
  return rows[0];
};

// Insert data baru dan generate kode otomatis
exports.insertData = async (data, userId) => {
  var { start_at, nama_kategori_jabatan } = data;
  console.log('start_at: '+start_at);
  
  const row = await queryAsync(`
    SELECT 
      CAST(MAX(CAST(a.kd_kategori_jabatan AS BIGINT)) + 1 AS VARCHAR(50)) AS c_id
    FROM m_kategori_jabatan a
    `
  );
  
  
  const id_increment = row[0].c_id || '1';
  
  // 1. Insert data dulu
  const result = await queryAsync(
    'INSERT INTO m_kategori_jabatan (kd_kategori_jabatan, created_by, start_at, nama_kategori_jabatan) VALUES (?,?,?,?)',
    [id_increment, userId, start_at, nama_kategori_jabatan]
  );
  const insertId = result.insertId;

  return { id: result.insertId, table: 'm_kategori_jabatan' };
};

// Update data yang sudah ada
exports.updateData = async (id, data) => {
  var { start_at, nama_kategori_jabatan } = data;
  await queryAsync(
    'UPDATE m_kategori_jabatan SET start_at = ?, nama_kategori_jabatan = ? WHERE kd_kategori_jabatan = ?',
    [start_at, nama_kategori_jabatan, id]
  );
  return { id, table: 'm_kategori_jabatan' };
};

// Hapus data permanen
exports.deleteData = async (id) => {
  await queryAsync('DELETE FROM m_kategori_jabatan WHERE kd_kategori_jabatan = ?', [id]);
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.nonaktifData = async (id) => {
  await queryAsync('UPDATE m_kategori_jabatan SET is_active = 0 WHERE kd_kategori_jabatan = ?', [id]);
  return { id, table: 'm_kategori_jabatan' };
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.aktifkanData = async (id) => {
  await queryAsync('UPDATE m_kategori_jabatan SET is_active = 1 WHERE kd_kategori_jabatan = ?', [id]);
};

// select2_m_kategori_jabatan
// data-url="/api/data/m_kategori_jabatan/select2_m_kategori_jabatan"
exports.select2_m_kategori_jabatan = async (data = {}) => {

  const search = (data.search || '').trim();
  const page = Number(data.page) || 1;

  const limit = 20;
  const offset = (page - 1) * limit;

  const rows = await queryAsync(`
      SELECT 
        a.kd_kategori_jabatan as id,
        a.nama_kategori_jabatan as nama
      FROM m_kategori_jabatan a
      WHERE a.is_active = 1
        AND (
              a.nama_kategori_jabatan LIKE '%' + ? + '%'
              OR a.kd_kategori_jabatan = ?
            )
      ORDER BY a.nama_kategori_jabatan ASC
      OFFSET ? ROWS
      FETCH NEXT ? ROWS ONLY
  `, [search, search, offset, limit]);

  return { select2_m_kategori_jabatan: rows };
};
