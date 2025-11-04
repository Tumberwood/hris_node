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
    a.*
  FROM lokasi_kerja_m a
  ${where}
  ORDER BY a.id ASC
  `);
  return { lokasi_kerja_m_table: rows };
};

// Ambil satu data untuk edit
exports.getDataById = async (id) => {
  const rows = await queryAsync('SELECT * FROM lokasi_kerja_m WHERE id = ?', [id]);
  return rows[0];
};

// Insert data baru dan generate kode otomatis
exports.insertData = async (data, userId) => {
  var { start_at, kode, nama, keterangan } = data;

  // 1. Insert data dulu
  const result = await queryAsync(
    'INSERT INTO lokasi_kerja_m (created_by, start_at, kode, nama, keterangan) VALUES (?,?,?,?,?)',
    [userId, start_at, kode || '', nama, keterangan]
  );
  const insertId = result.insertId;
  
  // 2. Generate kode otomatis setelah insert
  try {
    const generator = new CodeGenerator('lokasi_kerja_m'); // cukup nama tabel
    await generator.generate(insertId, { state: 1 }); // state 1 itu untuk generate kode | state 0 tidak generate kode atau bisa hapus saja coding generate codenya
  } catch (err) {
    console.error('Generate kode gagal:', err);
  }

  return { id: result.insertId, table: 'lokasi_kerja_m' };
};

// Update data yang sudah ada
exports.updateData = async (id, data) => {
  var { start_at, kode, nama, keterangan } = data;
  
  await queryAsync(
    'UPDATE lokasi_kerja_m SET start_at = ?, kode = ?, nama = ?, keterangan = ? WHERE id = ?',
    [start_at, kode, nama, keterangan, id]
  );
  return { id, table: 'lokasi_kerja_m' };
};

// Hapus data permanen
exports.deleteData = async (id) => {
  await queryAsync('DELETE FROM lokasi_kerja_m WHERE id = ?', [id]);
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.nonaktifData = async (id) => {
  await queryAsync('UPDATE lokasi_kerja_m SET is_active = 0 WHERE id = ?', [id]);
  return { id, table: 'lokasi_kerja_m' };
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.aktifkanData = async (id) => {
  await queryAsync('UPDATE lokasi_kerja_m SET is_active = 1 WHERE id = ?', [id]);
};

// select2_lokasi_kerja_m
exports.select2_lokasi_kerja_m = async () => {
  const rows = await queryAsync(`
    SELECT 
      a.id,
      a.nama nama
    FROM lokasi_kerja_m a
    WHERE a.is_active = 1
    ORDER BY a.nama ASC
  `);
  return { select2_lokasi_kerja_m: rows };
};
