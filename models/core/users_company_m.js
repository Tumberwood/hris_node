const db = require('../../utils/db');
const { getUserId } = require('../../utils/asyncContext');  // ambil id_users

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
    sqlFixed = sqlFixed.replace(/values/i, 'OUTPUT INSERTED.id AS insertId VALUES');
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
  if (is_active) {
    where = `WHERE a.is_active IN (${is_active})`;
  }
  const sql = `
    SELECT 
      a.* ,
      b.nama company
    FROM users_company_m  a
    Left join company_m b on b.id = a.id_company_m
    ${where} AND id_users = ? 
    ORDER BY a.id ASC
  `;

  const rows = await queryAsync(sql, [id_header]);

  return { users_company_m: rows };
};


// Ambil satu data untuk edit
exports.getDataById = async (id) => {
  const rows = await queryAsync('SELECT * FROM users_company_m WHERE id = ?', [id]);
  return rows[0];
};

// Insert data baru
exports.insertData = async (data, userId) => {
  var { id_users, start_at, id_company_m, keterangan} = data;
  const result = await queryAsync(
    'INSERT INTO users_company_m (created_by, id_users, start_at, id_company_m, keterangan) VALUES (?,?,?,?,?)',
    [userId, id_users, start_at, id_company_m, keterangan]
  );
  return { id: result.insertId, table: 'users_company_m' };
};


// Update data yang sudah ada
exports.updateData = async (id, data) => {
  var { id_users, start_at, id_company_m, keterangan} = data;
  await queryAsync(
    'UPDATE users_company_m SET id_users = ?, start_at = ?, id_company_m = ?, keterangan = ? WHERE id = ?',
    [id_users, start_at, id_company_m, keterangan, id]
  );
  return { id, table: 'users_company_m' };
};

// Hapus data permanen
exports.deleteData = async (id) => {
  await queryAsync('DELETE FROM users_company_m WHERE id = ?', [id]);
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.nonaktifData = async (id) => {
  await queryAsync('UPDATE users_company_m SET is_active = 0 WHERE id = ?', [id]);
  return { id, table: 'users_company_m' };
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.aktifkanData = async (id) => {
  await queryAsync('UPDATE users_company_m SET is_active = 1 WHERE id = ?', [id]);
};
