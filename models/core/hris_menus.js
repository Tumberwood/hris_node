const db = require('../../utils/db');
const { getUserId } = require('../../utils/asyncContext');


// ================= SIDEBAR =================
exports.getHris_menus = (callback) => {

  const userId = getUserId() || 0;

  const query = `
    SELECT a.*
    FROM hris_menus a
    WHERE a.is_active = 1 AND is_show_sidebar = 1
      AND a.id IN (
        SELECT DISTINCT c.id_hris_menus
        FROM users e
        JOIN users_permissions a ON a.id_users = e.id
        JOIN permissions b ON b.id = a.id_permissions
        JOIN hris_menus_permissions c ON c.id_permissions = b.id
        JOIN hris_menus d ON d.id = c.id_hris_menus
        WHERE e.id = ?

        UNION ALL

        SELECT 1
      )
    ORDER BY a.urutan ASC
  `;

  db.query(query, [userId], callback);
};



// ================= GET DATA =================
exports.getData = async () => {

  const hris_menus = await db.query(`
    SELECT a.*, b.title parent_name, p.permissions_nama
    FROM hris_menus a
    LEFT JOIN hris_menus b ON b.id = a.parent
    LEFT JOIN (
      SELECT c.id_hris_menus, STRING_AGG(d.nama, ', ') AS permissions_nama
      FROM hris_menus_permissions c
      LEFT JOIN permissions d 
        ON d.id = c.id_permissions 
       AND d.is_active = 1
      GROUP BY c.id_hris_menus
    ) p ON p.id_hris_menus = a.id
    WHERE a.is_active = 1
    ORDER BY a.id ASC
  `);

  const permissions = await db.query(`
    SELECT * 
    FROM permissions 
    WHERE is_active = 1
    ORDER BY id ASC
  `);

  const rel = await db.query(`
    SELECT id_hris_menus, id_permissions 
    FROM hris_menus_permissions
  `);

  const map = {};

  for (const r of rel) {
    if (!map[r.id_hris_menus]) map[r.id_hris_menus] = [];
    map[r.id_hris_menus].push(r.id_permissions);
  }

  for (const m of hris_menus) {
    m.selectedPermissions = map[m.id] || [];
  }

  return {
    hris_menus_table: hris_menus,
    permissions_table: permissions
  };
};



// ================= NAVBAR =================
exports.menu_navbar = async ({ userId }) => {

  userId = userId || 0;

  const rows = await db.query(`
    SELECT a.*
    FROM hris_menus a
    WHERE a.is_active = 1
      AND a.link <> '#'
      AND is_show_sidebar = 1
      AND a.id IN (
        SELECT c.id_hris_menus
        FROM users_permissions a
        JOIN permissions b ON b.id = a.id_permissions
        JOIN hris_menus_permissions c ON c.id_permissions = b.id
        WHERE a.id_users = ?

        UNION

        SELECT 1
      )
    ORDER BY a.title ASC
  `, [userId]);

  return { menu_navbar: rows };
};



// ================= SELECT2 =================
// select2MenuParent
// data-url="/api/data/hris_menus/select2MenuParent"
exports.select2MenuParent = async (data = {}) => {

  const search = (data.search || '').trim();
  const page = Number(data.page) || 1;

  const limit = 20;
  const offset = (page - 1) * limit;

  const rows = await db.query(`
      SELECT 
        id as id,
        title as nama
      FROM hris_menus
      WHERE is_active = 1
        AND dropdown = 1
        AND (
              title LIKE '%' + ? + '%'
              OR id = ?
            )
      ORDER BY title ASC
      OFFSET ? ROWS
      FETCH NEXT ? ROWS ONLY
  `, [search, search, offset, limit]);

  return { select2MenuParent: rows };
};



// ================= GET BY ID =================
exports.getDataById = async (id) => {

  const rows = await db.query(
    'SELECT * FROM hris_menus WHERE id = ?',
    [id]
  );

  return rows[0];
};



