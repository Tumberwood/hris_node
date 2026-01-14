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
    sqlFixed = sqlFixed.replace(/values/i, 'OUTPUT INSERTED.kd_roster_kerja AS insertId VALUES');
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
      kd_roster_kerja as id
    FROM m_roster_kerja as a
    ${where}
    ORDER BY a.kd_roster_kerja ASC
  `);
  return { m_roster_kerja_table: rows };
};

// Ambil satu data untuk edit
exports.getDataById = async (id) => {
  const rows = await queryAsync('SELECT * FROM m_roster_kerja WHERE kd_roster_kerja = ?', [id]);
  return rows[0];
};

// Insert data baru dan generate kode otomatis
exports.insertData = async (data, userId) => {
  var { start_at, keterangan, roster_kerja, roster_cuti } = data;
  console.log('start_at: '+start_at);
  
  const row = await queryAsync(`
    SELECT 
      CAST(MAX(CAST(a.kd_roster_kerja AS BIGINT)) + 1 AS VARCHAR(50)) AS c_id
    FROM m_roster_kerja a
    `
  );
  
  const id_increment = row[0].c_id || '1';
  
  // 1. Insert data dulu
  const result = await queryAsync(
    'INSERT INTO m_roster_kerja (kd_roster_kerja, created_by, start_at, keterangan, roster_kerja, roster_cuti, nama_roster_kerja) VALUES (?,?,?,?,?,?,?)',
    [id_increment, userId, start_at, keterangan, roster_kerja, roster_cuti, roster_kerja + '-' + roster_cuti]
  );
  const insertId = result.insertId;

  return { id: result.insertId, table: 'm_roster_kerja' };
};

// Update data yang sudah ada
exports.updateData = async (id, data) => {
  var { start_at, keterangan, roster_kerja, roster_cuti, roster_kerja, roster_cuti, nama_roster_kerja } = data;
  await queryAsync(
    'UPDATE m_roster_kerja SET start_at = ?, keterangan = ?, roster_kerja, roster_cuti, roster_kerja, roster_cuti, nama_roster_kerja = ? WHERE kd_roster_kerja = ?',
    [start_at, keterangan, roster_kerja, roster_cuti, roster_kerja, roster_cuti, roster_kerja + '-' + roster_cuti, id]
  );
  return { id, table: 'm_roster_kerja' };
};

// Hapus data permanen
exports.deleteData = async (id) => {
  await queryAsync('DELETE FROM m_roster_kerja WHERE kd_roster_kerja = ?', [id]);
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.nonaktifData = async (id) => {
  await queryAsync('UPDATE m_roster_kerja SET is_active = 0 WHERE kd_roster_kerja = ?', [id]);
  return { id, table: 'm_roster_kerja' };
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.aktifkanData = async (id) => {
  await queryAsync('UPDATE m_roster_kerja SET is_active = 1 WHERE kd_roster_kerja = ?', [id]);
};

// select2_m_roster_kerja
exports.select2_m_roster_kerja = async () => {
  const rows = await queryAsync(`
    SELECT 
      a.kd_roster_kerja AS id,
      a.nama_roster_kerja AS nama
    FROM m_roster_kerja a
    WHERE a.is_active = 1
    ORDER BY
      CAST(LEFT(a.nama_roster_kerja, CHARINDEX('-', a.nama_roster_kerja) - 1) AS INT)
  `);
  return { select2_m_roster_kerja: rows };
};
