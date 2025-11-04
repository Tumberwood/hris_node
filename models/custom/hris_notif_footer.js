const db = require('../../utils/db');
const { getUserId } = require('../../utils/asyncContext');  // ambil id_users

async function queryAsync(sql, params = []) {
  const pool = await db.getPool();
  const request = pool.request();

  if (Array.isArray(params)) {
    params.forEach((p, i) => request.input(`p${i}`, p));
    let paramIndex = 0;
    sql = sql.replace(/\?/g, () => `@p${paramIndex++}`);
  } else if (typeof params === 'object' && params !== null) {
    for (const key in params) {
      request.input(key, params[key]);
    }
  }

  const queryType = sql.trim().split(' ')[0].toLowerCase();

  if (queryType === 'insert') {
    // Tambahkan OUTPUT INSERTED.id secara otomatis kalau belum ada
    if (!/output\s+inserted\.id/i.test(sql)) {
      sql = sql.replace(/values/i, 'OUTPUT INSERTED.id VALUES');
    }
    const result = await request.query(sql);
    return {
      insertId: result.recordset[0].id,
      affectedRows: result.rowsAffected[0] || 0
    };
  } else {
    const result = await request.query(sql);
    if (queryType === 'select') return result.recordset;
    return { affectedRows: result.rowsAffected[0] || 0 };
  }
}

// Ambil semua data aktif
exports.getData = async (data = {}) => {
  let where = '';
  if (data.is_active) {
    where = `WHERE is_active IN (${data.is_active})`;
  }

  const rows = await queryAsync(`
    SELECT 
    * 
    FROM hris_notif_footer 
    ${where} 
    ORDER BY id ASC
  `);
  return { hris_notif_footer_table: rows };
};

// Ambil semua data aktif
exports.getAktifFooter = async () => {
  const rows = await queryAsync('SELECT * FROM hris_notif_footer WHERE is_active = 1 ORDER BY id ASC');
  return { getAktifFooter: rows };
};

// Ambil satu data untuk edit
exports.getDataById = async (id) => {
  const rows = await queryAsync('SELECT * FROM hris_notif_footer WHERE id = ?', [id]);
  return rows[0];
};

// Insert data baru
exports.insertData = async (data, userId) => {
  const { start_at, keterangan, color } = data;
  const result = await queryAsync(
    'INSERT INTO hris_notif_footer (created_by, start_at, keterangan, color) VALUES (?,?,?,?)',
    [userId, start_at, keterangan, color]
  );
  return result.insertId; // insertId ini akan ada dari mysql
};


// Update data yang sudah ada
exports.updateData = async (id, data) => {
  const { start_at, keterangan, color } = data;
  await queryAsync(
    'UPDATE hris_notif_footer SET start_at = ?, keterangan = ?, color = ? WHERE id = ?',
    [start_at, keterangan, color, id]
  );
};

// Hapus data permanen
exports.deleteData = async (id) => {
  await queryAsync('DELETE FROM hris_notif_footer WHERE id = ?', [id]);
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.nonaktifData = async (id) => {
  await queryAsync('UPDATE hris_notif_footer SET is_active = 0 WHERE id = ?', [id]);
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.aktifkanData = async (id) => {
  await queryAsync('UPDATE hris_notif_footer SET is_active = 1 WHERE id = ?', [id]);
};
