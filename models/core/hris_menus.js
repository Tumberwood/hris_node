const db = require('../../utils/db');
const { getUserId } = require('../../utils/asyncContext');  // ambil helper AsyncLocalStorage

// Ambil menu untuk sidebar
exports.getHris_menus = (callback) => {
  const userId = getUserId() || 0;
  const query = `
    SELECT a.*
    FROM hris_menus a
    WHERE a.is_active = 1 AND is_show_sidebar = 1
      AND a.id IN (
        SELECT DISTINCT c.id_hris_menus
        FROM users e
        LEFT JOIN users_permissions a ON a.id_users = e.id
        LEFT JOIN permissions b ON b.id = a.id_permissions
        LEFT JOIN hris_menus_permissions c ON c.id_permissions = b.id
        LEFT JOIN hris_menus d ON d.id = c.id_hris_menus
        WHERE e.id = ?

        UNION ALL

        SELECT 1
      )
    ORDER BY a.urutan ASC
  `;

  db.query(query, [userId], (err, results) => {
    if (err) console.error('QUERY ERROR:', err);
    callback(err, results);
  });
};

async function queryAsync(sql, params = []) {
  const pool = await db.getPool();
  const request = pool.request();

  if (Array.isArray(params)) {
    params.forEach((p, i) => request.input(`p${i}`, p));
    let paramIndex = 0;
    sql = sql.replace(/\?/g, () => `@p${paramIndex++}`);
  } else if (typeof params === 'object' && params !== null) {
    for (const key in params) {
      request.input(key, params[key]);
    }
  }

  const queryType = sql.trim().split(' ')[0].toLowerCase();

  if (queryType === 'insert') {
    // Tambahkan OUTPUT INSERTED.id secara otomatis kalau belum ada
    if (!/output\s+inserted\.id/i.test(sql)) {
      sql = sql.replace(/values/i, 'OUTPUT INSERTED.id VALUES');
    }
    const result = await request.query(sql);
    return {
      insertId: result.recordset[0].id,
      affectedRows: result.rowsAffected[0] || 0
    };
  } else {
    const result = await request.query(sql);
    if (queryType === 'select') return result.recordset;
    return { affectedRows: result.rowsAffected[0] || 0 };
  }
}

