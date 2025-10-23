const db = require('../../utils/db');
const { getUserId } = require('../../utils/asyncContext');  // ambil id_users

// Helper untuk query MSSQL
async function queryAsync(sql, params = []) {
  const pool = await db.getPool();
  const request = pool.request();

  params.forEach((p, i) => request.input(`p${i}`, p));

  let paramIndex = 0;
  const sqlFixed = sql.replace(/\?/g, () => `@p${paramIndex++}`);

  const result = await request.query(sqlFixed);

  // Ambil insertId kalau perlu
  if (/^\s*insert/i.test(sql)) {
    const idResult = await pool.request().query('SELECT SCOPE_IDENTITY() AS insertId');
    result.insertId = idResult.recordset[0].insertId;
  }

  return result;
}

exports.getData = async ({ id_header, is_active }) => {
  if (is_active) {
    where = `WHERE is_active IN (${is_active})`;
  }
  const sql = `
    SELECT * 
    FROM blank_d 
    ${where} AND id_blank_h = ? 
    ORDER BY id ASC
  `;

  const rows = await queryAsync(sql, [id_header]);

  return { blank_d: rows };
};


// Ambil satu data untuk edit
exports.getDataById = async (id) => {
  const rows = await queryAsync('SELECT * FROM blank_d WHERE id = ?', [id]);
  return rows[0];
};

// Insert data baru
exports.insertData = async (data, userId) => {
  var { id_blank_h, start_at, kode, keterangan, nama } = data;
  const result = await queryAsync(
    'INSERT INTO blank_d (created_by, id_blank_h, start_at, kode, keterangan, nama) VALUES (?,?,?,?,?,?)',
    [userId, id_blank_h, start_at, kode, keterangan, nama]
  );
  return { id: result.insertId, table: 'blank_d' };
};


// Update data yang sudah ada
exports.updateData = async (id, data) => {
  var { id_blank_h, start_at, kode, keterangan, nama } = data;
  await queryAsync(
    'UPDATE blank_d SET id_blank_h = ?, start_at = ?, kode = ?, keterangan = ?, nama = ? WHERE id = ?',
    [id_blank_h, start_at, kode, keterangan, nama, id]
  );
  return { id, table: 'blank_d' };
};

// Hapus data permanen
exports.deleteData = async (id) => {
  await queryAsync('DELETE FROM blank_d WHERE id = ?', [id]);
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.nonaktifData = async (id) => {
  await queryAsync('UPDATE blank_d SET is_active = 0 WHERE id = ?', [id]);
  return { id, table: 'blank_d' };
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.aktifkanData = async (id) => {
  await queryAsync('UPDATE blank_d SET is_active = 1 WHERE id = ?', [id]);
};