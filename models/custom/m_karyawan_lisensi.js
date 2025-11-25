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
    sqlFixed = sqlFixed.replace(/values/i, 'OUTPUT INSERTED.kd_karyawan_lisensi AS insertId VALUES');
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

exports.getData = async ({ id_header, is_active }) => {
  let rows = [];

  if (id_header > 0) {
    // Bangun kondisi WHERE
    let where = '';
    if (is_active) {
      where = `WHERE a.is_active IN (${is_active})`;
    }

    const sql = `
      SELECT 
        a.*,
        kd_karyawan_lisensi as id,
        FORMAT(tgl_lisensi, 'dd MMM yyyy') AS tanggal_lisensi
      FROM m_karyawan_lisensi as a
      ${where} ${where ? 'AND' : 'WHERE'} kd_karyawan = ? 
      ORDER BY a.kd_karyawan_lisensi ASC
    `;

    rows = await queryAsync(sql, [id_header]);
  }

  return { m_karyawan_lisensi: rows };
};

// Ambil satu data untuk edit
exports.getDataById = async (id) => {
  const rows = await queryAsync('SELECT * FROM m_karyawan_lisensi WHERE kd_karyawan_lisensi = ?', [id]);
  return rows[0];
};

// Insert data baru dan generate kode otomatis
exports.insertData = async (data, userId) => {
  
  const row = await queryAsync(`
    SELECT 
      CAST(MAX(CAST(a.kd_karyawan_lisensi AS BIGINT)) + 1 AS VARCHAR(50)) AS c_id
    FROM m_karyawan_lisensi a
    `
  );
  
  const id_increment = row[0].c_id || '1';
  console.log('id_increment: '+id_increment);
  
  
  const insert_data = {
    kd_karyawan_lisensi: id_increment,
    created_by: userId,
    start_at: data.start_at,
    kd_karyawan: data.id_m_karyawan,
    nama_lisensi: data.nama_lisensi,
    kode_lisensi: data.kode_lisensi,
    lembaga: data.lembaga,
    tgl_lisensi: moment(data.tgl_lisensi, 'DD MMM YYYY').format('YYYY-MM-DD'),
  };

  const columns = Object.keys(insert_data).join(', ');
  const placeholders = Object.keys(insert_data).map(() => '?').join(', ');
  const values = Object.values(insert_data);

  const sql = `INSERT INTO m_karyawan_lisensi (${columns}) VALUES (${placeholders})`;
  const result = await queryAsync(sql, values);


  return { id: result.insertId, table: 'm_karyawan_lisensi' };
};

// Update data yang sudah ada
exports.updateData = async (id, data) => {
  const update_data = {
    start_at: data.start_at,
    nama_lisensi: data.nama_lisensi,
    kode_lisensi: data.kode_lisensi,
    lembaga: data.lembaga,
    tgl_lisensi: moment(data.tgl_lisensi, 'DD MMM YYYY').format('YYYY-MM-DD'),
  };

  const setClause = Object.keys(update_data).map(key => `${key} = ?`).join(', ');
  const values = [...Object.values(update_data), id];

  const sql = `UPDATE m_karyawan_lisensi SET ${setClause} WHERE kd_karyawan_lisensi = ?`;
  await queryAsync(sql, values);
  return { id, table: 'm_karyawan_lisensi' };
};

// Hapus data permanen
exports.deleteData = async (id) => {
  await queryAsync('DELETE FROM m_karyawan_lisensi WHERE kd_karyawan_lisensi = ?', [id]);
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.nonaktifData = async (id) => {
  await queryAsync('UPDATE m_karyawan_lisensi SET is_active = 0 WHERE kd_karyawan_lisensi = ?', [id]);
  return { id, table: 'm_karyawan_lisensi' };
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.aktifkanData = async (id) => {
  await queryAsync('UPDATE m_karyawan_lisensi SET is_active = 1 WHERE kd_karyawan_lisensi = ?', [id]);
};

// select2_m_karyawan_lisensi
exports.select2_m_karyawan_lisensi = async () => {
  const rows = await queryAsync(`
    SELECT 
      a.kd_karyawan_lisensi as id,
      a.nama_lisensi nama_lisensi
    FROM m_karyawan_lisensi a
    WHERE a.is_active = 1
    ORDER BY a.nama_lisensi ASC
  `);
  return { select2_m_karyawan_lisensi: rows };
};