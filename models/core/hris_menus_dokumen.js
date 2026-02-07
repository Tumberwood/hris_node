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
  let sqlFixed = sql.replace(/\?/g, () => `@p${paramIndex++}`);

  // Jika query INSERT dan belum ada OUTPUT INSERTED, tambahkan otomatis
  if (/^\s*insert/i.test(sql) && !/OUTPUT\s+INSERTED/i.test(sql)) {
    // Sisipkan OUTPUT INSERTED.id AS insertId sebelum VALUES
    sqlFixed = sqlFixed.replace(/values/i, 'OUTPUT INSERTED.id AS insertId VALUES');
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

exports.getData = async ({ id_header }) => {

  const sql = `
    SELECT * 
    FROM hris_menus_dokumen 
    WHERE is_active = 1 AND id_hris_menus = ? 
    ORDER BY id ASC
  `;

  const rows = await db.query(sql, [id_header]);

  return { hris_menus_dokumen: rows };
};


// Ambil satu data untuk edit
exports.getDataById = async (id) => {
  const rows = await db.query('SELECT * FROM hris_menus_dokumen WHERE id = ?', [id]);
  return rows[0];
};

// Insert data baru
exports.insertData = async (data, userId) => {
  const { start_at, id_hris_menus, mode, keterangan, digit, separator, reset_by, prefix } = data;
  const result = await db.query(
    'INSERT INTO hris_menus_dokumen (start_at, id_hris_menus, mode, keterangan, digit, separator, reset_by, prefix) VALUES (?,?,?,?,?,?,?,?)',
    [start_at, id_hris_menus, mode, keterangan, digit, separator, reset_by, prefix]
  );
  return result.insertId; // insertId ini akan ada dari mysql
};


// Update data yang sudah ada
exports.updateData = async (id, data) => {
  const { start_at, id_hris_menus, mode, keterangan, digit, separator, reset_by, prefix } = data;
  await db.query(
    'UPDATE hris_menus_dokumen SET start_at = ?, id_hris_menus = ?, mode = ?, keterangan = ?, digit = ?, separator = ?, reset_by = ?, prefix = ? WHERE id = ?',
    [start_at, id_hris_menus, mode, keterangan, digit, separator, reset_by, prefix, id]
  );
};

// Hapus data permanen
exports.deleteData = async (id) => {
  await db.query('DELETE FROM hris_menus_dokumen WHERE id = ?', [id]);
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.nonaktifData = async (id) => {
  await db.query('UPDATE hris_menus_dokumen SET is_active = 0 WHERE id = ?', [id]);
};
