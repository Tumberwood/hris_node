const db = require('../../utils/db');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');

module.exports = async function handleLogin(req, res) {
  const { username, password, remember } = req.body;

  // Ambil settings dulu
  db.query('SELECT blokir_login, max_failed_login FROM settings ', (errSettings, settingsRes) => {
    if (errSettings) return console.log(errSettings);

    const settings = settingsRes[0] || {};
    const blokirLoginAktif = settings.blokir_login === 1;
    const maxFailedLogin = settings.max_failed_login || 6; // default 6

    db.query('SELECT * FROM users WHERE username = ?', [username], async (error, results) => {
      if (error) return console.log(error);

      if (results.length === 0) {
        return res.render('core/login', { message: 'Username tidak ditemukan' });
      }

      const user = results[0];

      // Cek blokir hanya kalau fitur aktif
      if (blokirLoginAktif && user.is_blokir) {
        return res.render('core/login', { message: 'Akun diblokir karena terlalu banyak percobaan gagal' });
      }

      const passwordMatch = await bcrypt.compare(password, user.password);

      if (passwordMatch) {
        // Reset failed_login jika berhasil login
        await new Promise((resolve, reject) => {
          db.query('UPDATE users SET failed_login = 0 WHERE id = ?', [user.id], (err) => {
            if (err) return reject(err);
            resolve();
          });
        });

        req.session.loggedin = true;
        req.session.userId = user.id;
        req.session.userName = user.username;

        if (remember) {
          const token = crypto.randomBytes(64).toString('hex');
          db.query('UPDATE users SET remember_token = ? WHERE id = ?', [token, user.id]);
          res.cookie('remember_token', token, {
            maxAge: 30 * 24 * 60 * 60 * 1000,
            httpOnly: true,
          });
        }

        res.redirect('/dashboard');
      } else {
        if (blokirLoginAktif) {
          // Increment failed_login
          const failed = user.failed_login + 1;
          const isBlokir = failed >= maxFailedLogin ? 1 : 0;

          await new Promise((resolve, reject) => {
            db.query('UPDATE users SET failed_login = ?, is_blokir = ? WHERE id = ?', [failed, isBlokir, user.id], (err) => {
              if (err) return reject(err);
              resolve();
            });
          });

          const message = isBlokir
            ? `Password salah. Akun diblokir karena percobaan gagal mencapai ${maxFailedLogin}.`
            : `Password salah. Percobaan gagal ke-${failed} dari ${maxFailedLogin}.`;

          res.render('core/login', { message });
        } else {
          // Fitur blokir tidak aktif, hanya kasih pesan salah password
          res.render('core/login', { message: 'Password salah.' });
        }
      }
    });
  });
};
