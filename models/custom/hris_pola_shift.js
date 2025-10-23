const db = require('../../utils/db');
const moment = require('moment');
const PDFDocument = require('pdfkit');
const { getUserId, hakakses_user } = require('../../utils/asyncContext');  // ambil id_users
const { sendEmail } = require('../../utils/mailer');
const { sendWhatsapp } = require("../../utils/fonnte");
const QRCode = require('qrcode');

// Helper untuk query MSSQL
async function queryAsync(sql, params = []) {
  const pool = await db.getPool();
  const request = pool.request();

  params.forEach((p, i) => request.input(`p${i}`, p));

  let paramIndex = 0;
  const sqlFixed = sql.replace(/\?/g, () => `@p${paramIndex++}`);

  const result = await request.query(sqlFixed);

  // Ambil insertId kalau perlu
  if (/^\s*insert/i.test(sql)) {
    const idResult = await pool.request().query('SELECT SCOPE_IDENTITY() AS insertId');
    result.insertId = idResult.recordset[0].insertId;
  }

  return result;
}

// ================= GET DATA =================
exports.getData = async (data = {}) => {
  const hakakses = await hakakses_user() || {};
  
  let where = '';
  if (data.is_active) {
    where = ` AND is_active IN (${data.is_active})`;
  }

  const rows = await queryAsync(
    `SELECT * FROM hris_pola_shift WHERE 1=1 ${where} ORDER BY id ASC`
  );

  return { hris_pola_shift_table: rows.recordset };
};

// Ambil data by ID
exports.getDataById = async (id) => {
  const rows = await queryAsync('SELECT * FROM hris_pola_shift WHERE id = ?', [id]);
  return rows.recordset[0];
};

// ================= INSERT =================
exports.insertData = async (data, userId) => {
  const insert_data = {
    created_by: userId,
    start_at: data.start_at,
    kode: data.kode,
    nama: data.nama,
    keterangan: data.keterangan,
  };

  // Convert object ke array kolom & value untuk MSSQL
  const columns = Object.keys(insert_data).join(', ');
  const placeholders = Object.keys(insert_data).map(() => '?').join(', ');
  const values = Object.values(insert_data);

  const sql = `INSERT INTO hris_pola_shift (${columns}) VALUES (${placeholders})`;
  const result = await queryAsync(sql, values);

  return { id: result.insertId, table: 'hris_pola_shift' };
};

// ================= UPDATE =================
exports.updateData = async (id, data) => {
  const update_data = {
    start_at: data.start_at,
    kode: data.kode,
    nama: data.nama,
    keterangan: data.keterangan,
  };

  // Convert object ke "col=@pX" string
  const setClause = Object.keys(update_data).map((key, i) => `${key} = ?`).join(', ');
  const values = [...Object.values(update_data), id];

  const sql = `UPDATE hris_pola_shift SET ${setClause} WHERE id = ?`;
  await queryAsync(sql, values);

  return { id, table: 'hris_pola_shift' };
};

// ================= DELETE =================
exports.deleteData = async (id) => {
  await queryAsync('DELETE FROM hris_pola_shift WHERE id = ?', [id]);
};

// ================= NONAKTIF =================
exports.nonaktifData = async (id) => {
  await queryAsync('UPDATE hris_pola_shift SET is_active = 0 WHERE id = ?', [id]);
  return { id, table: 'hris_pola_shift' };
};

// ================= AKTIF =================
exports.aktifkanData = async (id) => {
  await queryAsync('UPDATE hris_pola_shift SET is_active = 1 WHERE id = ?', [id]);
};

// ================= SELECT2 =================
exports.select2_hris_pola_shift = async () => {
  const rows = await queryAsync(`
    SELECT a.id, a.nama
    FROM hris_pola_shift a
    WHERE a.is_active = 1
    ORDER BY a.nama ASC
  `);
  return { select2_hris_pola_shift: rows.recordset };
};
