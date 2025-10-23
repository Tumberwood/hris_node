const { AsyncLocalStorage } = require('async_hooks');
const db = require('../utils/db');

const asyncLocalStorage = new AsyncLocalStorage();

// Ambil userId dari context
function getUserId() {
  const store = asyncLocalStorage.getStore();
  return store ? store.get('userId') : null;
}

// Wrapper query async untuk MSSQL
async function queryAsync(sql, params = []) {
  const pool = await db.getPool();
  const request = pool.request();

  params.forEach((p, i) => request.input(`p${i}`, p));

  let paramIndex = 0;
  const sqlFixed = sql.replace(/\?/g, () => `@p${paramIndex++}`);

  const result = await request.query(sqlFixed);

  // Ambil insertId kalau query INSERT
  if (/^\s*insert/i.test(sql)) {
    const idResult = await pool.request().query('SELECT SCOPE_IDENTITY() AS insertId');
    result.insertId = idResult.recordset[0].insertId;
  }

  return result.recordset; // MSSQL pakai recordset
}

// Ambil hak akses user
async function hakakses_user() {
  const id_users = getUserId() || 0;

  const rows = await queryAsync(`
    WITH hak_akses AS (
      SELECT
          a.id AS id_users,
          STRING_AGG(DISTINCT CAST(h.id_permissions AS VARCHAR), ',') AS arr_permissions,
          STRING_AGG(DISTINCT CAST(ISNULL(b.id_company_m, 0) AS VARCHAR), ',') AS hak_company_m,
          STRING_AGG(DISTINCT CAST(ISNULL(c.id_cabang_m, 0) AS VARCHAR), ',') AS hak_cabang_m,
          STRING_AGG(DISTINCT CAST(ISNULL(d.id_divisi_m, 0) AS VARCHAR), ',') AS hak_divisi_m,
          STRING_AGG(DISTINCT CAST(ISNULL(e.id_departemen_m, 0) AS VARCHAR), ',') AS hak_departemen_m,
          STRING_AGG(DISTINCT CAST(ISNULL(f.id_jabatan_m, 0) AS VARCHAR), ',') AS hak_jabatan_m,
          STRING_AGG(DISTINCT CAST(ISNULL(g.id_level_m, 0) AS VARCHAR), ',') AS hak_level_m
      FROM users a
      LEFT JOIN users_permissions h ON h.id_users = a.id
      LEFT JOIN users_company_m b ON b.id_users = a.id AND b.is_active = 1
      LEFT JOIN users_cabang_m c ON c.id_users = a.id AND c.is_active = 1
      LEFT JOIN users_divisi_m d ON d.id_users = a.id AND d.is_active = 1
      LEFT JOIN users_departemen_m e ON e.id_users = a.id AND e.is_active = 1
      LEFT JOIN users_jabatan_m f ON f.id_users = a.id AND f.is_active = 1
      LEFT JOIN users_level_m g ON g.id_users = a.id AND g.is_active = 1
      GROUP BY a.id
    )
    SELECT *,
      CASE
        WHEN CHARINDEX('7', arr_permissions) > 0 THEN 'all'
        ELSE 'self'
      END AS hak_akses
    FROM hak_akses
    WHERE id_users = ?
  `, [id_users]);

  return rows[0] || {};
}

module.exports = {
  asyncLocalStorage,
  getUserId,
  hakakses_user,
  queryAsync, // Bisa diimpor juga di file lain
};
