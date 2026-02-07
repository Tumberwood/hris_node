const db = require('../../utils/db');
const { getUserId } = require('../../utils/asyncContext');  // ambil id_users

exports.getData = async ({ id_header, is_active }) => {
  if (is_active) {
    where = `WHERE is_active IN (${is_active})`;
  }
  const sql = `
    SELECT * 
    FROM blank_d 
    ${where} AND id_blank_h = ? 
    ORDER BY id ASC
  `;

  const rows = await db.query(sql, [id_header]);

  return { blank_d: rows };
};


// Ambil satu data untuk edit
exports.getDataById = async (id) => {
  const rows = await db.query('SELECT * FROM blank_d WHERE id = ?', [id]);
  return rows[0];
};

// Insert data baru
exports.insertData = async (data, userId) => {
  var { id_blank_h, start_at, kode, keterangan, nama } = data;
  const result = await db.query(
    'INSERT INTO blank_d (created_by, id_blank_h, start_at, kode, keterangan, nama) VALUES (?,?,?,?,?,?)',
    [userId, id_blank_h, start_at, kode, keterangan, nama]
  );
  return { id: result.insertId, table: 'blank_d' };
};


// Update data yang sudah ada
exports.updateData = async (id, data) => {
  var { id_blank_h, start_at, kode, keterangan, nama } = data;
  await db.query(
    'UPDATE blank_d SET id_blank_h = ?, start_at = ?, kode = ?, keterangan = ?, nama = ? WHERE id = ?',
    [id_blank_h, start_at, kode, keterangan, nama, id]
  );
  return { id, table: 'blank_d' };
};

// Hapus data permanen
exports.deleteData = async (id) => {
  await db.query('DELETE FROM blank_d WHERE id = ?', [id]);
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.nonaktifData = async (id) => {
  await db.query('UPDATE blank_d SET is_active = 0 WHERE id = ?', [id]);
  return { id, table: 'blank_d' };
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.aktifkanData = async (id) => {
  await db.query('UPDATE blank_d SET is_active = 1 WHERE id = ?', [id]);
};