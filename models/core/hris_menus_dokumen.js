const db = require('../../utils/db');
const moment = require('moment');
const { getUserId } = require('../../utils/asyncContext');  // ambil id_users

// Helper Promise wrapper
async function queryAsync(sql, params = []) {
  const pool = await db.getPool();
  const request = pool.request();

  // Bind params seperti MySQL
  params.forEach((p, i) => {
    request.input(`p${i}`, p);
  });

  let paramIndex = 0;
  const sqlFixed = sql.replace(/\?/g, () => `@p${paramIndex++}`);

  const result = await request.query(sqlFixed);

  // Tentukan jenis query
  const queryType = sql.trim().split(' ')[0].toLowerCase();

  if (queryType === 'select') {
    return result.recordset; // Array langsung
  } else if (queryType === 'insert') {
    // Ambil insertId
    const idResult = await pool.request().query('SELECT SCOPE_IDENTITY() AS insertId');
    return {
      insertId: idResult.recordset[0].insertId,
      affectedRows: result.rowsAffected[0] || 0
    };
  } else if (queryType === 'update' || queryType === 'delete') {
    return { affectedRows: result.rowsAffected[0] || 0 };
  } else {
    return result;
  }
}

exports.getData = async ({ id_header }) => {

  const sql = `
    SELECT * 
    FROM hris_menus_dokumen 
    WHERE is_active = 1 AND id_hris_menus = ? 
    ORDER BY id ASC
  `;

  const rows = await queryAsync(sql, [id_header]);

  return { hris_menus_dokumen: rows };
};


// Ambil satu data untuk edit
exports.getDataById = async (id) => {
  const rows = await queryAsync('SELECT * FROM hris_menus_dokumen WHERE id = ?', [id]);
  return rows[0];
};

// Insert data baru
exports.insertData = async (data, userId) => {
  const { start_at, id_hris_menus, mode, keterangan, digit, separator, reset_by, prefix } = data;
  const result = await queryAsync(
    'INSERT INTO hris_menus_dokumen (start_at, id_hris_menus, mode, keterangan, digit, separator, reset_by, prefix) VALUES (?,?,?,?,?,?,?,?)',
    [start_at, id_hris_menus, mode, keterangan, digit, separator, reset_by, prefix]
  );
  return result.insertId; // insertId ini akan ada dari mysql
};


// Update data yang sudah ada
exports.updateData = async (id, data) => {
  const { start_at, id_hris_menus, mode, keterangan, digit, separator, reset_by, prefix } = data;
  await queryAsync(
    'UPDATE hris_menus_dokumen SET start_at = ?, id_hris_menus = ?, mode = ?, keterangan = ?, digit = ?, separator = ?, reset_by = ?, prefix = ? WHERE id = ?',
    [start_at, id_hris_menus, mode, keterangan, digit, separator, reset_by, prefix, id]
  );
};

// Hapus data permanen
exports.deleteData = async (id) => {
  await queryAsync('DELETE FROM hris_menus_dokumen WHERE id = ?', [id]);
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.nonaktifData = async (id) => {
  await queryAsync('UPDATE hris_menus_dokumen SET is_active = 0 WHERE id = ?', [id]);
};