// ================= INSERT =================
exports.insertData = async (data) => {

  let {
    start_at, title='', keterangan='',
    link='', icon='', urutan=0,
    parent=0, dropdown=0,
    is_ditagihkan=0, rupiah=0,
    catatan='', permissions=[]
  } = data;

  const result = await db.query(`
    INSERT INTO hris_menus
    (start_at,title,keterangan,link,icon,urutan,parent,dropdown,is_ditagihkan,rupiah,catatan)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)
  `, [
    start_at || null,
    title,
    keterangan,
    link,
    icon,
    urutan,
    parent,
    dropdown,
    is_ditagihkan,
    rupiah,
    catatan
  ]);

  const menuId = result.insertId;

  // 🔥 PARALLEL INSERT (tidak bottleneck)
  if (permissions.length) {

    const inserts = permissions.map(pid => {

      const hak = parseInt(pid) === 1
        ? [1,1,1,1,1,1,1,1]
        : [1,1,1,0,0,0,0,0];

      return db.query(`
        INSERT INTO hris_menus_permissions
        (id_hris_menus,id_permissions,hak_create,hak_update,hak_delete,hak_approve,hak_disapprove,hak_reject,hak_unreject,hak_print)
        VALUES (?,?,?,?,?,?,?,?,?,?)
      `, [menuId, pid, ...hak]);
    });

    await Promise.all(inserts);
  }

  return menuId;
};



// ================= UPDATE =================
exports.updateData = async (id, data) => {

  let {
    start_at, title='', keterangan='',
    link='', icon='', urutan=0,
    parent=0, dropdown=0,
    is_ditagihkan=0, rupiah=0,
    catatan='', permissions=[]
  } = data;

  try {

    // update menu
    await db.query(`
      UPDATE hris_menus
      SET start_at=?,title=?,keterangan=?,link=?,icon=?,
          urutan=?,parent=?,dropdown=?,is_ditagihkan=?,
          rupiah=?,catatan=?
      WHERE id=?
    `, [
      start_at || null,
      title,
      keterangan,
      link,
      icon,
      urutan,
      parent,
      dropdown,
      is_ditagihkan,
      rupiah,
      catatan,
      id
    ]);

    // ambil existing
    const existing = await db.query(
      'SELECT id_permissions FROM hris_menus_permissions WHERE id_hris_menus=?',
      [id]
    );

    const existingSet = new Set(existing.map(x => x.id_permissions));
    const newSet = new Set(permissions.map(Number));

    // ===== DELETE =====
    const toDelete = [...existingSet].filter(x => !newSet.has(x));

    if (toDelete.length) {

      const placeholders = toDelete.map(()=>'?').join(',');

      await db.query(`
        DELETE FROM hris_menus_permissions
        WHERE id_hris_menus=?
        AND id_permissions IN (${placeholders})
      `, [id, ...toDelete]);
    }


    // ===== INSERT =====
    const toInsert = [...newSet].filter(x => !existingSet.has(x));

    if (toInsert.length) {

      await Promise.all(
        toInsert.map(pid => {

          const hak = pid === 1
            ? [1,1,1,1,1,1,1,1]
            : [1,1,1,0,0,0,0,0];

          return db.query(`
            INSERT INTO hris_menus_permissions
            (id_hris_menus,id_permissions,hak_create,hak_update,hak_delete,hak_approve,hak_disapprove,hak_reject,hak_unreject,hak_print)
            VALUES (?,?,?,?,?,?,?,?,?,?)
          `, [id, pid, ...hak]);

        })
      );
    }

  } catch (err) {

    console.error('Error updating menu:', err);
    throw err;
  }
};



// ================= DELETE =================
exports.deleteData = async (id) => {

  await db.query(
    'DELETE FROM hris_menus WHERE id=?',
    [id]
  );
};



// ================= NONAKTIF =================
exports.nonaktifData = async (id) => {

  await db.query(
    'UPDATE hris_menus SET is_active=0 WHERE id=?',
    [id]
  );
};
