const db = require('../../utils/db');
const { getUserId } = require('../../utils/asyncContext');  // ambil id_users
const CodeGenerator = require('../../utils/generateCode');   // pastikan path benar

// Helper Promise wrapper
async function queryAsync(sql, params = []) {
  const pool = await db.getPool();
  const request = pool.request();

  // Bind params seperti MySQL
  params.forEach((p, i) => {
    request.input(`p${i}`, p);
  });

  let paramIndex = 0;
  const sqlFixed = sql.replace(/\?/g, () => `@p${paramIndex++}`);

  const result = await request.query(sqlFixed);

  // Tentukan jenis query
  const queryType = sql.trim().split(' ')[0].toLowerCase();

  if (queryType === 'select') {
    return result.recordset; // Array langsung
  } else if (queryType === 'insert') {
    // Ambil insertId
    const idResult = await pool.request().query('SELECT SCOPE_IDENTITY() AS insertId');
    return {
      insertId: idResult.recordset[0].insertId,
      affectedRows: result.rowsAffected[0] || 0
    };
  } else if (queryType === 'update' || queryType === 'delete') {
    return { affectedRows: result.rowsAffected[0] || 0 };
  } else {
    return result;
  }
}


exports.sendApi = async (data) => {
  try {
    // Validasi input minimal
    if (!data.nosj) {
      return 'No Surat Jalan wajib diisi';
    }

    // Build WHERE clause
    let where = `WHERE a.is_active IN (1)`;
    where += ` AND b.nosj = "${data.nosj}"`;

    // Query ambil semua data tracker
    const sql = `
      SELECT 
        a.*,
        FORMAT(a.tgljamtahapan, " MMM yyyy HH:mm:ss") AS tgljamtahapan
      FROM apix_jadwalmuat_tracker a
      LEFT JOIN apix_jadwalmuat b on b.id = a.id_apix_jadwalmuat
      ${where}
      ORDER BY a.id ASC
    `;

    const result = await queryAsync(sql);

    // Return hasil agar bisa dikonsumsi DataTables
    return 'Data berhasil diambil';

  } catch (err) {
    console.error('sendApi error:', err);
    return err.message;
  }
};