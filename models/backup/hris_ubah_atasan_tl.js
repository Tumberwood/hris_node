const db = require('../../utils/db');
const moment = require('moment');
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

// Ambil semua data aktif
exports.getData = async (data = {}) => {
  let where = '';
  if (data.is_active) {
    where = `WHERE a.is_active IN (${data.is_active})`;
  }

  const rows = await queryAsync(`
  SELECT 
    a.*,
    FORMAT(a.tanggal, "dd MMM yyyy") tanggal,
    lama.nama atasan_lama,
    baru.nama atasan_baru
  FROM hris_ubah_atasan_tl a
  LEFT JOIN pegawai_m lama ON lama.id = a.id_pegawai_m_lama
  LEFT JOIN pegawai_m baru ON baru.id = a.id_pegawai_m_baru
  ${where}
  ORDER BY a.id ASC
  `);
  return { hris_ubah_atasan_tl_table: rows };
};

// Ambil satu data untuk edit
exports.getDataById = async (id) => {
  const rows = await queryAsync('SELECT * FROM hris_ubah_atasan_tl WHERE id = ?', [id]);
  return rows[0];
};

// Insert data baru dan generate kode otomatis
exports.insertData = async (data, userId) => {
  var { start_at} = data;

  // 1. Insert data dulu
  const insert_data = {
    created_by: userId,
    start_at: start_at,
    id_pegawai_m_lama: data.id_pegawai_m_lama,
    id_pegawai_m_baru: data.id_pegawai_m_baru,
    tanggal: moment(data.tanggal, 'DD MMM YYYY').format('YYYY-MM-DD'),
    keterangan: data.keterangan,
  };

  const result = await queryAsync(`INSERT INTO hris_ubah_atasan_tl SET ?`, [insert_data]);
  const insertId = result.insertId;
  
  return { id: result.insertId, table: 'hris_ubah_atasan_tl' };
};

// Update data yang sudah ada
exports.updateData = async (id, data) => {
  var { start_at} = data;

  // 1. update data dulu
  const update_data = {
    start_at: start_at,
    id_pegawai_m_lama: data.id_pegawai_m_lama,
    id_pegawai_m_baru: data.id_pegawai_m_baru,
    tanggal: moment(data.tanggal, 'DD MMM YYYY').format('YYYY-MM-DD'),
    keterangan: data.keterangan,
  };

  // Jalankan query update dengan prepared statement SET ?
  const sql = `UPDATE hris_ubah_atasan_tl SET ? WHERE id = ?`;
  await queryAsync(sql, [update_data, id]);
  return { id, table: 'hris_ubah_atasan_tl' };
};

// Hapus data permanen
exports.deleteData = async (id) => {
  await queryAsync('DELETE FROM hris_ubah_atasan_tl WHERE id = ?', [id]);
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.nonaktifData = async (id) => {
  await queryAsync('UPDATE hris_ubah_atasan_tl SET is_active = 0 WHERE id = ?', [id]);
  return { id, table: 'hris_ubah_atasan_tl' };
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.aktifkanData = async (id) => {
  await queryAsync('UPDATE hris_ubah_atasan_tl SET is_active = 1 WHERE id = ?', [id]);
};

//SELECT2

// select2_hris_ubah_atasan_tl
exports.select2_hris_ubah_atasan_tl = async () => {
  const rows = await queryAsync(`
    SELECT 
      a.id,
      a.nama nama
    FROM hris_ubah_atasan_tl a
    WHERE a.is_active = 1
    ORDER BY a.nama ASC
  `);
  return { select2_hris_ubah_atasan_tl: rows };
};

exports.updateAtasan = async ({ id}) => {
  var row = await queryAsync(`
    SELECT
      id_pegawai_m_lama,
      id_pegawai_m_baru
    FROM hris_ubah_atasan_tl a
    WHERE a.id = ${id} AND a.is_active = 1 
  `);

  try {
      await queryAsync(
          `UPDATE pegawai_m
          SET id_pegawai_m_atasan_tl = ${row[0].id_pegawai_m_baru}
          WHERE id_pegawai_m_atasan_tl = ${row[0].id_pegawai_m_lama}
          `
      );

      // selalu return object, mirip getData
      return { success: true };
  } catch (error) {
      console.error('Error update permission:', error);
      return { success: false, error: error.message };
  }
};