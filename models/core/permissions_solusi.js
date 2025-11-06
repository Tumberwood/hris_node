const db = require('../../utils/db');
const { getUserId } = require('../../utils/asyncContext');  // ambil id_users

// Helper Promise wrapper for SQL Server (mirip MySQL)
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

exports.getData = async () => {
  // Ambil semua permissions aktif
  const permissions = await queryAsync(`
    SELECT 
        a.*,
        m.hris_menus_nama
    FROM permissions a
    LEFT JOIN (
        SELECT c.id_permissions, STRING_AGG(d.title, ', ') AS hris_menus_nama
        FROM hris_menus_permissions c
        JOIN hris_menus d ON d.id = c.id_hris_menus AND d.is_active = 1
        GROUP BY c.id_permissions
    ) m ON m.id_permissions = a.id
    WHERE a.is_active = 1
    ORDER BY a.id ASC;
  `);

  // Ambil semua hris_menus aktif
  const hris_menus = await queryAsync(`SELECT * FROM hris_menus WHERE is_active = 1 ORDER BY title ASC
  `);

  // Ambil relasi hris_menus_permissions
  const hris_menusPermissions = await queryAsync('SELECT id_hris_menus, id_permissions FROM hris_menus_permissions');

  // Buat map id_permissions ke array id_hris_menus
  const mapPermissionHris_menus = {};
  hris_menusPermissions.forEach(mp => {
    if (!mapPermissionHris_menus[mp.id_permissions]) mapPermissionHris_menus[mp.id_permissions] = [];
    mapPermissionHris_menus[mp.id_permissions].push(mp.id_hris_menus);
  });

  // Tambahkan property selectedHris_menus ke tiap permission
  permissions.forEach(permission => {
    permission.selectedHris_menus = mapPermissionHris_menus[permission.id] || [];
  });

  return {
    permissions_solusi_table: permissions,
    hris_menus_table: hris_menus,
  };
};

// Ambil satu data untuk edit
exports.getDataById = async (id) => {
  const rows = await queryAsync('SELECT * FROM permissions WHERE id = ?', [id]);
  return rows[0];
};

// Insert new data
exports.insertData = async (data, userId) => {
  const { is_solusi, start_at,nama, hris_menus = [] } = data;

  try {
    const row = await queryAsync(`
      SELECT
        COUNT(a.id) + 1 c_id
      FROM permissions a
      WHERE a.is_active = 1`
    );
    
    console.log(hris_menus);
    console.log(row.recordset[0].c_id);
    var id_increment = row.recordset[0].c_id;

    const result = await queryAsync(
      'INSERT INTO permissions (id, is_solusi, start_at,nama) VALUES (?,?,?,?)',
      [id_increment, is_solusi, start_at,nama]
    );

    const permissionsId = id_increment;

    // Insert permission relationships
    if (hris_menus.length > 0) {
      const values = Array.isArray(hris_menus)
        ? hris_menus.map(id => [id, permissionsId])
        : [[hris_menus, permissionsId]];

      // Susun query batch multi-value untuk MSSQL
      const insertValues = values
        .map(([menuId, permId]) => `(${menuId}, ${permId})`)
        .join(', ');

      const sql = `
        INSERT INTO hris_menus_permissions (id_hris_menus, id_permissions)
        VALUES ${insertValues};
      `;

      await queryAsync(sql);
    }

    return { id: result.insertId, table: 'permissions' };
  } catch (error) {
    // Handle or rethrow the error
    console.error('Error inserting data:', error);
    throw error;
  }
};

// Update existing data
exports.updateData = async (id, data) => {
  const { is_solusi, start_at, nama, hris_menus = [] } = data;

  try {
    await queryAsync(
      'UPDATE permissions SET is_solusi = ?, start_at = ?, nama = ? WHERE id = ?',
      [is_solusi, start_at, nama, id]
    );
    
    // Ambil data existing dari DB (pair id_hris_menus + id_permissions)
    const existingRows = await queryAsync(
      'SELECT id_hris_menus, id_permissions FROM hris_menus_permissions WHERE id_permissions = ?',
      [id]
    );

    // Buat Set string "id_hris_menus-id_permissions" untuk perbandingan
    const existingSet = new Set(existingRows.map(r => `${r.id_hris_menus}-${r.id_permissions}`));

    // Konversi input baru ke array pasangan [id_hris_menus, id_permissions]
    const newPairs = Array.isArray(hris_menus)
      ? hris_menus.map(menuId => [menuId, id])
      : [[hris_menus, id]];

    // Buat Set string baru untuk perbandingan
    const newSet = new Set(newPairs.map(p => `${p[0]}-${p[1]}`));

    // Cari yang harus dihapus (ada di DB tapi tidak ada di input baru)
    const toDelete = existingRows
      .filter(r => !newSet.has(`${r.id_hris_menus}-${r.id_permissions}`))
      .map(r => r.id_hris_menus);

    // Cari yang harus di-insert (ada di input baru tapi tidak ada di DB)
    const toInsert = newPairs.filter(p => !existingSet.has(`${p[0]}-${p[1]}`));

    // Hanya jalankan delete kalau ada
    if (toDelete.length > 0) {
      await queryAsync(
        'DELETE FROM hris_menus_permissions WHERE id_permissions = ? AND id_hris_menus IN (?)',
        [id, toDelete]
      );
    }

    // Hanya jalankan insert kalau ada
    if (toInsert.length > 0) {
      const insertValues = toInsert
        .map(([menuId, permId]) => `(${menuId}, ${permId})`)
        .join(', ');

      await queryAsync(`
        INSERT INTO hris_menus_permissions (id_hris_menus, id_permissions)
        VALUES ${insertValues};
      `);
    }
    
    return { id, table: 'permissions' };

  } catch (error) {
    // Handle or rethrow the error
    console.error('Error updating data:', error);
    throw error;
  }
};

// Hapus data permanen
exports.deleteData = async (id) => {
  await queryAsync('DELETE FROM permissions WHERE id = ?', [id]);
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.nonaktifData = async (id) => {
  await queryAsync('UPDATE permissions SET is_active = 0 WHERE id = ?', [id]);
  return { id, table: 'permissions' };
};
