const db = require('../../utils/db');

exports.sendApi = async ({ username, password }) => {
  try {
    if (!username || !password) {
      return 0;
    }

    const users = await db.query(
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
