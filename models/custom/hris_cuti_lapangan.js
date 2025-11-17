const db = require('../../utils/db');
const moment = require('moment');
const { getUserId } = require('../../utils/asyncContext');  // ambil id_users
const CodeGenerator = require('../../utils/generateCode');   // pastikan path benar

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
exports.getData = async (data = {}) => {
  let where = '';
  if (data.is_active) {
    where = `WHERE a.is_active IN (${data.is_active})`;
  }

  //Sesuai login (self)
  if (data.userId > 0) {
    where += ' AND a.created_by = '+data.userId;
  }

  const rows = await queryAsync(`
  SELECT 
    a.*,
    FORMAT(a.tanggal_awal, 'dd MMM yyyy') tgl_awal,
    FORMAT(a.tanggal_akhir, 'dd MMM yyyy') tgl_akhir,
    karyawan.nama_karyawan,
    pengganti.nama_karyawan pengganti,
    karyawan.no_karyawan,
    jenis_cuti.nama_jenis_cuti
  FROM hris_cuti_lapangan a
  LEFT JOIN m_karyawan karyawan ON karyawan.kd_karyawan = a.kd_karyawan
  LEFT JOIN m_karyawan pengganti ON pengganti.kd_karyawan = a.kd_karyawan_pengganti
  LEFT JOIN m_jenis_cuti jenis_cuti ON jenis_cuti.kd_jenis_cuti = a.kd_jenis_cuti
  ${where}
  ORDER BY a.id ASC
  `);
  return { hris_cuti_lapangan_table: rows };
};

// Ambil satu data untuk edit
exports.getDataById = async (id) => {
  const rows = await queryAsync('SELECT * FROM hris_cuti_lapangan WHERE id = ?', [id]);
  return rows[0];
};

// Insert data baru dan generate kode otomatis
exports.insertData = async (data, userId) => {
  var { start_at} = data;

  // 1. Insert data dulu
  const insert_data = {
    created_by: userId,
    start_at: start_at,
    kd_karyawan: data.kd_karyawan,
    kd_karyawan_pengganti: data.kd_karyawan_pengganti,
    kd_jenis_cuti: 4, //CUTI LAPANGAN
    tanggal_awal: moment(data.tanggal_awal, 'DD MMM YYYY').format('YYYY-MM-DD'),
    tanggal_akhir: moment(data.tanggal_akhir, 'DD MMM YYYY').format('YYYY-MM-DD'),
    tanggal_masuk: moment(data.tanggal_masuk, 'DD MMM YYYY').format('YYYY-MM-DD'),
    keterangan: data.keterangan,
    pending_job: data.pending_job,
    hari: data.hari,
  };

  const columns = Object.keys(insert_data).join(', ');
  const placeholders = Object.keys(insert_data).map(() => '?').join(', ');
  const values = Object.values(insert_data);

  const sql = `INSERT INTO hris_cuti_lapangan (${columns}) VALUES (${placeholders})`;
  const result = await queryAsync(sql, values);

  // 2. Generate kode otomatis setelah insert
  try {
    const generator = new CodeGenerator('hris_cuti_lapangan'); // cukup nama tabel
    await generator.generate(result.insertId, { state: 1 }); // state 1 itu untuk generate kode | state 0 tidak generate kode atau bisa hapus saja coding generate codenya
  } catch (err) {
    console.error('Generate kode gagal:', err);
  }
  
  return { id: result.insertId, table: 'hris_cuti_lapangan' };
};

// Update data yang sudah ada
exports.updateData = async (id, data) => {
  var { start_at} = data;

  // 1. update data dulu
  const update_data = {
    start_at: start_at,
    kd_karyawan: data.kd_karyawan,
    kd_karyawan_pengganti: data.kd_karyawan_pengganti,
    kd_jenis_cuti: 4, //CUTI LAPANGAN
    tanggal_awal: moment(data.tanggal_awal, 'DD MMM YYYY').format('YYYY-MM-DD'),
    tanggal_akhir: moment(data.tanggal_akhir, 'DD MMM YYYY').format('YYYY-MM-DD'),
    tanggal_masuk: moment(data.tanggal_masuk, 'DD MMM YYYY').format('YYYY-MM-DD'),
    keterangan: data.keterangan,
    pending_job: data.pending_job,
    hari: data.hari,
  };

  const setClause = Object.keys(update_data).map(key => `${key} = ?`).join(', ');
  const values = [...Object.values(update_data), id];

  const sql = `UPDATE hris_cuti_lapangan SET ${setClause} WHERE id = ?`;
  await queryAsync(sql, values);
  return { id, table: 'hris_cuti_lapangan' };
};

// Hapus data permanen
exports.deleteData = async (id) => {
  await queryAsync('DELETE FROM hris_cuti_lapangan WHERE id = ?', [id]);
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.nonaktifData = async (id) => {
  await queryAsync('UPDATE hris_cuti_lapangan SET is_active = 0 WHERE id = ?', [id]);
  return { id, table: 'hris_cuti_lapangan' };
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.aktifkanData = async (id) => {
  await queryAsync('UPDATE hris_cuti_lapangan SET is_active = 1 WHERE id = ?', [id]);
};