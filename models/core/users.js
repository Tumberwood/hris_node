const db = require('../../utils/db');
const bcrypt = require('bcryptjs');  // tambah require bcryptjs

async function queryAsync(sql, params = []) {
  try {
    const pool = await db.getPool();
    const request = pool.request();

    params.forEach((p, i) => request.input(`p${i}`, p));

    let paramIndex = 0;
    let sqlFixed = sql.replace(/\?/g, () => `@p${paramIndex++}`);

    // Jika query INSERT dan belum ada OUTPUT, tambahkan OUTPUT INSERTED.id
    if (/^\s*insert/i.test(sql) && !/OUTPUT\s+INSERTED/i.test(sql)) {
      // Temukan posisi "VALUES" dan sisipkan OUTPUT INSERTED.id AS insertId sebelum VALUES
      sqlFixed = sqlFixed.replace(/values/i, 'OUTPUT INSERTED.id AS insertId VALUES');
    }

    const result = await request.query(sqlFixed);

    // assign insertId agar lebih mudah
    if (/insert/i.test(sqlFixed) && /OUTPUT\s+INSERTED\.id/i.test(sqlFixed)) {
      result.insertId = result.recordset?.[0]?.insertId ?? null;
    }

    return result;
  } catch (err) {
    throw err;
  }
}

// Ambil data user lengkap dengan permissions yang dipilih
exports.getData = async () => {
  try {
    // Ambil data users dengan nama permissions (STRING_AGG)
    const usersResult = await queryAsync(`
      SELECT 
          a.*,
          p.permissions_nama,
          k.nama_karyawan
      FROM users a
      LEFT JOIN m_karyawan k on k.kd_karyawan = a.kd_karyawan
      LEFT JOIN (
          SELECT c.id_users, STRING_AGG(d.nama, ', ') AS permissions_nama
          FROM users_permissions c
          JOIN permissions d ON d.id = c.id_permissions AND d.is_active = 1
          GROUP BY c.id_users
      ) p ON p.id_users = a.id
      WHERE a.is_active = 1
      ORDER BY a.id ASC
    `);
    const users = usersResult.recordset; // <- ambil recordset

    // Ambil semua permissions aktif
    const allPermissionsResult = await queryAsync(`
      SELECT * FROM permissions WHERE is_active = 1 ORDER BY id ASC
    `);
    const allPermissions = allPermissionsResult.recordset;

    // Ambil semua relasi user-permissions
    const usersPermissionsResult = await queryAsync(`
      SELECT id_users, id_permissions FROM users_permissions
    `);
    const usersPermissions = usersPermissionsResult.recordset;

    // Mapping user -> array id_permissions
    const mapuserPermissions = {};
    usersPermissions.forEach(mp => {
      if (!mapuserPermissions[mp.id_users]) mapuserPermissions[mp.id_users] = [];
      mapuserPermissions[mp.id_users].push(mp.id_permissions);
    });

    // Tambahkan selectedPermissions ke tiap user
    users.forEach(user => {
      user.selectedPermissions = mapuserPermissions[user.id] || [];
    });

    return { users_table: users, permissions_table: allPermissions };

  } catch (err) {
    console.error('Error in getData users:', err);
    throw err; // lempar error supaya bisa ditangani di controller
  }
};

// Ambil data user berdasarkan id
exports.getDataById = async (id) => {
  const rows = await queryAsync('SELECT * FROM users WHERE id = ?', [id]);
  return rows[0];
};


// Insert user baru: simpan username + hashed password + permissions
exports.insertData = async (data) => {
  const { start_at, is_solusi, kd_karyawan, username, name, email, password, permissions = [] } = data;

  // Hash password sebelum simpan
  const hashedPassword = password;

  // Insert user
  const result = await queryAsync(
    'INSERT INTO users (start_at, is_solusi, kd_karyawan, username, name, email, password) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [start_at, is_solusi, kd_karyawan, username, name, email, hashedPassword]
  );

  console.log(result);
  
  const userId = result.insertId;

  // Insert relasi permission jika ada
  if (permissions.length > 0) {
    for (const pid of permissions) {
      await queryAsync(
        'INSERT INTO users_permissions (id_users, id_permissions) VALUES (?, ?)',
        [userId, pid]
      );
    }
  }

  // Insert ke tabel user_customize
  await queryAsync('INSERT INTO user_customize (id_users) VALUES (?)', [userId]);

  return { id: userId };
};

// Update user: hanya username dan permissions (password tidak diubah)
exports.updateData = async (id, data) => {
  const { is_solusi, kd_karyawan, start_at, name, permissions = [] } = data;

  await queryAsync(
    'UPDATE users SET is_solusi = ?, kd_karyawan = ?, start_at = ?, name = ? WHERE id = ?',
    [is_solusi, kd_karyawan, start_at, name, id]
  );

  // Hapus permission lama
  await queryAsync('DELETE FROM users_permissions WHERE id_users = ?', [id]);

  // Insert permission baru jika ada
  if (permissions.length > 0) {
    for (const pid of permissions) {
      await queryAsync(
        'INSERT INTO users_permissions (id_users, id_permissions) VALUES (?, ?)',
        [id, pid]
      );
    }
  }
};

// Hapus user permanen
exports.deleteData = async (id) => {
  await queryAsync('DELETE FROM users WHERE id = ?', [id]);
};

// Nonaktifkan user (ubah is_active jadi 0)
exports.nonaktifData = async (id) => {
  await queryAsync('UPDATE users SET is_active = 0 WHERE id = ?', [id]);
};

// Ambil permission id terkait user tertentu
exports.getPermissionsByuserId = async (id_users) => {
  const rows = await queryAsync(`
    SELECT id_permissions 
    FROM users_permissions 
    WHERE id_users = ?
  `, [id_users]);
  return rows.map(row => row.id_permissions);
};

// Cek apakah nilai field (username/email) sudah unik, excludeId opsional untuk edit
exports.isUnique = async (field, value, excludeId = null) => {
  if (!['username', 'email'].includes(field)) {
    throw new Error('Field tidak valid untuk pengecekan uniqueness');
  }

  let sql = `SELECT COUNT(*) as count FROM users WHERE ${field} = ?`;
  const params = [value];

  if (excludeId) {
    sql += ' AND id != ?';
    params.push(excludeId);
  }

  const rows = await queryAsync(sql, params);
  return rows[0].count === 0;
};

// Update hak akses permission
exports.unblockUser = async ({ id}) => {
 
  try {
      await queryAsync(
          `UPDATE users SET 
            is_blokir = 0, 
            failed_login = 0
          WHERE id = ?`,
          [id]
      );

      // selalu return object, mirip getData
      return { success: true };
  } catch (error) {
      console.error('Error update permission:', error);
      return { success: false, error: error.message };
  }
};

// select2_users
exports.select2_users = async () => {
  const rows = await queryAsync(`
    SELECT 
      a.id,
      a.username nama
    FROM users a
    WHERE a.is_active = 1
  `);
  return { select2_users: rows };
};
