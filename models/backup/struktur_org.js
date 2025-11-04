const db = require('../../utils/db');
const { getUserId } = require('../../utils/asyncContext');  // ambil id_users
const CodeGenerator = require('../../utils/generateCode');   // pastikan path benar

// Helper Promise wrapper
function queryAsync(sql, params = []) {
  return new Promise(async (resolve, reject) => {
    try {
      const pool = await db.getPool();
      const request = pool.request();

      params.forEach((p, i) => {
        request.input(`p${i}`, p);
      });

      let paramIndex = 0;
      const sqlFixed = sql.replace(/\?/g, () => `@p${paramIndex++}`);

      const result = await request.query(sqlFixed);

      // 🧠 Tambahan: kalau query INSERT, ambil ID terakhir
      if (/^\s*insert/i.test(sql)) {
        const idResult = await pool.request().query('SELECT SCOPE_IDENTITY() AS insertId');
        result.insertId = idResult.recordset[0].insertId;
      }

      resolve(result); // ⬅️ ubah ini
    } catch (err) {
      reject(err);
    }
  });
}

exports.getData = async () => {
  const rows = await queryAsync(`
    SELECT
      a.kode AS title,
      a.nama AS name,
      b.nama AS parent
    FROM jabatan_m a
    LEFT JOIN jabatan_m b ON b.id = a.id_jabatan_m_atasan
    WHERE a.urutan > 0 AND a.is_active = 1
    ORDER BY a.urutan
  `);

  const map = {};

  // build node
  rows.forEach(r => {
    const node = {
      name: r.name?.trim() || "",
      title: r.title?.trim() || r.name?.trim() || "",
      children: []
    };

    if (!map[node.name]) {
      map[node.name] = node;
    }

    if (r.parent) {
      const parentKey = r.parent.trim();
      if (!map[parentKey]) {
        map[parentKey] = { name: parentKey, title: parentKey, children: [] };
      }
      map[parentKey].children.push(map[node.name]);
    }
  });

  // tentukan root → "Direktur Utama"
  const rootName = "Direktur Utama";
  const root = map[rootName];

  return { struktur_org: root };
};

// Ambil satu data untuk edit
exports.getDataById = async (id) => {
  const rows = await queryAsync('SELECT * FROM section_m WHERE id = ?', [id]);
  return rows[0];
};

// Insert data baru dan generate kode otomatis
exports.insertData = async (data, userId) => {
  var { start_at, kode, nama, keterangan } = data;

  // 1. Insert data dulu
  const result = await queryAsync(
    'INSERT INTO section_m (created_by, start_at, kode, nama, keterangan) VALUES (?,?,?,?,?)',
    [userId, start_at, kode || '', nama, keterangan]
  );
  const insertId = result.insertId;
  
  // 2. Generate kode otomatis setelah insert
  try {
    const generator = new CodeGenerator('section_m'); // cukup nama tabel
    await generator.generate(insertId, { state: 1 }); // state 1 itu untuk generate kode | state 0 tidak generate kode atau bisa hapus saja coding generate codenya
  } catch (err) {
    console.error('Generate kode gagal:', err);
  }

  return { id: result.insertId, table: 'section_m' };
};

// Update data yang sudah ada
exports.updateData = async (id, data) => {
  var { start_at, kode, nama, keterangan } = data;
  
  await queryAsync(
    'UPDATE section_m SET start_at = ?, kode = ?, nama = ?, keterangan = ? WHERE id = ?',
    [start_at, kode, nama, keterangan, id]
  );
  return { id, table: 'section_m' };
};

// Hapus data permanen
exports.deleteData = async (id) => {
  await queryAsync('DELETE FROM section_m WHERE id = ?', [id]);
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.nonaktifData = async (id) => {
  await queryAsync('UPDATE section_m SET is_active = 0 WHERE id = ?', [id]);
  return { id, table: 'section_m' };
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.aktifkanData = async (id) => {
  await queryAsync('UPDATE section_m SET is_active = 1 WHERE id = ?', [id]);
};

//SELECT2