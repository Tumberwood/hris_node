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

// Fungsi getUnique yang otomatis adaptasi kolom primary key
exports.getUnique = async ({ table, data, id_transaksi }) => {
  if (!table) throw new Error('Table name is required');

  const fields = Object.keys(data).filter(k => k !== 'id_transaksi');
  const idTrans = data.id_transaksi || id_transaksi || 0;
  const values = fields.map(f => data[f]);

  // Build WHERE clause
  const where = fields.map(f => `[${f}] = ?`).join(' AND ');

  // Langkah 1: Cek dulu apakah kolom 'id' ada di tabel
  let primaryKey = 'id';
  try {
    const checkColumn = await queryAsync(
      `SELECT COLUMN_NAME 
       FROM INFORMATION_SCHEMA.COLUMNS 
       WHERE TABLE_NAME = ? AND COLUMN_NAME = 'id'`,
      [table]
    );

    if (checkColumn.length === 0) {
      // Tidak ada kolom id → gunakan kd_{table}
      primaryKey = `kd_${table.replace(/^m_/, '')}`; // contoh: m_jabatan -> kd_jabatan
    }
  } catch (err) {
    console.warn('⚠️ Gagal cek kolom ID, fallback ke kd_tabel:', err.message);
    primaryKey = `kd_${table.replace(/^m_/, '')}`;
  }

  // Langkah 2: Bangun query unik
  const sql = `SELECT COUNT(*) AS c_id FROM [${table}] WHERE ${where} AND [${primaryKey}] <> ?`;
  const params = [...values, idTrans];

  try {
    const rows = await queryAsync(sql, params);
    const count_id = rows[0].c_id;

    return {
      count_id,
      sql,
      params,
      primaryKey
    };
  } catch (err) {
    console.error('❌ Error getUnique:', err);
    return {
      count_id: false,
      sql,
      params,
      error: err.message
    };
  }
};

exports.autoFillData = async ({ tbl_name, id_transaksi, fields_name }) => {
  if (!tbl_name) {
    return {
      status_code: 500,
      message: '⚠️ Nama table tidak boleh kosong',
      type_message: 'error',
      autofillData: null
    };
  }

  // Pastikan field_name valid
  if (!fields_name || fields_name.trim() === '') {
    return {
      status_code: 500,
      message: '⚠️ fields_name tidak boleh kosong',
      type_message: 'error',
      autofillData: null
    };
  }

  let primaryKey = 'id';

  try {
    // Cek apakah tabel punya kolom 'id'
    const checkColumn = await queryAsync(
      `
        SELECT COLUMN_NAME 
        FROM INFORMATION_SCHEMA.COLUMNS 
        WHERE TABLE_NAME = ? AND COLUMN_NAME = 'id'
      `,
      [tbl_name]
    );

    if (checkColumn.length === 0) {
      // Tidak ada ID → pakai kd_{table}
      primaryKey = `kd_${tbl_name.replace(/^m_/, '')}`;
    }
  } catch (err) {
    console.warn('⚠️ Gagal cek kolom primary key, fallback:', err.message);
    primaryKey = `kd_${tbl_name.replace(/^m_/, '')}`;
  }

  // Buat SQL
  const sql = `
      SELECT ${fields_name}
      FROM ${tbl_name}
      WHERE ${primaryKey} = ?
  `;

  try {
    const rows = await queryAsync(sql, [id_transaksi]);

    if (rows.length > 0) {
      return {
        status_code: 200,
        message: "Autofill berhasil",
        type_message: "success",
        autofillData: rows[0],
        primaryKey,
        sql
      };
    } else {
      return {
        status_code: 404,
        message: "Data tidak ditemukan",
        type_message: "warning",
        autofillData: null,
        primaryKey,
        sql
      };
    }

  } catch (error) {
    return {
      status_code: 500,
      message: "Autofill gagal: " + error.message,
      type_message: "error",
      autofillData: null,
      primaryKey,
      sql
    };
  }
};

// Ambil activity log berdasarkan id transaksi & nama tabel
exports.getLog = async ({ id, table }) => {
  // SQL Query
  const sql = `
      SELECT
          a.id,
          a.id_transaksi,
          a.nama,
          a.kode,
          ISNULL(a.username, b.username) username,
          FORMAT(a.created_on, 'dd MMM yyyy HH:mm:ss') created_on,
          a.keterangan
      FROM activity_log a
      LEFT JOIN users b ON b.id = a.created_by
      WHERE a.nama = ? AND a.id_transaksi = ?
      ORDER BY a.created_on DESC
  `;

  const params = [table, id];

  try {
    const rows = await queryAsync(sql, params);

    return {
      success: true,
      data: rows,
      sql,
      params
    };
  } catch (err) {
    console.error("Error getLog:", err);

    return {
      success: false,
      sql,
      params,
      error: err.message
    };
  }
};