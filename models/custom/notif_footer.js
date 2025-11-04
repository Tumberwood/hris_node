const db = require('../../utils/db');
const { getUserId } = require('../../utils/asyncContext');  // ambil id_users

// Helper Promise wrapper
function queryAsync(sql, params = []) {
  return new Promise(async (resolve, reject) => {
    try {
      const pool = await db.getPool();
      const request = pool.request();

      params.forEach((p, i) => {
        request.input(`p${i}`, p);
      });

      let paramIndex = 0;
      const sqlFixed = sql.replace(/\?/g, () => `@p${paramIndex++}`);

      const result = await request.query(sqlFixed);

      // 🧠 Tambahan: kalau query INSERT, ambil ID terakhir
      if (/^\s*insert/i.test(sql)) {
        const idResult = await pool.request().query('SELECT SCOPE_IDENTITY() AS insertId');
        result.insertId = idResult.recordset[0].insertId;
      }

      resolve(result); // ⬅️ ubah ini
    } catch (err) {
      reject(err);
    }
  });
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
    FROM notif_footer 
    ${where} 
    ORDER BY id ASC
  `);
  return { notif_footer_table: rows };
};

// Ambil semua data aktif
exports.getAktifFooter = async () => {
  const rows = await queryAsync('SELECT * FROM notif_footer WHERE is_active = 1 ORDER BY id ASC');
  return { getAktifFooter: rows };
};

// Ambil satu data untuk edit
exports.getDataById = async (id) => {
  const rows = await queryAsync('SELECT * FROM notif_footer WHERE id = ?', [id]);
  return rows[0];
};

// Insert data baru
exports.insertData = async (data, userId) => {
  const { start_at, keterangan, color } = data;
  const result = await queryAsync(
    'INSERT INTO notif_footer (created_by, start_at, keterangan, color) VALUES (?,?,?,?)',
    [userId, start_at, keterangan, color]
  );
  return result.insertId; // insertId ini akan ada dari mysql
};


// Update data yang sudah ada
exports.updateData = async (id, data) => {
  const { start_at, keterangan, color } = data;
  await queryAsync(
    'UPDATE notif_footer SET start_at = ?, keterangan = ?, color = ? WHERE id = ?',
    [start_at, keterangan, color, id]
  );
};

// Hapus data permanen
exports.deleteData = async (id) => {
  await queryAsync('DELETE FROM notif_footer WHERE id = ?', [id]);
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.nonaktifData = async (id) => {
  await queryAsync('UPDATE notif_footer SET is_active = 0 WHERE id = ?', [id]);
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.aktifkanData = async (id) => {
  await queryAsync('UPDATE notif_footer SET is_active = 1 WHERE id = ?', [id]);
};