// ===== Ambil semua menu + permissions =====
exports.getData = async () => {
  const hris_menus = await queryAsync(`
    SELECT a.*, b.title parent_name, p.permissions_nama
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

  const allPermissions = await queryAsync('SELECT * FROM permissions WHERE is_active = 1 ORDER BY id ASC');
  const hris_menusPermissions = await queryAsync('SELECT id_hris_menus, id_permissions FROM hris_menus_permissions');

  const mapMenuPermissions = {};
  hris_menusPermissions.forEach(mp => {
    if (!mapMenuPermissions[mp.id_hris_menus]) mapMenuPermissions[mp.id_hris_menus] = [];
    mapMenuPermissions[mp.id_hris_menus].push(mp.id_permissions);
  });

  hris_menus.forEach(menu => {
    menu.selectedPermissions = mapMenuPermissions[menu.id] || [];
  });

  return { hris_menus_table: hris_menus, permissions_table: allPermissions };
};

// ===== Menu navbar =====
exports.menu_navbar = async ({ userId }) => {
  userId = userId || 0;
  const rows = await queryAsync(`
    SELECT a.*
    FROM hris_menus a
    WHERE a.is_active = 1 AND a.link <> '#' AND is_show_sidebar = 1
      AND a.id IN (
        SELECT DISTINCT c.id_hris_menus
        FROM users e
        LEFT JOIN users_permissions a ON a.id_users = e.id
        LEFT JOIN permissions b ON b.id = a.id_permissions
        LEFT JOIN hris_menus_permissions c ON c.id_permissions = b.id
        LEFT JOIN hris_menus d ON d.id = c.id_hris_menus
        WHERE e.id = ?

        UNION ALL
        SELECT 1
      )
    ORDER BY a.title ASC
  `, [userId]);

  return { menu_navbar: rows };
};

// ===== Select2 menu parent =====
exports.select2MenuParent = async () => {
  const rows = await queryAsync(`
    SELECT a.*
    FROM hris_menus a
    WHERE a.is_active = 1 AND a.dropdown = 1
    ORDER BY a.id ASC
  `);
  return { select2MenuParent: rows };
};

// ===== Ambil satu menu =====
exports.getDataById = async (id) => {
  const rows = await queryAsync('SELECT * FROM hris_menus WHERE id = ?', [id]);
  return rows[0];
};

// ===== Insert menu =====
exports.insertData = async (data, userId) => {
  let { start_at, title, keterangan, link, icon, urutan, parent, dropdown, is_ditagihkan, rupiah, catatan, permissions = [] } = data;
  start_at = start_at || null;
  title = title || '';
  keterangan = keterangan || '';
  link = link || '';
  icon = icon || '';
  urutan = urutan || 0;
  parent = parent || 0;
  dropdown = dropdown || 0;
  is_ditagihkan = is_ditagihkan || 0;
  rupiah = typeof rupiah === 'number' ? rupiah : 0;
  catatan = catatan || '';

  const result = await queryAsync(`
    INSERT INTO hris_menus 
    (start_at, title, keterangan, link, icon, urutan, parent, dropdown, is_ditagihkan, rupiah, catatan)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)
  `, [start_at, title, keterangan, link, icon, urutan, parent, dropdown, is_ditagihkan, rupiah, catatan]);

  const menuId = result.insertId;
  console.log(menuId);
  
  if (permissions.length > 0) {
    // Bentuk array data untuk setiap permission
    const values = permissions.map(id => {
      if (parseInt(id) === 1) {
        // Full akses
        return [menuId, id, 1, 1, 1, 1, 1, 1, 1, 1];
      }
      // Default: hanya create/update/delete
      return [menuId, id, 1, 1, 1, 0, 0, 0, 0, 0];
    });

    // Batch insert ke tabel hris_menus_permissions
    for (const v of values) {
      await queryAsync(`
        INSERT INTO hris_menus_permissions
        (id_hris_menus, id_permissions, hak_create, hak_update, hak_delete, hak_approve, hak_disapprove, hak_reject, hak_unreject, hak_print)
        VALUES (?,?,?,?,?,?,?,?,?,?)
      `, v);
    }
  }
  
  return menuId;
};

// ===== Update menu =====
exports.updateData = async (id, data) => {
  let { start_at, title, keterangan, link, icon, urutan, parent, dropdown, is_ditagihkan, rupiah, catatan, permissions = [] } = data;
  start_at = start_at || null;
  title = title || '';
  keterangan = keterangan || '';
  link = link || '';
  icon = icon || '';
  urutan = urutan || 0;
  parent = parent || 0;
  dropdown = dropdown || 0;
  is_ditagihkan = is_ditagihkan || 0;
  rupiah = typeof rupiah === 'number' ? rupiah : 0;
  catatan = catatan || '';

  try {
    // update menu
    await queryAsync(`
      UPDATE hris_menus
      SET start_at=@start_at, title=@title, keterangan=@keterangan, link=@link,
          icon=@icon, urutan=@urutan, parent=@parent, dropdown=@dropdown,
          is_ditagihkan=@is_ditagihkan, rupiah=@rupiah, catatan=@catatan
      WHERE id=@id
    `, { start_at, title, keterangan, link, icon, urutan, parent, dropdown, is_ditagihkan, rupiah, catatan, id });

    // existing permissions
    const existingRows = await queryAsync('SELECT id_permissions FROM hris_menus_permissions WHERE id_hris_menus=@id', { id });
    const existingSet = new Set(existingRows.map(r => r.id_permissions));
    const newSet = new Set(permissions);

    // delete yang hilang
    const toDelete = [...existingSet].filter(x => !newSet.has(x));
    if (toDelete.length > 0) {
      const placeholders = toDelete.map((_, i) => `@del${i}`).join(', ');
      const params = { id };
      toDelete.forEach((val, i) => params[`del${i}`] = val);
      await queryAsync(`DELETE FROM hris_menus_permissions WHERE id_hris_menus=@id AND id_permissions IN (${placeholders})`, params);
    }

    // insert yang baru
    const toInsert = [...newSet].filter(x => !existingSet.has(x));
    for (const pid of toInsert) {
      const hak = parseInt(pid) === 1 ? [1,1,1,1,1,1,1,1] : [1,1,1,0,0,0,0,0];
      await queryAsync(`
        INSERT INTO hris_menus_permissions
          (id_hris_menus, id_permissions, hak_create, hak_update, hak_delete, hak_approve, hak_disapprove, hak_reject, hak_unreject, hak_print)
        VALUES (@id,@pid,@c,@u,@d,@a,@dis,@r,@ur,@p)
      `, { 
        id,
        pid,
        c: hak[0],
        u: hak[1],
        d: hak[2],
        a: hak[3],
        dis: hak[4],
        r: hak[5],
        ur: hak[6],
        p: hak[7]
      });
    }

  } catch (error) {
    console.error('Error updating menu & permissions:', error);
    throw error;
  }
};

// ===== Delete menu =====
exports.deleteData = async (id) => {
  await queryAsync('DELETE FROM hris_menus WHERE id=?', [id]);
};

// ===== Nonaktifkan menu =====
exports.nonaktifData = async (id) => {
  await queryAsync('UPDATE hris_menus SET is_active=0 WHERE id=?', [id]);
};
