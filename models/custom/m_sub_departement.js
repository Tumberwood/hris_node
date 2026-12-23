const db = require('../../utils/db');
const { getUserId } = require('../../utils/asyncContext');  // ambil id_users
const CodeGenerator = require('../../utils/generateCode');   // pastikan path benar
const moment = require('moment');

// Helper Promise wrapper
async function queryAsync(sql, params = []) {
  const pool = await db.getPool();
  const request = pool.request();

  // Bind params seperti MySQL
  params.forEach((p, i) => {
    request.input(`p${i}`, p);
  });

  let paramIndex = 0;
  let sqlFixed = sql.replace(/\?/g, () => `@p${paramIndex++}`);

  const result = await request.query(sqlFixed);

  const queryType = sql.trim().split(' ')[0].toLowerCase();

  if (queryType === 'select') {
    return result.recordset; // Array langsung
  } else if (queryType === 'insert') {
    // Assign insertId otomatis jika ada
    const insertId = result.recordset?.[0]?.insertId ?? null;
    return {
      insertId,
      affectedRows: result.rowsAffected[0] || 0
    };
  } else if (queryType === 'update' || queryType === 'delete') {
    return { affectedRows: result.rowsAffected[0] || 0 };
  } else {
    return result;
  }
}

// Ambil semua data aktif
exports.getData = async (data = {}) => {
  let where = '';
  if (data.is_active) {
    where = `WHERE a.is_active IN (${data.is_active})`;
  }

  const rows = await queryAsync(`
    SELECT 
      a.* ,
      a.id as id,
      e.nama_departement departemen,
      f.nama_divisi divisi
    FROM m_sub_departement as a
    JOIN m_departement e ON e.id = a.id_m_departement
    JOIN m_divisi f ON f.id = a.id_m_divisi
    ${where}
    ORDER BY a.id ASC
  `);
  return { m_sub_departement_table: rows };
};

// Ambil satu data untuk edit
exports.getDataById = async (id) => {
  const rows = await queryAsync('SELECT * FROM m_sub_departement WHERE id = ?', [id]);
  return rows[0];
};

// Insert data baru dan generate kode otomatis
exports.insertData = async (data, userId) => {
  
  const insert_data = {
    created_by: userId,
    start_at: data.start_at,
    nama_sub_departement: data.nama_sub_departement,
    id_m_divisi: data.id_m_divisi,
    id_m_departement: data.id_m_departement,
  };

  const columns = Object.keys(insert_data).join(', ');
  const placeholders = Object.keys(insert_data).map(() => '?').join(', ');
  const values = Object.values(insert_data);

  const sql = `INSERT INTO m_sub_departement (${columns}) VALUES (${placeholders})`;
  const result = await queryAsync(sql, values);


  return { id: result.insertId, table: 'm_sub_departement' };
};

// Update data yang sudah ada
exports.updateData = async (id, data) => {
  const update_data = {
    start_at: data.start_at,
    nama_sub_departement: data.nama_sub_departement,
    id_m_divisi: data.id_m_divisi,
    id_m_departement: data.id_m_departement,
  };

  const setClause = Object.keys(update_data).map(key => `${key} = ?`).join(', ');
  const values = [...Object.values(update_data), id];

  const sql = `UPDATE m_sub_departement SET ${setClause} WHERE id = ?`;
  await queryAsync(sql, values);
  return { id, table: 'm_sub_departement' };
};

// Hapus data permanen
exports.deleteData = async (id) => {
  await queryAsync('DELETE FROM m_sub_departement WHERE id = ?', [id]);
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.nonaktifData = async (id) => {
  await queryAsync('UPDATE m_sub_departement SET is_active = 0 WHERE id = ?', [id]);
  return { id, table: 'm_sub_departement' };
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.aktifkanData = async (id) => {
  await queryAsync('UPDATE m_sub_departement SET is_active = 1 WHERE id = ?', [id]);
};

// select2_m_sub_departement
// data-url="/api/data/m_sub_departement/select2_m_sub_departement"
exports.select2_m_sub_departement = async (data = {}) => {

  const search = (data.search || '').trim();
  const page = Number(data.page) || 1;

  const limit = 20;
  const offset = (page - 1) * limit;

  const rows = await queryAsync(`
      SELECT 
        a.id as id,
        a.nama_sub_departement as nama
      FROM m_sub_departement a
      WHERE a.is_active = 1
        AND (
              a.nama_sub_departement LIKE CONCAT('%', ?, '%')
              OR a.id = ?
            )
      ORDER BY a.nama_sub_departement ASC
      LIMIT ? OFFSET ?
  `, [search, search, limit, offset]);

  return { select2_m_sub_departement: rows };
};
