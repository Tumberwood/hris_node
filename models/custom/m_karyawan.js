const db = require('../../utils/db');
const { getUserId } = require('../../utils/asyncContext');  // ambil id_users
const CodeGenerator = require('../../utils/generateCode');   // pastikan path benar
const moment = require('moment');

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

  const result = await request.query(sqlFixed);

  const queryType = sql.trim().split(' ')[0].toLowerCase();

  if (queryType === 'select') {
    return result.recordset; // Array langsung
  } else if (queryType === 'insert') {
    // Assign insertId otomatis jika ada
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

  const rows = await queryAsync(`
    SELECT 
      a.* ,
      a.id as id,
      c.nama_company company,
      d.nama_cabang cabang,
      e.nama_departement departemen,
      f.nama_divisi divisi,
      b.nama_jabatan jabatan,
      g.nama_level_karyawan level,
      atasan_l.nama_karyawan atasan_l,
      atasan_tl.nama_karyawan atasan_tl
    FROM m_karyawan as a
    JOIN m_jabatan b ON b.id = a.id_m_jabatan
    JOIN m_company c ON c.id = a.id_m_company
    JOIN m_cabang d ON d.id = a.id_m_cabang
    JOIN m_departement e ON e.id = a.id_m_departement
    JOIN m_divisi f ON f.id = a.id_m_divisi
    JOIN m_level_karyawan g ON g.id = a.id_m_level_karyawan

    JOIN m_karyawan atasan_l ON atasan_l.id = a.id_m_karyawan_atasan_l
    LEFT JOIN m_karyawan atasan_tl ON atasan_tl.id = a.id_m_karyawan_atasan_tl
    ${where} AND a.is_karyawan = 1
    ORDER BY a.id ASC
  `);
  return { m_karyawan_table: rows };
};

// Ambil satu data untuk edit
exports.getDataById = async (id) => {
  const rows = await queryAsync('SELECT * FROM m_karyawan WHERE id = ?', [id]);
  return rows[0];
};

// Insert data baru dan generate kode otomatis
exports.insertData = async (data, userId) => {
  
  const insert_data = {
    created_by: userId,
    start_at: data.start_at,
    nama_karyawan: data.nama_karyawan,
    no_karyawan: data.no_karyawan,
    tempat_lahir: data.tempat_lahir,
    tgl_lahir: moment(data.tgl_lahir, 'DD MMM YYYY').format('YYYY-MM-DD'),
    id_m_kota: data.id_m_kota,
    alamat: data.alamat,
    gender: data.gender,
    golongan_darah: data.golongan_darah,
    id_m_agama: data.id_m_agama,
    pernikahan: data.pernikahan,
    pendidikan: data.pendidikan,
    no_baju: data.no_baju,
    no_celana: data.no_celana,
    no_sepatu: data.no_sepatu,
    facebook: data.facebook,
    instagram: data.instagram,
    no_hp1: data.no_hp1,
    no_hp2: data.no_hp2,
    email1: data.email1,
    email2: data.email2,
    no_kk: data.no_kk,
    no_ktp: data.no_ktp,
    no_npwp: data.no_npwp,
    alamat_npwp: data.alamat_npwp,
    no_rekening_bank: data.no_rekening_bank,
    no_jamsostek: data.no_jamsostek,
    no_sim: data.no_sim,
    no_passport: data.no_passport,
    id_m_company: data.id_m_company,
    id_m_cabang: data.id_m_cabang,
    id_m_jabatan: data.id_m_jabatan,
    id_m_departement: data.id_m_departement,
    id_m_divisi: data.id_m_divisi,
    id_m_level_karyawan: data.id_m_level_karyawan,
    
    id_m_karyawan_atasan_l: data.id_m_karyawan_atasan_l,
    id_m_karyawan_atasan_tl: data.id_m_karyawan_atasan_tl,

    id_m_sub_departement: data.id_m_sub_departement,
    id_m_section: data.id_m_section,
    id_m_status_karyawan: data.id_m_status_karyawan,
    id_m_jenis_karyawan: data.id_m_jenis_karyawan,
    id_m_golongan_karyawan: data.id_m_golongan_karyawan,
    id_m_sub_golongan_karyawan: data.id_m_sub_golongan_karyawan,
  };

  const columns = Object.keys(insert_data).join(', ');
  const placeholders = Object.keys(insert_data).map(() => '?').join(', ');
  const values = Object.values(insert_data);

  const sql = `INSERT INTO m_karyawan (${columns}) VALUES (${placeholders})`;
  const result = await queryAsync(sql, values);


  return { id: result.insertId, table: 'm_karyawan' };
};

