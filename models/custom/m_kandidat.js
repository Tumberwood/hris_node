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

  if (/^\s*insert/i.test(sql) && !/OUTPUT\s+INSERTED/i.test(sql)) {
    // Sisipkan sebelum VALUES
  }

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
    LEFT JOIN m_jabatan b ON b.id = a.id_m_jabatan
    LEFT JOIN m_company c ON c.id = a.id_m_company
    LEFT JOIN m_cabang d ON d.id = a.id_m_cabang
    LEFT JOIN m_departement e ON e.id = a.id_m_departement
    LEFT JOIN m_divisi f ON f.id = a.id_m_divisi
    LEFT JOIN m_level_karyawan g ON g.id = a.id_m_level_karyawan

    LEFT JOIN m_karyawan atasan_l ON atasan_l.id = a.id_m_karyawan_atasan_l
    LEFT JOIN m_karyawan atasan_tl ON atasan_tl.id = a.id_m_karyawan_atasan_tl
    ${where} AND a.is_karyawan IS NULL
    ORDER BY a.id ASC
  `);
  return { m_kandidat_table: rows };
};

// Ambil satu data untuk edit
exports.getDataById = async (id) => {
  const rows = await queryAsync('SELECT * FROM m_karyawan WHERE id = ?', [id]);
  return rows[0];
};

// Insert data baru dan generate kode otomatis
exports.insertData = async (data, userId) => {
  
  const insert_data = {    created_by: userId,
    start_at: data.start_at,

    no_karyawan: data.no_karyawan,
    nama_karyawan: data.nama_karyawan,
    id_m_status_karyawan: data.id_m_status_karyawan,
    id_m_roster_kerja: data.id_m_roster_kerja,
    tgl_group: data.tgl_group ? moment(data.tgl_group, 'DD MMM YYYY').format('YYYY-MM-DD') : null,
    tgl_masuk: data.tgl_masuk ? moment(data.tgl_masuk, 'DD MMM YYYY').format('YYYY-MM-DD') : null,
    tgl_awal_kontrak: data.tgl_awal_kontrak ? moment(data.tgl_awal_kontrak, 'DD MMM YYYY').format('YYYY-MM-DD') : null,
    tgl_akhir_kontrak: data.tgl_akhir_kontrak ? moment(data.tgl_akhir_kontrak, 'DD MMM YYYY').format('YYYY-MM-DD') : null,
    tgl_tetap: data.tgl_tetap ? moment(data.tgl_tetap, 'DD MMM YYYY').format('YYYY-MM-DD') : null,
    tgl_keluar: data.tgl_keluar ? moment(data.tgl_keluar, 'DD MMM YYYY').format('YYYY-MM-DD') : null,
    no_kk: data.no_kk,
    no_ktp: data.no_ktp,
    no_sim: data.no_sim,
    no_npwp: data.no_npwp,
    no_bpjs: data.no_bpjs,
    no_jamsostek: data.no_jamsostek,
    dapen: data.dapen,
    no_rekening_bank: data.no_rekening_bank,
    nama_rekening: data.nama_rekening,
    id_m_bank_group: data.id_m_bank_group,
    kawin_tidak: data.kawin_tidak,
    jumlah_anak: data.jumlah_anak,
    id_m_status_pajak: data.id_m_status_pajak,
    id_m_kota_poh: data.id_m_kota_poh,
    id_m_kota_poo: data.id_m_kota_poo,
    tempat_lahir: data.tempat_lahir,
    tgl_lahir: data.tgl_lahir ? moment(data.tgl_lahir, 'DD MMM YYYY').format('YYYY-MM-DD') : null,
    gender: data.gender,
    id_m_agama: data.id_m_agama,
    alamat: data.alamat,
    alamat_ktp: data.alamat_ktp,
    telepon: data.telepon,
    no_hp1: data.no_hp1,
    email1: data.email1,
    golongan_darah: (data.golongan_darah ?? '').toString(),
    pernikahan: data.pernikahan,
    tgl_nikah: data.tgl_nikah ? moment(data.tgl_nikah, 'DD MMM YYYY').format('YYYY-MM-DD') : null,
    nama_darurat: data.nama_darurat,
    hubungan_darurat: data.hubungan_darurat,
    alamat_darurat: data.alamat_darurat,
    telepon_darurat: data.telepon_darurat,
    no_baju: data.no_baju,
    no_celana: data.no_celana,
    no_sepatu: data.no_sepatu,

    id_m_jabatan: data.id_m_jabatan,
    id_m_jabatan_assign: data.id_m_jabatan_assign,
    id_m_kategori_jabatan: data.id_m_kategori_jabatan,
    id_m_level_karyawan: data.id_m_level_karyawan,
    id_m_golongan_karyawan: data.id_m_golongan_karyawan,
    id_m_sub_golongan_karyawan: data.id_m_sub_golongan_karyawan,
    id_m_company: data.id_m_company,
    id_m_cabang: data.id_m_cabang,
    id_m_cabang_costing: data.id_m_cabang_costing,
    id_m_divisi: data.id_m_divisi,
    id_m_departement: data.id_m_departement,
    id_m_sub_departement: data.id_m_sub_departement,
    id_m_section: data.id_m_section,
    id_m_jenis_karyawan: data.id_m_jenis_karyawan,
    id_unit: data.id_unit,
    id_m_karyawan_atasan_l: data.id_m_karyawan_atasan_l,
    id_m_karyawan_atasan_tl: data.id_m_karyawan_atasan_tl,
    pendidikan: data.pendidikan,
    jurusan: data.jurusan,
    lembaga_pendidikan: data.lembaga_pendidikan,
    id_m_kota_pendidikan: data.id_m_kota_pendidikan,
    status_pendidikan: data.status_pendidikan,
  };

  const columns = Object.keys(insert_data).join(', ');
  const placeholders = Object.keys(insert_data).map(() => '?').join(', ');
  const values = Object.values(insert_data);

  const sql = `INSERT INTO m_karyawan (${columns}) VALUES (${placeholders})`;
  const result = await queryAsync(sql, values);

  var debug = [];

  //UPDATE DETAIL INLINE susunan_keluarga
  var update_susunan_keluarga = `
    UPDATE m_karyawan_susunan_keluarga
    SET id_m_karyawan = ?
    WHERE created_by = ?
    AND is_active = 1
    AND (id_m_karyawan IS NULL OR id_m_karyawan = '')
  `;

  await queryAsync(update_susunan_keluarga, [result.insertId, userId]);
  console.log('update_susunan_keluarga: '+update_susunan_keluarga);
  debug.push({ query: update_susunan_keluarga, params: [result.insertId, userId] });

  //UPDATE DETAIL INLINE training
  var update_training = `
    UPDATE m_karyawan_training
    SET id_m_karyawan = ?
    WHERE created_by = ?
    AND is_active = 1
    AND (id_m_karyawan IS NULL OR id_m_karyawan = '')
  `;

  await queryAsync(update_training, [result.insertId, userId]);
  console.log('update_training: '+update_training);
  debug.push({ query: update_training, params: [result.insertId, userId] });
  
  //UPDATE DETAIL INLINE lisensi
  var update_lisensi = `
    UPDATE m_karyawan_lisensi
    SET id_m_karyawan = ?
    WHERE created_by = ?
    AND is_active = 1
    AND (id_m_karyawan IS NULL OR id_m_karyawan = '')
  `;

  await queryAsync(update_lisensi, [result.insertId, userId]);
  console.log('update_lisensi: '+update_lisensi);
  debug.push({ query: update_lisensi, params: [result.insertId, userId] });
  
  //UPDATE DETAIL INLINE pendidikan
  var update_pendidikan = `
    UPDATE m_karyawan_pendidikan
    SET id_m_karyawan = ?
    WHERE created_by = ?
    AND is_active = 1
    AND (id_m_karyawan IS NULL OR id_m_karyawan = '')
  `;

  await queryAsync(update_pendidikan, [result.insertId, userId]);
  console.log('update_pendidikan: '+update_pendidikan);
  debug.push({ query: update_pendidikan, params: [result.insertId, userId] });

  return { id: result.insertId, table: 'm_karyawan', debug: debug };
};

// Update data yang sudah ada
exports.updateData = async (id, data) => {
  const update_data = {
    start_at: data.start_at,
    
    no_karyawan: data.no_karyawan,
    nama_karyawan: data.nama_karyawan,
    id_m_status_karyawan: data.id_m_status_karyawan,
    id_m_roster_kerja: data.id_m_roster_kerja,
    tgl_group: data.tgl_group ? moment(data.tgl_group, 'DD MMM YYYY').format('YYYY-MM-DD') : null,
    tgl_masuk: data.tgl_masuk ? moment(data.tgl_masuk, 'DD MMM YYYY').format('YYYY-MM-DD') : null,
    tgl_awal_kontrak: data.tgl_awal_kontrak ? moment(data.tgl_awal_kontrak, 'DD MMM YYYY').format('YYYY-MM-DD') : null,
    tgl_akhir_kontrak: data.tgl_akhir_kontrak ? moment(data.tgl_akhir_kontrak, 'DD MMM YYYY').format('YYYY-MM-DD') : null,
    tgl_tetap: data.tgl_tetap ? moment(data.tgl_tetap, 'DD MMM YYYY').format('YYYY-MM-DD') : null,
    tgl_keluar: data.tgl_keluar ? moment(data.tgl_keluar, 'DD MMM YYYY').format('YYYY-MM-DD') : null,
    no_kk: data.no_kk,
    no_ktp: data.no_ktp,
    no_sim: data.no_sim,
    no_npwp: data.no_npwp,
    no_bpjs: data.no_bpjs,
    no_jamsostek: data.no_jamsostek,
    dapen: data.dapen,
    no_rekening_bank: data.no_rekening_bank,
    nama_rekening: data.nama_rekening,
    id_m_bank_group: data.id_m_bank_group,
    kawin_tidak: data.kawin_tidak,
    jumlah_anak: data.jumlah_anak,
    id_m_status_pajak: data.id_m_status_pajak,
    id_m_kota_poh: data.id_m_kota_poh,
    id_m_kota_poo: data.id_m_kota_poo,
    tempat_lahir: data.tempat_lahir,
    tgl_lahir: data.tgl_lahir ? moment(data.tgl_lahir, 'DD MMM YYYY').format('YYYY-MM-DD') : null,
    gender: data.gender,
    id_m_agama: data.id_m_agama,
    alamat: data.alamat,
    alamat_ktp: data.alamat_ktp,
    telepon: data.telepon,
    no_hp1: data.no_hp1,
    email1: data.email1,
    golongan_darah: (data.golongan_darah ?? '').toString(),
    pernikahan: data.pernikahan,
    tgl_nikah: data.tgl_nikah ? moment(data.tgl_nikah, 'DD MMM YYYY').format('YYYY-MM-DD') : null,
    nama_darurat: data.nama_darurat,
    hubungan_darurat: data.hubungan_darurat,
    alamat_darurat: data.alamat_darurat,
    telepon_darurat: data.telepon_darurat,
    no_baju: data.no_baju,
    no_celana: data.no_celana,
    no_sepatu: data.no_sepatu,

    id_m_jabatan: data.id_m_jabatan,
    id_m_jabatan_assign: data.id_m_jabatan_assign,
    id_m_kategori_jabatan: data.id_m_kategori_jabatan,
    id_m_level_karyawan: data.id_m_level_karyawan,
    id_m_golongan_karyawan: data.id_m_golongan_karyawan,
    id_m_sub_golongan_karyawan: data.id_m_sub_golongan_karyawan,
    id_m_company: data.id_m_company,
    id_m_cabang: data.id_m_cabang,
    id_m_cabang_costing: data.id_m_cabang_costing,
    id_m_divisi: data.id_m_divisi,
    id_m_departement: data.id_m_departement,
    id_m_sub_departement: data.id_m_sub_departement,
    id_m_section: data.id_m_section,
    id_m_jenis_karyawan: data.id_m_jenis_karyawan,
    id_unit: data.id_unit,
    id_m_karyawan_atasan_l: data.id_m_karyawan_atasan_l,
    id_m_karyawan_atasan_tl: data.id_m_karyawan_atasan_tl,
    pendidikan: data.pendidikan,
    jurusan: data.jurusan,
    lembaga_pendidikan: data.lembaga_pendidikan,
    id_m_kota_pendidikan: data.id_m_kota_pendidikan,
    status_pendidikan: data.status_pendidikan,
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