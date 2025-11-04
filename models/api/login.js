const db = require('../../utils/db');
const bcrypt = require('bcryptjs');  // tambah require bcryptjs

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

exports.sendApi = async ({ username, password }) => {
  try {
    // Validasi input
    if (!username || !password) {
      return 0;
    }

    // Cari user berdasarkan username
    const users = await queryAsync(
      `SELECT id, username, password, name
       FROM users
       WHERE username = ? AND is_active = 1
       `,
      [username]
    );

    if (users.length === 0) {
      return 0; // Username tidak ditemukan
    }

    const user = users[0];

    // Cek password terenkripsi pakai bcrypt
    const passwordMatch = await bcrypt.compare(password, user.password);
    if (!passwordMatch) {
      return 0; // Password salah
    }

    // Kalau login sukses
    return 1;

  } catch (err) {
    console.error('sendApi login error:', err);
    return 0;
  }
};