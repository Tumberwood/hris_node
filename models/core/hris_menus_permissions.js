const db = require('../../utils/db');
const { getUserId } = require('../../utils/asyncContext');  // ambil id_users
const ActivityLogger = require('../../utils/activityLogger'); // sesuaikan path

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
    SELECT
      a.id,
      b.title,
      a.hak_create,
      a.hak_update,
      a.hak_delete,
      a.hak_approve,
      a.hak_disapprove,
      a.hak_reject,
      a.hak_unreject,
      a.hak_print
    FROM hris_menus_permissions a
    INNER JOIN hris_menus b ON b.id = a.id_hris_menus
    WHERE a.id_permissions = ? AND b.is_active = 1
    ORDER BY b.id
  `;

  const rows = await queryAsync(sql, [id_header]);

  return { hris_menus_permissions: rows };
};


exports.getCRUD = async (params = {}) => {
  // pakai id_users dan id_hris_menus_pages dari params, fallback ke 0
  const id_users = params.id_users || 0;
  const id_hris_menus_pages = params.id_hris_menus_pages || 0;

  const rows = await queryAsync(`
    SELECT
        c.id_hris_menus,
        d.title,
        MAX(d.urutan) AS urutan,
        CASE WHEN SUM(hak_create) > 0 THEN 1 ELSE 0 END AS hak_create,
        CASE WHEN SUM(hak_update) > 0 THEN 1 ELSE 0 END AS hak_update,
        CASE WHEN SUM(hak_delete) > 0 THEN 1 ELSE 0 END AS hak_delete,
        CASE WHEN SUM(hak_approve) > 0 THEN 1 ELSE 0 END AS hak_approve,
        CASE WHEN SUM(hak_disapprove) > 0 THEN 1 ELSE 0 END AS hak_disapprove,
        CASE WHEN SUM(hak_reject) > 0 THEN 1 ELSE 0 END AS hak_reject,
        CASE WHEN SUM(hak_unreject) > 0 THEN 1 ELSE 0 END AS hak_unreject,
        CASE WHEN SUM(hak_print) > 0 THEN 1 ELSE 0 END AS hak_print
    FROM users e
    LEFT JOIN users_permissions a ON a.id_users = e.id
    LEFT JOIN permissions b ON b.id = a.id_permissions
    LEFT JOIN hris_menus_permissions c ON c.id_permissions = b.id
    LEFT JOIN hris_menus d ON d.id = c.id_hris_menus
    WHERE e.id = ? AND d.id = ?
    GROUP BY c.id_hris_menus, d.title
    ORDER BY urutan ASC
  `, [id_users, id_hris_menus_pages]);

  return { getCRUD: rows };
};

// Insert data baru
exports.insertData = async (data, userId) => {
  const { id_blank_h, kode, keterangan, nama } = data;
  const result = await queryAsync(
    'INSERT INTO blank_d (id_blank_h, kode, keterangan, nama) VALUES (?,?,?,?)',
    [id_blank_h, kode, keterangan, nama]
  );
  return result.insertId; // insertId ini akan ada dari mysql
};


// Update hak akses permission & log activity
exports.updatePermission = async ({ id, data,start_at }) => {
  const { add, edit, del, print, approve, disapprove, reject, unreject } = data;

  const userId = getUserId() || 0;
  try {
    await queryAsync(
      `UPDATE hris_menus_permissions SET 
          start_at = ?, 
          hak_create = ?, 
          hak_update = ?, 
          hak_delete = ?, 
          hak_print = ?, 
          hak_approve = ?, 
          hak_disapprove = ?, 
          hak_reject = ?, 
          hak_unreject = ?
      WHERE id = ?`,
      [start_at, add, edit, del, print, approve, disapprove, reject, unreject, id]
    );

    // --- Insert activity log manual ---

    // Ambil username dari DB
    let username = null;
    if (userId) {
      const rows = await queryAsync('SELECT username FROM users WHERE id = ? ', [userId]);
      if (rows.length > 0) username = rows[0].username;
    }

    // Buat ActivityLogger dengan username
    const logger = new ActivityLogger('hris_menus_permissions', { userId, userName: username });// username bisa ditambah jika ada
    await logger.log('EDIT', id, 'Update hak akses permission');

    return { success: true };
  } catch (error) {
    console.error('Error update permission:', error);
    return { success: false, error: error.message };
  }
};