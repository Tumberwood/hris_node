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
    b.nama company
  FROM cabang_m a
  LEFT JOIN company_m b on b.id = a.id_company_m 
  ${where}
  ORDER BY a.nama ASC
  `);
  return { cabang_m_table: rows };
};

// Ambil satu data untuk edit
exports.getDataById = async (id) => {
  const rows = await queryAsync('SELECT * FROM cabang_m WHERE id = ?', [id]);
  return rows[0];
};

// Insert data baru dan generate kode otomatis
exports.insertData = async (data, userId) => {
  var { start_at, kode, nama, keterangan, id_company_m } = data;
  id_company_m = id_company_m ?? 0;

  // 1. Insert data dulu
  const result = await queryAsync(
    'INSERT INTO cabang_m (created_by, start_at, kode, nama, keterangan, id_company_m) VALUES (?,?,?,?,?,?)',
    [userId, start_at, kode || '', nama, keterangan, id_company_m]
  );
  const insertId = result.insertId;
  
  // 2. Generate kode otomatis setelah insert
  try {
    const generator = new CodeGenerator('cabang_m'); // cukup nama tabel
    await generator.generate(insertId, { state: 1 }); // state 1 itu untuk generate kode | state 0 tidak generate kode atau bisa hapus saja coding generate codenya
  } catch (err) {
    console.error('Generate kode gagal:', err);
  }

  return { id: result.insertId, table: 'cabang_m' };
};

// Update data yang sudah ada
exports.updateData = async (id, data) => {
  var { start_at, kode, nama, keterangan, id_company_m } = data;
  id_company_m = id_company_m ?? 0;
  await queryAsync(
    'UPDATE cabang_m SET start_at = ?, kode = ?, nama = ?, keterangan = ?, id_company_m = ? WHERE id = ?',
    [start_at, kode, nama, keterangan,id_company_m, id]
  );
  return { id, table: 'cabang_m' };
};

// Hapus data permanen
exports.deleteData = async (id) => {
  await queryAsync('DELETE FROM cabang_m WHERE id = ?', [id]);
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.nonaktifData = async (id) => {
  await queryAsync('UPDATE cabang_m SET is_active = 0 WHERE id = ?', [id]);
  return { id, table: 'cabang_m' };
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.aktifkanData = async (id) => {
  await queryAsync('UPDATE cabang_m SET is_active = 1 WHERE id = ?', [id]);
};

//SELECT2

// select2_company_m
exports.select2_company_m = async () => {
  const rows = await queryAsync(`
    SELECT 
      a.id,
      a.nama
    FROM company_m a
    WHERE a.is_active = 1
    ORDER BY a.nama ASC
  `);
  return { select2_company_m: rows };
};

// select2_cabang_m
exports.select2_cabang_m = async () => {
  const rows = await queryAsync(`
    SELECT 
      a.id,
      CONCAT(a.kode, ' - ', a.nama) nama
    FROM cabang_m a
    WHERE a.is_active = 1
    ORDER BY a.nama ASC
  `);
  return { select2_cabang_m: rows };
};

// select2_divisi_m
exports.select2_divisi_m = async () => {
  const rows = await queryAsync(`
    SELECT 
      a.id,
      CONCAT(a.kode, ' - ', a.nama) nama
    FROM divisi_m a
    WHERE a.is_active = 1
    ORDER BY a.nama ASC
  `);
  return { select2_divisi_m: rows };
};

// select2_departemen_m
exports.select2_departemen_m = async () => {
  const rows = await queryAsync(`
    SELECT 
      a.id,
      CONCAT(a.kode, ' - ', a.nama) nama
    FROM departemen_m a
    WHERE a.is_active = 1
    ORDER BY a.nama ASC
  `);
  return { select2_departemen_m: rows };
};

// select2_jabatan_m
exports.select2_jabatan_m = async () => {
  const rows = await queryAsync(`
    SELECT 
      a.id,
      CONCAT(a.kode, ' - ', a.nama) nama
    FROM jabatan_m a
    WHERE a.is_active = 1
    ORDER BY a.nama ASC
  `);
  return { select2_jabatan_m: rows };
};

// select2_level_m
exports.select2_level_m = async () => {
  const rows = await queryAsync(`
    SELECT 
      a.id,
      CONCAT(a.kode, ' - ', a.nama) nama
    FROM level_m a
    WHERE a.is_active = 1
    ORDER BY a.nama ASC
  `);
  return { select2_level_m: rows };
};

// select2_bank_m
exports.select2_bank_m = async () => {
  const rows = await queryAsync(`
    SELECT 
      a.id,
      CONCAT(a.kode, ' - ', a.nama) nama
    FROM bank_m a
    WHERE a.is_active = 1
    ORDER BY a.nama ASC
  `);
  return { select2_bank_m: rows };
};

// select2_ptkp_m
exports.select2_ptkp_m = async () => {
  const rows = await queryAsync(`
    SELECT 
      a.id,
      a.kode nama
    FROM ptkp_m a
    WHERE a.is_active = 1
    ORDER BY a.nama ASC
  `);
  return { select2_ptkp_m: rows };
};
