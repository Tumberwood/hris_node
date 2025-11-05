const db = require('../../utils/db');
const { getUserId } = require('../../utils/asyncContext');  // ambil id_users
const CodeGenerator = require('../../utils/generateCode');   // pastikan path benar

//Untuk Upload foto
const path = require('path');
const fs = require('fs');

// Helper Promise wrapper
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

// Ambil semua data aktif
exports.getData = async () => {
  const rows = await queryAsync('SELECT * FROM settings WHERE is_active = 1 ORDER BY id ASC');
  return { settings_table: rows };
};

// Ambil satu data untuk edit
exports.getDataById = async (id) => {
  const rows = await queryAsync('SELECT * FROM settings WHERE id = ?', [id]);
  return rows[0];
};

// Insert data baru dan generate max_failed_login otomatis
exports.insertData = async (data, userId) => {
  const { start_at, max_failed_login, nama, blokir_login } = data;

  // 1. Insert data dulu
  const result = await queryAsync(
    'INSERT INTO settings (start_at, max_failed_login, nama, blokir_login) VALUES (?,?,?,?)',
    [start_at, max_failed_login || '', nama, blokir_login]
  );
  const insertId = result.insertId;
  
  // 2. Generate max_failed_login otomatis setelah insert
  try {
    const generator = new CodeGenerator('settings'); // cukup nama tabel
    await generator.generate(insertId, { state: 1 });
  } catch (err) {
    console.error('Generate max_failed_login gagal:', err);
  }

  // Kembalikan ID insert saja
  return insertId;
};

// Update data yang sudah ada
exports.updateData = async (id, data) => {
  const { login_foto, web_path, start_at, max_failed_login, nama, blokir_login } = data;

  // Ambil data lama untuk cek logo sebelumnya
  const [setting] = await queryAsync('SELECT login_foto, web_path FROM settings WHERE id = ?', [id]);
  const oldLogoPath = setting && setting.web_path ? path.join(__dirname, '../../', setting.web_path) : null;
  const old_login_foto = setting && setting.login_foto ? path.join(__dirname, '../../', setting.login_foto) : null;

  let newWebPath = setting ? setting.web_path : null;
  let new_login_foto = setting ? setting.login_foto : null;

  // Update logo jika ada file baru
  if (web_path) {
      const uploadDir = path.join(__dirname, '../../public/files/logo');
      if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

      const ext = path.extname(web_path.originalname); // ambil ekstensi file
      const filename = `logo_${id}${ext}`;
      const filepath = path.join(uploadDir, filename);

      // Hapus logo lama jika ada
      if (oldLogoPath && fs.existsSync(oldLogoPath)) {
          fs.unlinkSync(oldLogoPath);
      }

      // Simpan file baru
      fs.writeFileSync(filepath, web_path.buffer);

      // Update web_path untuk database
      newWebPath = `/public/files/logo/${filename}`;
  }

  // Update logo jika ada file baru
  if (login_foto) {
      const uploadDir = path.join(__dirname, '../../public/files/logo');
      if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

      const ext = path.extname(login_foto.originalname); // ambil ekstensi file
      const filename = `login_foto_${id}${ext}`;
      const filepath = path.join(uploadDir, filename);

      // Hapus logo lama jika ada
      if (old_login_foto && fs.existsSync(old_login_foto)) {
          fs.unlinkSync(old_login_foto);
      }

      // Simpan file baru
      fs.writeFileSync(filepath, login_foto.buffer);

      // Update login_foto untuk database
      new_login_foto = `/public/files/logo/${filename}`;
  }

  // Update data di database
  await queryAsync(
      'UPDATE settings SET login_foto = ?, web_path = ?, start_at = ?, max_failed_login = ?, nama = ?, blokir_login = ? WHERE id = ?',
      [new_login_foto, newWebPath, start_at, max_failed_login, nama, blokir_login, id]
  );

  return true;
};

// Hapus data permanen
exports.deleteData = async (id) => {
  await queryAsync('DELETE FROM settings WHERE id = ?', [id]);
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.nonaktifData = async (id) => {
  await queryAsync('UPDATE settings SET is_active = 0 WHERE id = ?', [id]);
};

// Fungsi untuk cek unique kombinasi field dengan debug info
exports.getUnique = async ({ table, data, id_transaksi}) => {
  const fields = Object.keys(data).filter(k => k !== 'id_transaksi');
  var id_transaksi = data.id_transaksi || 0;
  const values = fields.map(f => data[f]);

  let sql = `SELECT COUNT(*) AS c_id FROM ?? WHERE `;
  const where = fields.map(f => `${f} = ?`).join(' AND ');
  sql += where;

  // selalu pakai id_transaksi untuk edit, 0 berarti create
  sql += ' AND id <> ?';
  const params = [table, ...values, id_transaksi];

  try {
      var rows = await queryAsync(sql, params);
      var count_id = rows[0].c_id;

      return {
          count_id,
          sql,      
          params    
      };
  } catch (err) {
      console.error('Error getUnique:', err);
      return {
          count_id: false,
          sql,
          params,
          error: err.message
      };
  }
};
