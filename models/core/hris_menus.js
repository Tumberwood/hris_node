const db = require('../../utils/db');
const { getUserId } = require('../../utils/asyncContext');  // ambil helper AsyncLocalStorage

exports.getHris_menus = (callback) => {
  const userId = getUserId() || 0;
  const query = `
    SELECT 
      a.*
    FROM hris_menus a
    WHERE a.is_active = 1  AND is_show_sidebar = 1
      AND a.id IN (
        SELECT DISTINCT
          c.id_hris_menus
        FROM users e
        LEFT JOIN users_permissions a ON a.id_users = e.id
        LEFT JOIN permissions b ON b.id = a.id_permissions
        LEFT JOIN hris_menus_permissions c ON c.id_permissions = b.id
        LEFT JOIN hris_menus d ON d.id = c.id_hris_menus
        WHERE e.id = ?
	    
        UNION all
        
        SELECT 1
      )
    ORDER BY a.urutan ASC
  `;

  db.query(query, [userId], (err, results) => {
    if (err) {
      console.error('QUERY ERROR:', err);
    }
    callback(err, results);
  });
};

// Helper Promise wrapper for SQL Server (mirip MySQL)
async function queryAsync(sql, params = []) {
  const pool = await db.getPool();
  const request = pool.request();

  // Bind params seperti MySQL
  params.forEach((p, i) => {
    request.input(`p${i}`, p);
  });

  let paramIndex = 0;
  const sqlFixed = sql.replace(/\?/g, () => `@p${paramIndex++}`);

  const result = await request.query(sqlFixed);

  // Tentukan jenis query
  const queryType = sql.trim().split(' ')[0].toLowerCase();

  if (queryType === 'select') {
    return result.recordset; // Array langsung
  } else if (queryType === 'insert') {
    // Ambil insertId
    const idResult = await pool.request().query('SELECT SCOPE_IDENTITY() AS insertId');
    return {
      insertId: idResult.recordset[0].insertId,
      affectedRows: result.rowsAffected[0] || 0
    };
  } else if (queryType === 'update' || queryType === 'delete') {
    return { affectedRows: result.rowsAffected[0] || 0 };
  } else {
    return result;
  }
}

// Contoh ambil hris_menus plus permissions yg dipilih
exports.getData = async () => {
  const hris_menus = await queryAsync(`
    SELECT 
      a.*,
      b.title parent_name,
      p.permissions_nama
    FROM hris_menus a
    LEFT JOIN hris_menus b ON b.id = a.parent
    LEFT JOIN (
      SELECT c.id_hris_menus, STRING_AGG(d.nama, ', ') AS permissions_nama
      FROM hris_menus_permissions c
      JOIN permissions d ON d.id = c.id_permissions AND d.is_active = 1
      GROUP BY c.id_hris_menus
    ) p ON p.id_hris_menus = a.id
    WHERE a.is_active = 1
    ORDER BY a.id ASC;

  `);

  // Ambil semua permissions aktif
  const allPermissions = await queryAsync('SELECT * FROM permissions WHERE is_active = 1 ORDER BY id ASC');

  // Ambil semua hris_menus_permissions sekali saja
  const hris_menusPermissions = await queryAsync('SELECT id_hris_menus, id_permissions FROM hris_menus_permissions');

  // Buat map id_hris_menus ke array permission id
  const mapMenuPermissions = {};
  hris_menusPermissions.forEach(mp => {
    if (!mapMenuPermissions[mp.id_hris_menus]) mapMenuPermissions[mp.id_hris_menus] = [];
    mapMenuPermissions[mp.id_hris_menus].push(mp.id_permissions);
  });

  // Tambahkan property selectedPermissions ke setiap menu
  hris_menus.forEach(menu => {
    menu.selectedPermissions = mapMenuPermissions[menu.id] || [];
  });

  return { hris_menus_table: hris_menus, permissions_table: allPermissions };
};

exports.menu_navbar = async ({ userId }) => {
  userId = userId || 0;

  const rows = await queryAsync(`
    SELECT 
      a.*
    FROM hris_menus a
    WHERE a.is_active = 1  AND a.link <> "#" AND is_show_sidebar = 1
    AND a.id IN 
    (
      SELECT DISTINCT
        c.id_hris_menus
      FROM users e
      LEFT JOIN users_permissions a ON a.id_users = e.id
      LEFT JOIN permissions b ON b.id = a.id_permissions
      LEFT JOIN hris_menus_permissions c ON c.id_permissions = b.id
      LEFT JOIN hris_menus d ON d.id = c.id_hris_menus
      WHERE e.id = ?

      UNION all

      SELECT 1
    )
    ORDER BY a.title ASC
  `, [userId]);

  return { menu_navbar: rows };
};

// select2MenuParent
exports.select2MenuParent = async () => {
  const rows = await queryAsync(`
    SELECT 
      a.*
    FROM hris_menus a
    WHERE a.is_active = 1  AND a.dropdown = 1
    ORDER BY a.id ASC
  `);
  return { select2MenuParent: rows };
};

// Ambil satu menu untuk edit
exports.getDataById = async (id) => {
  const rows = await queryAsync('SELECT * FROM hris_menus WHERE id = ?', [id]);
  return rows[0];
};

