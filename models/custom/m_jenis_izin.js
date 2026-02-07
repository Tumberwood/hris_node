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
    sqlFixed = sqlFixed.replace(/values/i, 'OUTPUT INSERTED.kd_jenis_izin AS insertId VALUES');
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
      a.kd_jenis_izin as id
    FROM m_jenis_izin as a
    ${where}
    ORDER BY a.kd_jenis_izin ASC
  `);
  return { m_jenis_izin_table: rows };
};

// Ambil satu data untuk edit
exports.getDataById = async (id) => {
  const rows = await queryAsync('SELECT * FROM m_jenis_izin WHERE kd_jenis_izin = ?', [id]);
  return rows[0];
};

// Insert data baru dan generate kode otomatis
exports.insertData = async (data, userId) => {
  
  const row = await queryAsync(`
    SELECT 
      CAST(MAX(CAST(a.kd_jenis_izin AS BIGINT)) + 1 AS VARCHAR(50)) AS c_id
    FROM m_jenis_izin a
    `
  );
  
  const id_increment = row[0].c_id || '1';  

  const m_simbol_presensi = await queryAsync(`
    SELECT 
      kode
    FROM m_simbol_presensi a
    WHERE kd_simbol_presensi = ${data.kd_simbol_presensi}
    `
  );
  
  const kode = m_simbol_presensi[0].kode || ''; 

  const insert_data = {
    kd_jenis_izin: id_increment,
    created_by: userId,
    start_at: data.start_at,

    nama_jenis_izin: data.nama_jenis_izin,
    kd_simbol_presensi: data.kd_simbol_presensi,
    keterangan: data.keterangan,
    kode: kode,
  };

  const columns = Object.keys(insert_data).join(', ');
  const placeholders = Object.keys(insert_data).map(() => '?').join(', ');
  const values = Object.values(insert_data);

  const sql = `INSERT INTO m_jenis_izin (${columns}) VALUES (${placeholders})`;
  const result = await queryAsync(sql, values);


  return { id: result.insertId, table: 'm_jenis_izin' };
};

// Update data yang sudah ada
exports.updateData = async (id, data) => {
  
  const m_simbol_presensi = await queryAsync(`
    SELECT 
      kode
    FROM m_simbol_presensi a
    WHERE kd_simbol_presensi = ${data.kd_simbol_presensi}
    `
  );
  
  const kode = m_simbol_presensi[0].kode || ''; 

  const update_data = {
    start_at: data.start_at,
    nama_jenis_izin: data.nama_jenis_izin,
    kd_simbol_presensi: data.kd_simbol_presensi,
    keterangan: data.keterangan,
    kode: kode,
  };

  const setClause = Object.keys(update_data).map(key => `${key} = ?`).join(', ');
  const values = [...Object.values(update_data), id];

  const sql = `UPDATE m_jenis_izin SET ${setClause} WHERE kd_jenis_izin = ?`;
  await queryAsync(sql, values);
  return { id, table: 'm_jenis_izin' };
};

// Hapus data permanen
exports.deleteData = async (id) => {
  await queryAsync('DELETE FROM m_jenis_izin WHERE kd_jenis_izin = ?', [id]);
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.nonaktifData = async (id) => {
  await queryAsync('UPDATE m_jenis_izin SET is_active = 0 WHERE kd_jenis_izin = ?', [id]);
  return { id, table: 'm_jenis_izin' };
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.aktifkanData = async (id) => {
  await queryAsync('UPDATE m_jenis_izin SET is_active = 1 WHERE kd_jenis_izin = ?', [id]);
};

// select2_m_jenis_izin
// data-url="/api/data/m_jenis_izin/select2_m_jenis_izin"
exports.select2_m_jenis_izin = async (data = {}) => {

  const search = (data.search || '').trim();
  const selectedId = data.id || null;

  const page   = Number(data.page) || 1;
  const limit  = 20;
  const offset = (page - 1) * limit;

  const rows = await queryAsync(`
      SELECT 
        a.kd_jenis_izin AS id,
        a.nama_jenis_izin AS nama
      FROM m_jenis_izin a
      WHERE
            (
              a.is_active = 1
              OR a.kd_jenis_izin = ?
            )

        AND (
              a.nama_jenis_izin LIKE '%' + ? + '%'
              OR a.kd_jenis_izin = ?
            )

      ORDER BY a.nama_jenis_izin ASC
      OFFSET ? ROWS
      FETCH NEXT ? ROWS ONLY
  `, [
      selectedId,
      search,
      search,
      offset,
      limit
  ]);

  return { select2_m_jenis_izin: rows };
};