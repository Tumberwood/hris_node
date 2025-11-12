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

  // Jika query INSERT dan belum ada OUTPUT INSERTED, tambahkan otomatis
  if (/^\s*insert/i.test(sql) && !/OUTPUT\s+INSERTED/i.test(sql)) {
    // Sisipkan OUTPUT INSERTED.id AS insertId sebelum VALUES
    sqlFixed = sqlFixed.replace(/values/i, 'OUTPUT INSERTED.kd_sub_departement AS insertId VALUES');
  }

  const result = await request.query(sqlFixed);

  const queryType = sql.trim().split(' ')[0].toLowerCase();

  if (queryType === 'select') {
    return result.recordset; // Array langsung
  } else if (queryType === 'insert') {
    // Assign insertId otomatis jika ada OUTPUT INSERTED.id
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
      a.kd_sub_departement as id,
      e.nama_departement departemen,
      f.nama_divisi divisi
    FROM m_sub_departement as a
    LEFT JOIN m_departement e ON e.kd_departement = a.kd_departement
    LEFT JOIN m_divisi f ON f.kd_divisi = a.kd_divisi
    ${where}
    ORDER BY a.kd_sub_departement ASC
  `);
  return { m_sub_departement_table: rows };
};

// Ambil satu data untuk edit
exports.getDataById = async (id) => {
  const rows = await queryAsync('SELECT * FROM m_sub_departement WHERE kd_sub_departement = ?', [id]);
  return rows[0];
};

// Insert data baru dan generate kode otomatis
exports.insertData = async (data, userId) => {
  
  const row = await queryAsync(`
    SELECT 
      CAST(MAX(CAST(a.kd_sub_departement AS BIGINT)) + 1 AS VARCHAR(50)) AS c_id
    FROM m_sub_departement a
    `
  );
  
  const id_increment = row[0].c_id || '1';
  
  const insert_data = {
    kd_sub_departement: id_increment,
    created_by: userId,
    start_at: data.start_at,
    nama_sub_departement: data.nama_sub_departement,
    kd_divisi: data.kd_divisi,
    kd_departement: data.kd_departement,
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
    kd_divisi: data.kd_divisi,
    kd_departement: data.kd_departement,
  };

  const setClause = Object.keys(update_data).map(key => `${key} = ?`).join(', ');
  const values = [...Object.values(update_data), id];

  const sql = `UPDATE m_sub_departement SET ${setClause} WHERE kd_sub_departement = ?`;
  await queryAsync(sql, values);
  return { id, table: 'm_sub_departement' };
};

// Hapus data permanen
exports.deleteData = async (id) => {
  await queryAsync('DELETE FROM m_sub_departement WHERE kd_sub_departement = ?', [id]);
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.nonaktifData = async (id) => {
  await queryAsync('UPDATE m_sub_departement SET is_active = 0 WHERE kd_sub_departement = ?', [id]);
  return { id, table: 'm_sub_departement' };
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.aktifkanData = async (id) => {
  await queryAsync('UPDATE m_sub_departement SET is_active = 1 WHERE kd_sub_departement = ?', [id]);
};

// select2_m_kota
exports.select2_m_kota = async () => {
  const rows = await queryAsync(`
    SELECT 
      a.kd_kota as id,
      a.nama_kota nama
    FROM m_kota a
    ORDER BY a.nama_kota ASC
  `);
  return { select2_m_kota: rows };
};

// select2_m_sub_departement
exports.select2_m_sub_departement = async () => {
  const rows = await queryAsync(`
    SELECT 
      a.kd_sub_departement as id,
      a.nama_sub_departement nama
    FROM m_sub_departement a
    WHERE a.is_active = 1
    ORDER BY a.nama_sub_departement ASC
  `);
  return { select2_m_sub_departement: rows };
};

// select2_m_agama
exports.select2_m_agama = async () => {
  const rows = await queryAsync(`
    SELECT 
      a.kd_agama as id,
      a.nama_agama nama
    FROM m_agama a
    ORDER BY a.nama_agama ASC
  `);
  return { select2_m_agama: rows };
};