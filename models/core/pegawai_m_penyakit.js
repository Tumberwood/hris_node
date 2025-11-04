const db = require('../../utils/db');
const moment = require('moment');
const { getUserId } = require('../../utils/asyncContext');  // ambil id_users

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

exports.getData = async ({ id_header, is_active }) => {
  if (is_active) {
    where = `WHERE a.is_active IN (${is_active})`;
  }
  const sql = `
    SELECT 
      a.*
    FROM pegawai_m_penyakit a
    ${where} AND a.id_pegawai_m = ? 
    ORDER BY a.id ASC
  `;

  const rows = await queryAsync(sql, [id_header]);

  return { pegawai_m_penyakit: rows };
};


// Ambil satu data untuk edit
exports.getDataById = async (id) => {
  const rows = await queryAsync('SELECT * FROM pegawai_m_penyakit WHERE id = ?', [id]);
  return rows[0];
};

// Insert data baru
exports.insertData = async (data, userId) => {
   var { start_at} = data;
  
    // 1. Insert data dulu
    const insert_data = {
      created_by: userId,
      start_at: start_at,
      id_pegawai_m: data.id_pegawai_m,
      nama: data.nama,
      dirawat_di: data.dirawat_di,
      tahun: data.tahun,
      lama_sakit: data.lama_sakit,
    };
  
    const result = await queryAsync(`INSERT INTO pegawai_m_penyakit SET ?`, [insert_data]);
    const insertId = result.insertId;
  return { id: result.insertId, table: 'pegawai_m_penyakit' };
};


// Update data yang sudah ada
exports.updateData = async (id, data) => {
  var { start_at} = data;

  // 1. update data dulu
  const update_data = {
    start_at: start_at,
    id_pegawai_m: data.id_pegawai_m,
    nama: data.nama,
    dirawat_di: data.dirawat_di,
    tahun: data.tahun,
    lama_sakit: data.lama_sakit,
  };

  // Jalankan query update dengan prepared statement SET ?
  const sql = `UPDATE pegawai_m_penyakit SET ? WHERE id = ?`;
  await queryAsync(sql, [update_data, id]);
  
  return { id, table: 'pegawai_m_penyakit' };
};

// Hapus data permanen
exports.deleteData = async (id) => {
  await queryAsync('DELETE FROM pegawai_m_penyakit WHERE id = ?', [id]);
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.nonaktifData = async (id) => {
  await queryAsync('UPDATE pegawai_m_penyakit SET is_active = 0 WHERE id = ?', [id]);
  return { id, table: 'pegawai_m_penyakit' };
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.aktifkanData = async (id) => {
  await queryAsync('UPDATE pegawai_m_penyakit SET is_active = 1 WHERE id = ?', [id]);
};