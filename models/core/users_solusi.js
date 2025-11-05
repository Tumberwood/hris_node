const db = require('../../utils/db');
const bcrypt = require('bcryptjs'); // hash password

// Helper Query Async untuk SQL Server
async function queryAsync(sql, params = []) {
  const pool = await db.getPool();
  const request = pool.request();

  params.forEach((p, i) => {
    request.input(`p${i}`, p);
  });

  let paramIndex = 0;
  const sqlFixed = sql.replace(/\?/g, () => `@p${paramIndex++}`);

  const result = await request.query(sqlFixed);

  // Jika INSERT, ambil ID terakhir (SQL Server)
  if (/^\s*insert/i.test(sql)) {
    const idResult = await pool.request().query('SELECT SCOPE_IDENTITY() AS insertId');
    result.insertId = idResult.recordset[0].insertId;
  }

  return result;
}

// =============================
//  GET ALL USERS
// =============================
exports.getData = async () => {
  try {
    // Ambil data user + permission names
    const usersResult = await queryAsync(`
      SELECT 
        a.*,
        p.permissions_nama
      FROM users a
      LEFT JOIN (
        SELECT c.id_users, STRING_AGG(d.nama, ', ') AS permissions_nama
        FROM users_permissions c
        JOIN permissions d ON d.id = c.id_permissions AND d.is_active = 1
        GROUP BY c.id_users
      ) p ON p.id_users = a.id
      WHERE a.is_active = 1
      ORDER BY a.id ASC
    `);

    const users = usersResult.recordset;

    // Ambil semua permissions aktif
    const allPermissionsResult = await queryAsync(`
      SELECT * FROM permissions WHERE is_active = 1 ORDER BY id ASC
    `);
    const allPermissions = allPermissionsResult.recordset;

    // Ambil semua relasi user-permission
    const usersPermissionsResult = await queryAsync(`
      SELECT id_users, id_permissions FROM users_permissions
    `);
    const usersPermissions = usersPermissionsResult.recordset;

    // Map user -> list permission IDs
    const mapUserPermissions = {};
    usersPermissions.forEach(mp => {
      if (!mapUserPermissions[mp.id_users]) mapUserPermissions[mp.id_users] = [];
      mapUserPermissions[mp.id_users].push(mp.id_permissions);
    });

    // Tambahkan ke objek user
    users.forEach(user => {
      user.selectedPermissions = mapUserPermissions[user.id] || [];
    });

    return { users_solusi_table: users, permissions_table: allPermissions };
  } catch (err) {
    console.error('Error in getData users_solusi:', err);
    throw err;
  }
};

// =============================
//  GET USER BY ID
// =============================
exports.getDataById = async (id) => {
  const result = await queryAsync('SELECT * FROM users WHERE id = ?', [id]);
  return result.recordset[0];
};

// =============================
//  INSERT USER BARU
// =============================
exports.insertData = async (data) => {
  const { start_at, is_solusi, username, name, email, password, permissions = [] } = data;

  // Hash password
  const hashedPassword = await bcrypt.hash(password, 8);

  const result = await queryAsync(
    'INSERT INTO users (start_at, is_solusi, username, name, email, password) VALUES (?, ?, ?, ?, ?, ?)',
    [start_at, is_solusi, username, name, email, hashedPassword]
  );

  const userId = result.insertId;

  // Insert permissions (loop per record)
  if (permissions && permissions.length > 0) {
    for (const pid of permissions) {
      await queryAsync(
        'INSERT INTO users_permissions (id_users, id_permissions) VALUES (?, ?)',
        [userId, pid]
      );
    }
  }

  // Tambahkan ke user_customize
  await queryAsync('INSERT INTO user_customize (id_users) VALUES (?)', [userId]);

  return userId;
};

// =============================
//  UPDATE USER
// =============================
exports.updateData = async (id, data) => {
  const { is_solusi, start_at, name, permissions = [] } = data;

  await queryAsync(
    'UPDATE users SET is_solusi = ?, start_at = ?, name = ? WHERE id = ?',
    [is_solusi, start_at, name, id]
  );

  // Hapus permission lama
  await queryAsync('DELETE FROM users_permissions WHERE id_users = ?', [id]);

  // Insert permission baru
  if (permissions && permissions.length > 0) {
    for (const pid of permissions) {
      await queryAsync(
        'INSERT INTO users_permissions (id_users, id_permissions) VALUES (?, ?)',
        [id, pid]
      );
    }
  }
};

// =============================
//  DELETE USER
// =============================
exports.deleteData = async (id) => {
  await queryAsync('DELETE FROM users WHERE id = ?', [id]);
};

// =============================
//  NONAKTIFKAN USER
// =============================
exports.nonaktifData = async (id) => {
  await queryAsync('UPDATE users SET is_active = 0 WHERE id = ?', [id]);
};

// =============================
//  GET PERMISSIONS BY USER ID
// =============================
exports.getPermissionsByuserId = async (id_users) => {
  const result = await queryAsync(
    'SELECT id_permissions FROM users_permissions WHERE id_users = ?',
    [id_users]
  );
  return result.recordset.map(r => r.id_permissions);
};

// =============================
//  CEK UNIQUE FIELD
// =============================
exports.isUnique = async (field, value, excludeId = null) => {
  if (!['username', 'email'].includes(field)) {
    throw new Error('Field tidak valid untuk pengecekan uniqueness');
  }

  let sql = `SELECT COUNT(*) AS count FROM users WHERE ${field} = ?`;
  const params = [value];

  if (excludeId) {
    sql += ' AND id != ?';
    params.push(excludeId);
  }

  const result = await queryAsync(sql, params);
  const count = result.recordset[0].count;
  return count === 0;
};

// =============================
//  UNBLOCK USER
// =============================
exports.unblockUser = async ({ id }) => {
  try {
    await queryAsync(
      `UPDATE users SET 
        is_blokir = 0, 
        failed_login = 0
      WHERE id = ?`,
      [id]
    );

    return { success: true };
  } catch (error) {
    console.error('Error unblockUser:', error);
    return { success: false, error: error.message };
  }
};
