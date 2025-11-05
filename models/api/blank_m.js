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

exports.sendApi = async ({ kode, nama, keterangan }) => {
  try {
    // Validasi minimal
    if (!kode || !nama) {
      return { success: false, message: 'Kode dan Nama wajib diisi' };
    }

    await queryAsync(
      `INSERT INTO blank_m (kode, nama, keterangan)
       VALUES (?, ?, ?)`,
      [kode, nama, keterangan || null]
    );

    return { success: true, message: 'Data berhasil disimpan' };
  } catch (err) {
    console.error('sendApi error:', err);
    return { success: false, error: err.message };
  }
};