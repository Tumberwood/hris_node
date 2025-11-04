const db = require('../../utils/db');
const moment = require('moment');
const { getUserId, hakakses_user } = require('../../utils/asyncContext');  // ambil id_users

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

exports.getData = async (data = {}) => {
  const hakakses = await hakakses_user() || [];  // <-- pakai nama lain
  // console.log(hakakses);

  const start_date = data.start_date ? moment(data.start_date, 'DD MMM YYYY').format('YYYY-MM-DD') : null;
  const end_date   = data.end_date   ? moment(data.end_date, 'DD MMM YYYY').format('YYYY-MM-DD') : null;

  let where = '';

  if (data.status) {
    if (data.status == 'All') {      
      where += ` AND a.status IN ('Open', 'Done')`;
    } else {
      where += ` AND a.status = "${data.status}"`;
    }
  }

  const rows = await queryAsync(
    `SELECT 
      b.menu,
      b.kepada,
      FORMAT(a.tanggal, "yyyy-MM-dd") tanggal_ymd,
      FORMAT(a.tanggal, "dd MMM yyyy") tanggal,
      c.name,
      a.keterangan,
      a.status
    FROM task_list_d a
    INNER JOIN task_list_h b ON b.id = a.id_task_list_h
    INNER JOIN users c ON c.id = a.created_by
    WHERE a.is_active = 1 AND b.is_active = 1 ${where}` +
    (start_date && end_date ? ` AND a.tanggal BETWEEN ? AND ?` : '') +
    ` ORDER BY a.id ASC`,
    start_date && end_date ? [start_date, end_date] : []
  );

  return { task_list_r_table: rows };
};

// Ambil satu data untuk edit
exports.getDataById = async (id) => {
  const rows = await queryAsync('SELECT * FROM blank_h WHERE id = ?', [id]);
  return rows[0];
};

// Insert data baru
exports.insertData = async (data, userId) => {
  var { start_at, kode, nama, tanggal, keterangan } = data;
  const tanggal_ymd = moment(tanggal, 'DD MMM YYYY').format('YYYY-MM-DD');

  const result = await queryAsync(
    'INSERT INTO blank_h (created_by, start_at, kode, nama, tanggal, keterangan) VALUES (?,?,?,?,?,?)',
    [userId, start_at, kode, nama, tanggal_ymd, keterangan]
  );

  return { id: result.insertId, table: 'blank_h' };
};


// Update data yang sudah ada
exports.updateData = async (id, data) => {
  var { start_at, kode, nama, tanggal, keterangan } = data;
  const tanggal_ymd = moment(tanggal, 'DD MMM YYYY').format('YYYY-MM-DD');

  await queryAsync(
    'UPDATE blank_h SET start_at = ?, kode = ?, nama = ?, tanggal = ?, keterangan = ? WHERE id = ?',
    [start_at, kode, nama, tanggal_ymd, keterangan, id]
  );
  return { id, table: 'blank_h' };
};

// Hapus data permanen
exports.deleteData = async (id) => {
  await queryAsync('DELETE FROM blank_h WHERE id = ?', [id]);
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.nonaktifData = async (id) => {
  await queryAsync('UPDATE blank_h SET is_active = 0 WHERE id = ?', [id]);
  return { id, table: 'blank_h' };
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.aktifkanData = async (id) => {
  await queryAsync('UPDATE blank_h SET is_active = 1 WHERE id = ?', [id]);
};