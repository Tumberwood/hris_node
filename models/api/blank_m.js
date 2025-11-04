const db = require('../../utils/db');
const { getUserId } = require('../../utils/asyncContext');  // ambil id_users
const CodeGenerator = require('../../utils/generateCode');   // pastikan path benar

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