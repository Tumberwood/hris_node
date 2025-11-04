const db = require('../../utils/db');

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

      resolve(result.recordset); // penting: ambil recordset, bukan objek full
    } catch (err) {
      reject(err);
    }
  });
}

exports.sendApi = async ({ username, password }) => {
  try {
    if (!username || !password) {
      return 0;
    }

    const users = await queryAsync(
      `SELECT id, username, password, name
       FROM users
       WHERE username = ? AND is_active = 1`,
      [username]
    );

    if (users.length === 0) {
      return 0; // username tidak ditemukan
    }

    const user = users[0];

    // 🔹 Langsung bandingkan string password
    if (user.password !== password) {
      return 0; // password salah
    }

    // 🔹 Login sukses
    return 1;

  } catch (err) {
    console.error('sendApi login error:', err);
    return 0;
  }
};
