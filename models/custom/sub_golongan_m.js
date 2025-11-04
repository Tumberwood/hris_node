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

// Ambil semua data aktif
exports.getData = async (data = {}) => {
  let where = '';
  if (data.is_active) {
    where = `WHERE a.is_active IN (${data.is_active})`;
  }

  const rows = await queryAsync(`
  SELECT 
    a.*,
    departemen.nama departemen,
    golongan.nama golongan,
    lokasi_kerja.nama lokasi_kerja
  FROM sub_golongan_m a
  LEFT JOIN departemen_m departemen on departemen.id = a.id_departemen_m
  LEFT JOIN golongan_m golongan on golongan.id = a.id_golongan_m
  LEFT JOIN lokasi_kerja_m lokasi_kerja on lokasi_kerja.id = a.id_lokasi_kerja_m
  ${where}
  ORDER BY a.id ASC
  `);
  return { sub_golongan_m_table: rows };
};

// Ambil satu data untuk edit
exports.getDataById = async (id) => {
  const rows = await queryAsync('SELECT * FROM sub_golongan_m WHERE id = ?', [id]);
  return rows[0];
};

// Insert data baru dan generate kode otomatis
exports.insertData = async (data, userId) => {
  var { start_at} = data;

  // 1. Insert data dulu
  const insert_data = {
    created_by: userId,
    start_at: start_at,
    nama: data.nama,
    keterangan: data.keterangan,
    id_departemen_m: data.id_departemen_m,
    id_golongan_m: data.id_golongan_m,
    id_lokasi_kerja_m: data.id_lokasi_kerja_m,
  };

  const result = await queryAsync(`INSERT INTO sub_golongan_m SET ?`, [insert_data]);
  const insertId = result.insertId;
  
  // 2. Generate kode otomatis setelah insert
  try {
    const generator = new CodeGenerator('sub_golongan_m'); // cukup nama tabel
    await generator.generate(insertId, { state: 1 }); // state 1 itu untuk generate kode | state 0 tidak generate kode atau bisa hapus saja coding generate codenya
  } catch (err) {
    console.error('Generate kode gagal:', err);
  }

  return { id: result.insertId, table: 'sub_golongan_m' };
};

// Update data yang sudah ada
exports.updateData = async (id, data) => {
  var { start_at} = data;

  // 1. update data dulu
  const update_data = {
    start_at: start_at,
    nama: data.nama,
    keterangan: data.keterangan,
    id_departemen_m: data.id_departemen_m,
    id_golongan_m: data.id_golongan_m,
    id_lokasi_kerja_m: data.id_lokasi_kerja_m,
  };

  // Jalankan query update dengan prepared statement SET ?
  const sql = `UPDATE sub_golongan_m SET ? WHERE id = ?`;
  await queryAsync(sql, [update_data, id]);
  return { id, table: 'sub_golongan_m' };
};

// Hapus data permanen
exports.deleteData = async (id) => {
  await queryAsync('DELETE FROM sub_golongan_m WHERE id = ?', [id]);
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.nonaktifData = async (id) => {
  await queryAsync('UPDATE sub_golongan_m SET is_active = 0 WHERE id = ?', [id]);
  return { id, table: 'sub_golongan_m' };
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.aktifkanData = async (id) => {
  await queryAsync('UPDATE sub_golongan_m SET is_active = 1 WHERE id = ?', [id]);
};

// select2_sub_golongan_m
exports.select2_sub_golongan_m = async () => {
  const rows = await queryAsync(`
    SELECT 
      a.id,
      a.nama nama
    FROM sub_golongan_m a
    WHERE a.is_active = 1
    ORDER BY a.nama ASC
  `);
  return { select2_sub_golongan_m: rows };
};