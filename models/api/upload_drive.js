const axios = require('axios');
const qs = require('qs'); // npm install qs
const db = require('../../utils/db');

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
const APPS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbw-m1nN3eseL-SwvpMs01xcVn_CxFt5Q4HlUvMdRTAZA0WsYSLAzzTJiu4UhFczr8JFGg/exec';

/**
 * 
 * Cara Upload Files testing di postman
 * http://localhost:5001/api/upload/apix_muat_foto
 * 
 * Body -> form-data
 * Paremeter: 
 *  file (input file)
 *  nosj (text)
 */
exports.sendApi = async (data) => {
  try {
    if (!data.file || !data.file.buffer) {
      return { success: false, message: 'File belum dipilih' };
    }

    if (!data.nosj) {
      return { success: false, message: 'No SJ Wajib diisi' };
    }

    // Cek SJ
    const cek_sj = await queryAsync(`
      SELECT a.id AS id_apix_jadwalmuat
      FROM apix_jadwalmuat a
      WHERE a.nosj = ? AND a.is_active = 1
    `, [data.nosj]);

    if (!cek_sj || cek_sj.length === 0) {
      return { success: false, message: 'No SJ tidak ditemukan!' };
    }

    const id_apix_jadwalmuat = cek_sj[0].id_apix_jadwalmuat;

    // Convert file ke Base64
    const fileBase64 = data.file.buffer.toString('base64');
    const filename = data.file.originalname || 'file.bin';
    const mimetype = data.file.mimetype || 'application/octet-stream';

    // Kirim ke Apps Script (form-urlencoded)
    const response = await axios.post(APPS_SCRIPT_URL, qs.stringify({
      filename,
      mimetype,
      data: fileBase64
    }), {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
    });

    if (!response.data || !response.data.webViewLink) {
      return { success: false, message: 'Upload ke Google Drive gagal' };
    }

    const webViewLink = response.data.webViewLink;

    // Update table apix_jadwalmuat
    await queryAsync(`
      UPDATE apix_jadwalmuat
      SET url_foto_muat = ?
      WHERE id = ?
    `, [webViewLink, id_apix_jadwalmuat]);

    // Return hasil lengkap
    return {
      success: true,
      message: 'Upload sukses dan database terupdate',
      webViewLink
    };

  } catch (err) {
    console.error('sendApi error:', err.response ? err.response.data : err.message);
    return { success: false, message: err.message };
  }
};