exports.insertData = async (data, userId) => {
  let { start_at, title, keterangan, link, icon, urutan, parent, dropdown, is_ditagihkan, rupiah, catatan , permissions = [] } = data;

  // select2
  if (parent === null || parent === '' || typeof parent === 'undefined') {
    parent = 0;
  }

  const result = await queryAsync(
    'INSERT INTO hris_menus (start_at, title, keterangan, link, icon, urutan, parent, dropdown, is_ditagihkan, rupiah, catatan ) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
    [start_at, title, keterangan, link, icon, urutan, parent, dropdown, is_ditagihkan, rupiah, catatan ]
  );

  const menuId = result.insertId;

  // Insert relasi permission
  if (permissions.length > 0) {
    const values = permissions.map(id => {
      if (parseInt(id) === 7) {
        // Semua hak = 1 untuk permission id = 7
        return [
          menuId,
          id,
          1, // hak_create
          1, // hak_update
          1, // hak_delete
          1, // hak_approve
          1, // hak_disapprove
          1, // hak_reject
          1, // hak_unreject
          1  // hak_print
        ];
      } else {
        // Default hanya hak_create, hak_update, hak_delete = 1, lainnya = 0
        return [
          menuId,
          id,
          1, // hak_create
          1, // hak_update
          1, // hak_delete
          0, // hak_approve
          0, // hak_disapprove
          0, // hak_reject
          0, // hak_unreject
          0  // hak_print
        ];
      }
    });

    // Query insert dengan kolom lengkap
    await queryAsync(
      `INSERT INTO hris_menus_permissions 
       (id_hris_menus, id_permissions, hak_create, hak_update, hak_delete, hak_approve, hak_disapprove, hak_reject, hak_unreject, hak_print) 
       VALUES ?`,
      [values]
    );
  }

  return menuId;
};

// Update menu dan permission-nya
exports.updateData = async (id, data) => {
  let { start_at, title, keterangan, link, icon, urutan, parent, dropdown, is_ditagihkan, rupiah, catatan, permissions = [] } = data;

  try {
    if (parent === null || parent === '' || typeof parent === 'undefined') {
      parent = 0;
    }
    
    // Update data menu
    await queryAsync(
      'UPDATE hris_menus SET start_at = ?, title = ?, keterangan = ?, link = ?, icon = ?, urutan = ?, parent = ?, dropdown = ?, is_ditagihkan = ?, rupiah = ?, catatan = ? WHERE id = ?',
      [start_at, title, keterangan, link, icon, urutan, parent, dropdown, is_ditagihkan, rupiah, catatan, id]
    );

    // Ambil data existing permission untuk menu ini
    const existingRows = await queryAsync(
      'SELECT id_permissions, id_hris_menus FROM hris_menus_permissions WHERE id_hris_menus = ?',
      [id]
    );

    const existingSet = new Set(existingRows.map(r => `${r.id_hris_menus}-${r.id_permissions}`));

    // Convert input baru ke array pasangan [id_hris_menus, id_permissions]
    const newPairs = (Array.isArray(permissions) ? permissions : []).map(pid => [id, pid]);
    const newSet = new Set(newPairs.map(p => `${p[0]}-${p[1]}`));

    // Cari yang harus dihapus (ada di DB tapi tidak ada di input baru)
    const toDelete = existingRows
      .filter(r => !newSet.has(`${r.id_hris_menus}-${r.id_permissions}`))
      .map(r => r.id_permissions);

    // Cari yang harus di-insert (ada di input baru tapi tidak ada di DB)
    const toInsert = newPairs.filter(p => !existingSet.has(`${p[0]}-${p[1]}`));

    // Hanya jalankan delete kalau ada
    if (toDelete.length > 0) {
      await queryAsync(
        'DELETE FROM hris_menus_permissions WHERE id_hris_menus = ? AND id_permissions IN (?)',
        [id, toDelete]
      );
    }

    // Hanya jalankan insert kalau ada
    if (toInsert.length > 0) {
      await queryAsync(
        'INSERT INTO hris_menus_permissions (id_hris_menus, id_permissions) VALUES ?',
        [toInsert]
      );
    }

  } catch (error) {
    console.error('Error updating menu & permissions:', error);
    throw error;
  }
};

//SELECT2 MULTI UNTUK YG NORMAL

// exports.updateData = async (id, data) => {
//   const { title, keterangan, link, icon, urutan, parent, dropdown, permissions = [] } = data;

//   await queryAsync(
//     'UPDATE hris_menus SET title = ?,  keterangan= ?, link = ?, icon = ?, urutan = ?, parent = ?, dropdown = ? WHERE id = ?',
//     [title, keterangan, link, icon, urutan, parent, dropdown, id]
//   );

//   await queryAsync('DELETE FROM hris_menus_permissions WHERE id_hris_menus = ?', [id]);

//   if (permissions.length > 0) {
//     const values = Array.isArray(permissions)
//       ? permissions.map(pid => [id, pid])
//       : [[id, permissions]];

//     await queryAsync('INSERT INTO hris_menus_permissions (id_hris_menus, id_permissions) VALUES ?', [values]);
//   }
// };

// Hapus menu permanen
exports.deleteData = async (id) => {
  await queryAsync('DELETE FROM hris_menus WHERE id = ?', [id]);
};

// Nonaktifkan menu (ubah is_active jadi 0)
exports.nonaktifData = async (id) => {
  await queryAsync('UPDATE hris_menus SET is_active = 0 WHERE id = ?', [id]);
};