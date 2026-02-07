const db = require('../../utils/db');
const { getUserId } = require('../../utils/asyncContext');  // ambil id_users
const CodeGenerator = require('../../utils/generateCode');   // pastikan path benar

// Ambil semua data aktif
exports.getData = async (data = {}) => {
  let where = '';
  if (data.is_active) {
    where = `WHERE a.is_active IN (${data.is_active})`;
  }

  const rows = await db.query(`
    SELECT 
      a.* 
    FROM blank_m as a
    ${where}
    ORDER BY a.id ASC
  `);
  return { blank_m_table: rows };
};

// Ambil satu data untuk edit
exports.getDataById = async (id) => {
  const rows = await db.query('SELECT * FROM blank_m WHERE id = ?', [id]);
  return rows[0];
};

// Insert data baru dan generate kode otomatis
exports.insertData = async (data, userId) => {
  var { start_at, kode, nama, keterangan } = data;

  const row = await db.query(`
    SELECT
      COUNT(a.id) + 1 c_id
    FROM blank_m a
    WHERE a.is_active = 1`
  );
  
  console.log(row);
  console.log(row.recordset[0].c_id);
  var id_increment = row.recordset[0].c_id;
  
  // 1. Insert data dulu
  const result = await db.query(
    'INSERT INTO blank_m (id, created_by, start_at, kode, nama, keterangan) VALUES (?,?,?,?,?,?)',
    [id_increment, userId, start_at, kode || '', nama, keterangan]
  );
  const insertId = result.insertId;
  
  // 2. Generate kode otomatis setelah insert
  try {
    const generator = new CodeGenerator('blank_m'); // cukup nama tabel
    await generator.generate(insertId, { state: 1 }); // state 1 itu untuk generate kode | state 0 tidak generate kode atau bisa hapus saja coding generate codenya
  } catch (err) {
    console.error('Generate kode gagal:', err);
  }

  return { id: result.insertId, table: 'blank_m' };
};

// Update data yang sudah ada
exports.updateData = async (id, data) => {
  var { start_at, kode, nama, keterangan } = data;
  await db.query(
    'UPDATE blank_m SET start_at = ?, kode = ?, nama = ?, keterangan = ? WHERE id = ?',
    [start_at, kode, nama, keterangan, id]
  );
  return { id, table: 'blank_m' };
};

// Hapus data permanen
exports.deleteData = async (id) => {
  await db.query('DELETE FROM blank_m WHERE id = ?', [id]);
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.nonaktifData = async (id) => {
  await db.query('UPDATE blank_m SET is_active = 0 WHERE id = ?', [id]);
  return { id, table: 'blank_m' };
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.aktifkanData = async (id) => {
  await db.query('UPDATE blank_m SET is_active = 1 WHERE id = ?', [id]);
};