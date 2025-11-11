const db = require('../../utils/db');
const bcrypt = require('bcryptjs');
const path = require('path');
const fs = require('fs');
const { getUserId } = require('../../utils/asyncContext');  // ambil helper AsyncLocalStorage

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

// Ambil semua data aktif

exports.getData = async (params = {}) => {
  // pakai userId dari params jika ada, kalau tidak fallback ke AsyncLocalStorage
  const userId = params.userId|| 0;

  const rows = await queryAsync(`
      SELECT DISTINCT
       e.*
      FROM users e
      WHERE e.id = ?
  `, [userId]);

  return { user_profile: rows[0] };
};


// Insert user baru: simpan username + hashed password + permissions
exports.insertData = async (data) => {
  const { username, name, email, password} = data;

  // Hash password sebelum simpan
  const hashedPassword = await bcrypt.hash(password, 8);

  const result = await queryAsync(
    'INSERT INTO users (username, name, email, password) VALUES (?, ?,?, ?)',
    [username, name, email, hashedPassword]
  );

  const userId = result.insertId;

  return userId;
};

// Update profil user
exports.updateData = async (id, data) => {
  const userId = id || getUserId();
  if (!userId) throw new Error('User ID tidak ditemukan');

  const { name, password, web_path } = data;
  console.log('updateData web_path:', web_path); // tampilkan isi web_path

  // Ambil data user dulu untuk cek foto lama
  const [user] = await queryAsync('SELECT web_path FROM users WHERE id = ?', [userId]);
  const oldPhotoPath = user && user.web_path ? path.join(__dirname, '../../', user.web_path) : null;

  let sql = 'UPDATE users SET name = ?';
  const params = [name];

  // Update password jika diisi
  if (password && password.trim() !== '') {
    const hashed = await bcrypt.hash(password, 8);
    sql += ', password = ?';
    params.push(hashed);
  }

  // Update foto profile jika ada
  if (web_path) {
    const uploadDir = path.join(__dirname, '../../public/files/profile');
    if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

    const ext = path.extname(web_path.originalname);
    const filename = `user_${userId}${ext}`;
    const filepath = path.join(uploadDir, filename);

    // Hapus foto lama jika ada
    if (oldPhotoPath && fs.existsSync(oldPhotoPath)) {
      fs.unlinkSync(oldPhotoPath);
    }

    // Simpan file baru
    fs.writeFileSync(filepath, web_path.buffer);

    sql += ', web_path = ?';
    params.push(`/public/files/profile/${filename}`);
  }

  sql += ' WHERE id = ?';
  params.push(userId);

  await queryAsync(sql, params);

  return true;
};

exports.getCustom = async (params = {}) => {
  // pakai userId dari params jika ada, kalau tidak fallback ke AsyncLocalStorage
  const userId = params.userId|| 0;

  const rows = await queryAsync(`
    SELECT 
      id,
      id_users,
      dark_mode + 0 AS dark_mode,
      layout_navbar_fixed + 0 AS layout_navbar_fixed,
      dropdown_legacy + 0 AS dropdown_legacy,
      no_border + 0 AS no_border,
      sidebar_collapse + 0 AS sidebar_collapse,
      layout_fixed + 0 AS layout_fixed,
      sidebar_mini + 0 AS sidebar_mini,
      sidebar_mini_md + 0 AS sidebar_mini_md,
      sidebar_mini_xs + 0 AS sidebar_mini_xs,
      nav_flat + 0 AS nav_flat,
      nav_legacy + 0 AS nav_legacy,
      nav_compact + 0 AS nav_compact,
      nav_child_indent + 0 AS nav_child_indent,
      nav_collapse_hide_child + 0 AS nav_collapse_hide_child,
      sidebar_no_expand + 0 AS sidebar_no_expand,
      layout_footer_fixed + 0 AS layout_footer_fixed,
      text_sm_body,
      text_sm_navbar,
      text_sm_sidebar,
      text_sm_footer,
      navbar_variant,
      accent_variant,
      sidebar_dark_variant,
      sidebar_light_variant,
      created_at,
      updated_at
    FROM user_customize  
    WHERE id_users = ?
  `, [userId]);

  return { user_custom: rows[0] };
};


exports.updateCustom = async (params = {}) => {
  const { userId, key, value } = params;

  // Validasi key supaya tidak sembarangan update
  const allowedKeys = [
    'dark_mode', 'layout_navbar_fixed', 'dropdown_legacy', 'no_border', 'sidebar_collapse',
    'layout_fixed', 'sidebar_mini', 'sidebar_mini_md', 'sidebar_mini_xs',
    'nav_flat', 'nav_legacy', 'nav_compact', 'nav_child_indent', 'nav_collapse_hide_child',
    'sidebar_no_expand', 'layout_footer_fixed'
  ];

  if (!allowedKeys.includes(key)) {
    throw new Error('Invalid key for user customize');
  }

  // Pastikan value 0/1
  const numericValue = value ? 1 : 0;

  const sql = `UPDATE user_customize SET ${key} = ? WHERE id_users = ?`;
  
  try {
    const result = await queryAsync(sql, [numericValue, userId]);
    return result; // hasil query jika perlu
  } catch (err) {
    console.error('updateCustom error:', err);
    throw err;
  }
};