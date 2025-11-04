const db = require('../../utils/db');
const moment = require('moment');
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

exports.getData = async ({ id_header, is_active }) => {
  if (is_active) {
    where = `WHERE a.is_active IN (${is_active})`;
  }
  const sql = `
    SELECT 
      a.*,
      FORMAT(a.tanggal, "dd MMM yyyy") tanggal,
      name dibuat_oleh 
    FROM task_list_d a
    INNER JOIN users b on b.id = a.created_by
    ${where} AND a.id_task_list_h = ? 
    ORDER BY a.id ASC
  `;

  const rows = await queryAsync(sql, [id_header]);

  return { task_list_d: rows };
};


// Ambil satu data untuk edit
exports.getDataById = async (id) => {
  const rows = await queryAsync('SELECT * FROM task_list_d WHERE id = ?', [id]);
  return rows[0];
};

// Insert data baru
exports.insertData = async (data, userId) => {
  var { id_task_list_h, start_at, status, keterangan, tanggal } = data;
  var tanggal_ymd = moment(tanggal, 'DD MMM YYYY').format('YYYY-MM-DD');

  const result = await queryAsync(
    'INSERT INTO task_list_d (created_by, id_task_list_h, start_at, status, keterangan, tanggal) VALUES (?,?,?,?,?,?)',
    [userId, id_task_list_h, start_at, status, keterangan, tanggal_ymd]
  );
  return { id: result.insertId, table: 'task_list_d' };
};


// Update data yang sudah ada
exports.updateData = async (id, data) => {
  var { id_task_list_h, start_at, status, keterangan, tanggal } = data;
  var tanggal_ymd = moment(tanggal, 'DD MMM YYYY').format('YYYY-MM-DD');

  await queryAsync(
    'UPDATE task_list_d SET id_task_list_h = ?, start_at = ?, status = ?, keterangan = ?, tanggal = ? WHERE id = ?',
    [id_task_list_h, start_at, status, keterangan, tanggal_ymd, id]
  );
  return { id, table: 'task_list_d' };
};

// Hapus data permanen
exports.deleteData = async (id) => {
  await queryAsync('DELETE FROM task_list_d WHERE id = ?', [id]);
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.nonaktifData = async (id) => {
  await queryAsync('UPDATE task_list_d SET is_active = 0 WHERE id = ?', [id]);
  return { id, table: 'task_list_d' };
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.aktifkanData = async (id) => {
  await queryAsync('UPDATE task_list_d SET is_active = 1 WHERE id = ?', [id]);
};