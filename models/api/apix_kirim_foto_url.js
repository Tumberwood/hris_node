const axios = require('axios');
const qs = require('qs'); // npm install qs
const db = require('../../utils/db');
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