// Update data yang sudah ada
exports.updateData = async (id, data) => {
  const update_data = {
    start_at: data.start_at,
    nama_karyawan: data.nama_karyawan,
    no_karyawan: data.no_karyawan,
    tempat_lahir: data.tempat_lahir,
    tgl_lahir: moment(data.tgl_lahir, 'DD MMM YYYY').format('YYYY-MM-DD'),
    id_m_kota: data.id_m_kota,
    alamat: data.alamat,
    gender: data.gender,
    golongan_darah: data.golongan_darah,
    id_m_agama: data.id_m_agama,
    pernikahan: data.pernikahan,
    pendidikan: data.pendidikan,
    no_baju: data.no_baju,
    no_celana: data.no_celana,
    no_sepatu: data.no_sepatu,
    facebook: data.facebook,
    instagram: data.instagram,
    no_hp1: data.no_hp1,
    no_hp2: data.no_hp2,
    email1: data.email1,
    email2: data.email2,
    no_kk: data.no_kk,
    no_ktp: data.no_ktp,
    no_npwp: data.no_npwp,
    alamat_npwp: data.alamat_npwp,
    no_rekening_bank: data.no_rekening_bank,
    no_jamsostek: data.no_jamsostek,
    no_sim: data.no_sim,
    no_passport: data.no_passport,
    id_m_company: data.id_m_company,
    id_m_cabang: data.id_m_cabang,
    id_m_jabatan: data.id_m_jabatan,
    id_m_departement: data.id_m_departement,
    id_m_divisi: data.id_m_divisi,
    id_m_level_karyawan: data.id_m_level_karyawan,
    
    id_m_karyawan_atasan_l: data.id_m_karyawan_atasan_l,
    id_m_karyawan_atasan_tl: data.id_m_karyawan_atasan_tl,
    id_m_sub_departement: data.id_m_sub_departement,
    id_m_section: data.id_m_section,
    id_m_status_karyawan: data.id_m_status_karyawan,
    id_m_jenis_karyawan: data.id_m_jenis_karyawan,
    id_m_golongan_karyawan: data.id_m_golongan_karyawan,
    id_m_sub_golongan_karyawan: data.id_m_sub_golongan_karyawan,
  };

  const setClause = Object.keys(update_data).map(key => `${key} = ?`).join(', ');
  const values = [...Object.values(update_data), id];

  const sql = `UPDATE m_karyawan SET ${setClause} WHERE id = ?`;
  await queryAsync(sql, values);
  return { id, table: 'm_karyawan' };
};

// Hapus data permanen
exports.deleteData = async (id) => {
  await queryAsync('DELETE FROM m_karyawan WHERE id = ?', [id]);
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.nonaktifData = async (id) => {
  await queryAsync('UPDATE m_karyawan SET is_active = 0 WHERE id = ?', [id]);
  return { id, table: 'm_karyawan' };
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.aktifkanData = async (id) => {
  await queryAsync('UPDATE m_karyawan SET is_active = 1 WHERE id = ?', [id]);
};

// select2_m_karyawan
// data-url="/api/data/m_karyawan/select2_m_karyawan"
exports.select2_m_karyawan = async (data = {}) => {

  const search = (data.search || '').trim();
  const page = Number(data.page) || 1;

  const limit = 20;
  const offset = (page - 1) * limit;

  const rows = await queryAsync(`
      SELECT 
        a.id as id,
        CONCAT(a.no_karyawan, ' - ', a.nama_karyawan) as nama
      FROM m_karyawan a
      WHERE a.is_active = 1 
        AND a.is_karyawan = 1
        AND (
              a.nama_karyawan LIKE CONCAT('%', ?, '%')
              OR a.no_karyawan LIKE CONCAT('%', ?, '%')
              OR a.id = ?
            )
      ORDER BY a.nama_karyawan ASC
      LIMIT ? OFFSET ?
  `, [search, search, search, limit, offset]);

  return { select2_m_karyawan: rows };
};
