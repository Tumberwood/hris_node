const axios = require('axios');
const qs = require('qs'); // npm install qs
const db = require('../../utils/db');
const ActivityLogger = require('../../utils/activityLogger'); // sesuaikan path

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

// Apps Script URL
const APPS_SCRIPT_URL =
  'https://script.google.com/macros/s/AKfycbzBMJbX-yodqSmtP84hGsvJ-QskKQRSqPT0B8kSk763dpFG899kIp-1njFqt_gwQYh_aQ/exec';

exports.sendApi = async ({ username, nosj, tahapan, extension }) => {
  try {
    // 🔹 Validasi input
    if (!nosj) return 'No SJ wajib diisi';
    if (!tahapan) return 'Tahapan wajib diisi';

    // 🔹 Cek SJ di DB
    const cek_sj = await queryAsync(
      `
      SELECT a.id AS id_apix_jadwalmuat
      FROM apix_jadwalmuat a
      WHERE a.nosj = ?
    `,
      [nosj]
    );

    if (!cek_sj || cek_sj.length === 0) {
      return `No SJ (${nosj}) tidak ditemukan!`;
    }

    const id_apix_jadwalmuat = cek_sj[0].id_apix_jadwalmuat;
    const filename = `${tahapan}_${nosj}${extension}`;

    // 🔹 Panggil Apps Script untuk cari file di Google Drive
    const response = await axios.post(
      APPS_SCRIPT_URL,
      { filename }, // langsung JSON
      { headers: { 'Content-Type': 'application/json' } }
    );

    const resData = response.data;

    if (!resData.success) {
      return `File (${filename}) tidak ditemukan di Google Drive`
    }

    // 🔹 Ambil file terbaru berdasarkan waktu modified DESC
    const latestFile = resData.files.sort(
      (a, b) => new Date(b.modified) - new Date(a.modified)
    )[0];

    const link = latestFile.url;

    // 🔹 Update DB
    await queryAsync(
      `
      UPDATE apix_jadwalmuat
      SET url_foto_kirim = ?
      WHERE id = ?
    `,
      [link, id_apix_jadwalmuat]
    );
    
    var track = await queryAsync(`
      SELECT 
        id as id_users
      FROM users 
      WHERE username = ? AND is_active = 1
      `, [username]
    );
    var id_users = track[0].id_users;
    
    // Buat ActivityLogger dengan username
    const logger = new ActivityLogger('apix_jadwalmuat', { id_users, userName: username });
    await logger.log('UPLOAD', id_apix_jadwalmuat, 'Upload Foto: ');


    // 🔹 Return hasil sukses
    return 'Upload sukses dan database terupdate';
  } catch (err) {
    console.error(
      'sendApi error:',
      err.response ? err.response.data : err.message
    );
    return err.message;
  }
};
