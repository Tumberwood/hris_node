const db = require('../../utils/db');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { sendEmail } = require('../../utils/mailer');

// Helper untuk query (MariaDB via db wrapper)
async function queryAsync(sql, params = []) {
  const pool = await db.getPool();
  const request = pool.request();

  params.forEach((p, i) => {
    request.input(`p${i}`, p);
  });

  let paramIndex = 0;
  let sqlFixed = sql.replace(/\?/g, () => `@p${paramIndex++}`);

  const result = await request.query(sqlFixed);

  const queryType = sql.trim().split(' ')[0].toLowerCase();

  if (queryType === 'select') {
    return result; // {recordset: [...]}
  } else if (queryType === 'insert') {
    const insertId = result.insertId ?? result.recordset?.[0]?.insertId ?? null;
    return {
      insertId,
      affectedRows: result.rowsAffected?.[0] || 0,
      recordset: result.recordset || [],
    };
  } else if (queryType === 'update' || queryType === 'delete') {
    return { affectedRows: result.rowsAffected?.[0] || 0, recordset: result.recordset || [] };
  }
  return result;
}

module.exports = {
  // === 1. Kirim Email Reset Password ===
  sendResetEmail: async (email) => {
    try {
      // Cek user
      const users = await queryAsync('SELECT id, email FROM users WHERE email = ?', [email]);
      const rows = users.recordset || [];
      if (rows.length === 0) {
        return { success: false, message: 'Email tidak ditemukan' };
      }

      const user = rows[0];
      const token = crypto.randomBytes(32).toString('hex');
      const expireAt = new Date(Date.now() + 60 * 60 * 1000); // 1 jam ke depan

      // Upsert untuk MariaDB/MySQL
      await queryAsync(
        `
        INSERT INTO password_resets (user_id, token, expire_at)
        VALUES (?, ?, ?)
        ON DUPLICATE KEY UPDATE token = VALUES(token), expire_at = VALUES(expire_at)
        `,
        [user.id, token, expireAt]
      );

      const resetUrl = `${process.env.BASE_URL}/forgot-password/reset/${token}`;

      const htmlContent = `
        <p>Anda menerima email ini karena ada permintaan reset password.</p>
        <p>Klik tautan berikut untuk reset password Anda:</p>
        <p><a href="${resetUrl}">${resetUrl}</a></p>
        <p>Link ini berlaku selama 1 jam.</p>
      `;

      await sendEmail(user.email, 'Reset Password', htmlContent, true);

      return { success: true };
    } catch (err) {
      console.error('sendResetEmail error:', err);
      return { success: false, message: 'Gagal mengirim email' };
    }
  },

  // === 2. Verifikasi Token ===
  verifyToken: async (token) => {
    try {
      const result = await queryAsync(
        `SELECT * FROM password_resets WHERE token = ? AND expire_at > NOW()`,
        [token]
      );
      return (result.recordset || []).length > 0;
    } catch (err) {
      console.error('verifyToken error:', err);
      return false;
    }
  },

  // === 3. Reset Password ===
  resetPassword: async (token, newPassword) => {
    try {
      const result = await queryAsync(
        `SELECT * FROM password_resets WHERE token = ? AND expire_at > NOW()`,
        [token]
      );

      const rows = result.recordset || [];
      if (rows.length === 0) {
        return { success: false, message: 'Token tidak valid atau sudah kadaluarsa' };
      }

      const reset = rows[0];
      const hashed = await bcrypt.hash(newPassword, 10);

      await queryAsync(`UPDATE users SET password = ? WHERE id = ?`, [hashed, reset.user_id]);
      await queryAsync(`DELETE FROM password_resets WHERE token = ?`, [token]);

      return { success: true };
    } catch (err) {
      console.error('resetPassword error:', err);
      return { success: false, message: 'Gagal mengubah password' };
    }
  },
};
