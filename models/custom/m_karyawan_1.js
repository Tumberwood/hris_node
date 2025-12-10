const db = require('../../utils/db');
const { getUserId } = require('../../utils/asyncContext');  // ambil id_users
const CodeGenerator = require('../../utils/generateCode');   // pastikan path benar
const moment = require('moment');
const fs = require("fs");
const path = require("path");
const pdf = require('html-pdf-node');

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
    sqlFixed = sqlFixed.replace(/values/i, 'OUTPUT INSERTED.kd_karyawan AS insertId VALUES');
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

  const rows = await queryAsync(`
    SELECT 
      a.* ,
      a.kd_karyawan as id,
      c.nama_company company,
      d.nama_cabang cabang,
      e.nama_departement departemen,
      f.nama_divisi divisi,
      b.nama_jabatan jabatan,
      g.nama_level_karyawan level,
      atasan_l.nama_karyawan atasan_l,
      atasan_tl.nama_karyawan atasan_tl
    FROM m_karyawan as a
    LEFT JOIN m_jabatan b ON b.kd_jabatan = a.kd_jabatan
    LEFT JOIN m_company c ON c.kd_company = a.kd_company
    LEFT JOIN m_cabang d ON d.kd_cabang = a.kd_cabang
    LEFT JOIN m_departement e ON e.kd_departement = a.kd_departement
    LEFT JOIN m_divisi f ON f.kd_divisi = a.kd_divisi
    LEFT JOIN m_level_karyawan g ON g.kd_level_karyawan = a.kd_level_karyawan

    LEFT JOIN m_karyawan atasan_l ON atasan_l.kd_karyawan = a.kd_karyawan_atasan_l
    LEFT JOIN m_karyawan atasan_tl ON atasan_tl.kd_karyawan = a.kd_karyawan_atasan_tl
    ${where}
    ORDER BY a.kd_karyawan ASC
  `);
  return { m_karyawan_1_table: rows };
};

// Ambil satu data untuk edit
exports.getDataById = async (id) => {
  const rows = await queryAsync('SELECT * FROM m_karyawan WHERE kd_karyawan = ?', [id]);
  return rows[0];
};

// Insert data baru dan generate kode otomatis
exports.insertData = async (data, userId) => {
  
  const row = await queryAsync(`
    SELECT 
      CAST(MAX(CAST(a.kd_karyawan AS BIGINT)) + 1 AS VARCHAR(50)) AS c_id
    FROM m_karyawan a
    `
  );
  
  const id_increment = row[0].c_id;
  
  const insert_data = {
    kd_karyawan: id_increment,
    created_by: userId,
    start_at: data.start_at,

    no_karyawan: data.no_karyawan,
    nama_karyawan: data.nama_karyawan,
    kd_status_karyawan: data.kd_status_karyawan,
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
    kd_bank_group: data.kd_bank_group,
    kawin_tidak: data.kawin_tidak,
    jumlah_anak: data.jumlah_anak,
    kd_status_pajak: data.kd_status_pajak,
    kd_kota_poh: data.kd_kota_poh,
    kd_kota_poo: data.kd_kota_poo,
    tempat_lahir: data.tempat_lahir,
    tgl_lahir: data.tgl_lahir ? moment(data.tgl_lahir, 'DD MMM YYYY').format('YYYY-MM-DD') : null,
    gender: data.gender,
    kd_agama: data.kd_agama,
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
    nama_pasangan: data.nama_pasangan,
    tgl_lahir_pasangan: data.tgl_lahir_pasangan ? moment(data.tgl_lahir_pasangan, 'DD MMM YYYY').format('YYYY-MM-DD') : null,
    keterangan_pasangan: data.keterangan_pasangan,
    nama_anak1: data.nama_anak1,
    gender_anak1: data.gender_anak1,
    tgl_lahir_anak1: data.tgl_lahir_anak1 ? moment(data.tgl_lahir_anak1, 'DD MMM YYYY').format('YYYY-MM-DD') : null,
    keterangan_anak1: data.keterangan_anak1,
    nama_anak2: data.nama_anak2,
    gender_anak2: data.gender_anak2,
    tgl_lahir_anak2: data.tgl_lahir_anak2 ? moment(data.tgl_lahir_anak2, 'DD MMM YYYY').format('YYYY-MM-DD') : null,
    keterangan_anak2: data.keterangan_anak2,
    nama_anak3: data.nama_anak3,
    gender_anak3: data.gender_anak3,
    tgl_lahir_anak3: data.tgl_lahir_anak3 ? moment(data.tgl_lahir_anak3, 'DD MMM YYYY').format('YYYY-MM-DD') : null,
    keterangan_anak3: data.keterangan_anak3,
    nama_anak4: data.nama_anak4,
    gender_anak4: data.gender_anak4,
    tgl_lahir_anak4: data.tgl_lahir_anak4 ? moment(data.tgl_lahir_anak4, 'DD MMM YYYY').format('YYYY-MM-DD') : null,
    keterangan_anak4: data.keterangan_anak4,
    nama_anak5: data.nama_anak5,
    gender_anak5: data.gender_anak5,
    tgl_lahir_anak5: data.tgl_lahir_anak5 ? moment(data.tgl_lahir_anak5, 'DD MMM YYYY').format('YYYY-MM-DD') : null,
    keterangan_anak5: data.keterangan_anak5,
    nama_bapak: data.nama_bapak,
    keterangan_bapak: data.keterangan_bapak,
    nama_ibu_kandung: data.nama_ibu_kandung,
    keterangan_ibu_kandung: data.keterangan_ibu_kandung,
    nama_saudara1: data.nama_saudara1,
    keterangan_saudara1: data.keterangan_saudara1,
    nama_saudara2: data.nama_saudara2,
    keterangan_saudara2: data.keterangan_saudara2,
    nama_saudara3: data.nama_saudara3,
    keterangan_saudara3: data.keterangan_saudara3,
    nama_saudara4: data.nama_saudara4,
    keterangan_saudara4: data.keterangan_saudara4,
    nama_saudara5: data.nama_saudara5,
    keterangan_saudara5: data.keterangan_saudara5,
    nama_bapak_mertua: data.nama_bapak_mertua,
    keterangan_bapak_mertua: data.keterangan_bapak_mertua,
    nama_ibu_mertua: data.nama_ibu_mertua,
    keterangan_ibu_mertua: data.keterangan_ibu_mertua,
    kd_jabatan: data.kd_jabatan,
    kd_jabatan_assign: data.kd_jabatan_assign,
    kd_kategori_jabatan: data.kd_kategori_jabatan,
    kd_level_karyawan: data.kd_level_karyawan,
    kd_golongan_karyawan: data.kd_golongan_karyawan,
    kd_sub_golongan_karyawan: data.kd_sub_golongan_karyawan,
    kd_company: data.kd_company,
    kd_cabang: data.kd_cabang,
    kd_cabang_costing: data.kd_cabang_costing,
    kd_divisi: data.kd_divisi,
    kd_departement: data.kd_departement,
    kd_sub_departement: data.kd_sub_departement,
    kd_section: data.kd_section,
    kd_jenis_karyawan: data.kd_jenis_karyawan,
    kd_unit: data.kd_unit,
    kd_karyawan_atasan_l: data.kd_karyawan_atasan_l,
    kd_karyawan_atasan_tl: data.kd_karyawan_atasan_tl,
    pendidikan: data.pendidikan,
    jurusan: data.jurusan,
    lembaga_pendidikan: data.lembaga_pendidikan,
    kd_kota_pendidikan: data.kd_kota_pendidikan,
    status_pendidikan: data.status_pendidikan,
    nama_training1: data.nama_training1,
    lembaga_training1: data.lembaga_training1,
    tgl_training1: data.tgl_training1 ? moment(data.tgl_training1, 'DD MMM YYYY').format('YYYY-MM-DD') : null,
    nama_training2: data.nama_training2,
    lembaga_training2: data.lembaga_training2,
    tgl_training2: data.tgl_training2 ? moment(data.tgl_training2, 'DD MMM YYYY').format('YYYY-MM-DD') : null,
    nama_training3: data.nama_training3,
    lembaga_training3: data.lembaga_training3,
    tgl_training3: data.tgl_training3 ? moment(data.tgl_training3, 'DD MMM YYYY').format('YYYY-MM-DD') : null,
    nama_training4: data.nama_training4,
    lembaga_training4: data.lembaga_training4,
    tgl_training4: data.tgl_training4 ? moment(data.tgl_training4, 'DD MMM YYYY').format('YYYY-MM-DD') : null,
    nama_training5: data.nama_training5,
    lembaga_training5: data.lembaga_training5,
    tgl_training5: data.tgl_training5 ? moment(data.tgl_training5, 'DD MMM YYYY').format('YYYY-MM-DD') : null,
    nama_lisensi1: data.nama_lisensi1,
    lembaga_lisensi1: data.lembaga_lisensi1,
    tgl_lisensi1: data.tgl_lisensi1 ? moment(data.tgl_lisensi1, 'DD MMM YYYY').format('YYYY-MM-DD') : null,
    nomor_lisensi1: data.nomor_lisensi1,
    nama_lisensi2: data.nama_lisensi2,
    lembaga_lisensi2: data.lembaga_lisensi2,
    tgl_lisensi2: data.tgl_lisensi2 ? moment(data.tgl_lisensi2, 'DD MMM YYYY').format('YYYY-MM-DD') : null,
    nomor_lisensi2: data.nomor_lisensi2,
    nama_lisensi3: data.nama_lisensi3,
    lembaga_lisensi3: data.lembaga_lisensi3,
    tgl_lisensi3: data.tgl_lisensi3 ? moment(data.tgl_lisensi3, 'DD MMM YYYY').format('YYYY-MM-DD') : null,
    nomor_lisensi3: data.nomor_lisensi3,
    nama_lisensi4: data.nama_lisensi4,
    lembaga_lisensi4: data.lembaga_lisensi4,
    tgl_lisensi4: data.tgl_lisensi4 ? moment(data.tgl_lisensi4, 'DD MMM YYYY').format('YYYY-MM-DD') : null,
    nomor_lisensi4: data.nomor_lisensi4,
    nama_lisensi5: data.nama_lisensi5,
    lembaga_lisensi5: data.lembaga_lisensi5,
    tgl_lisensi5: data.tgl_lisensi5 ? moment(data.tgl_lisensi5, 'DD MMM YYYY').format('YYYY-MM-DD') : null,
    nomor_lisensi5: data.nomor_lisensi5,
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
    
    no_karyawan: data.no_karyawan,
    nama_karyawan: data.nama_karyawan,
    kd_status_karyawan: data.kd_status_karyawan,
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
    kd_bank_group: data.kd_bank_group,
    kawin_tidak: data.kawin_tidak,
    jumlah_anak: data.jumlah_anak,
    kd_status_pajak: data.kd_status_pajak,
    kd_kota_poh: data.kd_kota_poh,
    kd_kota_poo: data.kd_kota_poo,
    tempat_lahir: data.tempat_lahir,
    tgl_lahir: data.tgl_lahir ? moment(data.tgl_lahir, 'DD MMM YYYY').format('YYYY-MM-DD') : null,
    gender: data.gender,
    kd_agama: data.kd_agama,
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
    nama_pasangan: data.nama_pasangan,
    tgl_lahir_pasangan: data.tgl_lahir_pasangan ? moment(data.tgl_lahir_pasangan, 'DD MMM YYYY').format('YYYY-MM-DD') : null,
    keterangan_pasangan: data.keterangan_pasangan,
    nama_anak1: data.nama_anak1,
    gender_anak1: data.gender_anak1,
    tgl_lahir_anak1: data.tgl_lahir_anak1 ? moment(data.tgl_lahir_anak1, 'DD MMM YYYY').format('YYYY-MM-DD') : null,
    keterangan_anak1: data.keterangan_anak1,
    nama_anak2: data.nama_anak2,
    gender_anak2: data.gender_anak2,
    tgl_lahir_anak2: data.tgl_lahir_anak2 ? moment(data.tgl_lahir_anak2, 'DD MMM YYYY').format('YYYY-MM-DD') : null,
    keterangan_anak2: data.keterangan_anak2,
    nama_anak3: data.nama_anak3,
    gender_anak3: data.gender_anak3,
    tgl_lahir_anak3: data.tgl_lahir_anak3 ? moment(data.tgl_lahir_anak3, 'DD MMM YYYY').format('YYYY-MM-DD') : null,
    keterangan_anak3: data.keterangan_anak3,
    nama_anak4: data.nama_anak4,
    gender_anak4: data.gender_anak4,
    tgl_lahir_anak4: data.tgl_lahir_anak4 ? moment(data.tgl_lahir_anak4, 'DD MMM YYYY').format('YYYY-MM-DD') : null,
    keterangan_anak4: data.keterangan_anak4,
    nama_anak5: data.nama_anak5,
    gender_anak5: data.gender_anak5,
    tgl_lahir_anak5: data.tgl_lahir_anak5 ? moment(data.tgl_lahir_anak5, 'DD MMM YYYY').format('YYYY-MM-DD') : null,
    keterangan_anak5: data.keterangan_anak5,
    nama_bapak: data.nama_bapak,
    keterangan_bapak: data.keterangan_bapak,
    nama_ibu_kandung: data.nama_ibu_kandung,
    keterangan_ibu_kandung: data.keterangan_ibu_kandung,
    nama_saudara1: data.nama_saudara1,
    keterangan_saudara1: data.keterangan_saudara1,
    nama_saudara2: data.nama_saudara2,
    keterangan_saudara2: data.keterangan_saudara2,
    nama_saudara3: data.nama_saudara3,
    keterangan_saudara3: data.keterangan_saudara3,
    nama_saudara4: data.nama_saudara4,
    keterangan_saudara4: data.keterangan_saudara4,
    nama_saudara5: data.nama_saudara5,
    keterangan_saudara5: data.keterangan_saudara5,
    nama_bapak_mertua: data.nama_bapak_mertua,
    keterangan_bapak_mertua: data.keterangan_bapak_mertua,
    nama_ibu_mertua: data.nama_ibu_mertua,
    keterangan_ibu_mertua: data.keterangan_ibu_mertua,
    kd_jabatan: data.kd_jabatan,
    kd_jabatan_assign: data.kd_jabatan_assign,
    kd_kategori_jabatan: data.kd_kategori_jabatan,
    kd_level_karyawan: data.kd_level_karyawan,
    kd_golongan_karyawan: data.kd_golongan_karyawan,
    kd_sub_golongan_karyawan: data.kd_sub_golongan_karyawan,
    kd_company: data.kd_company,
    kd_cabang: data.kd_cabang,
    kd_cabang_costing: data.kd_cabang_costing,
    kd_divisi: data.kd_divisi,
    kd_departement: data.kd_departement,
    kd_sub_departement: data.kd_sub_departement,
    kd_section: data.kd_section,
    kd_jenis_karyawan: data.kd_jenis_karyawan,
    kd_unit: data.kd_unit,
    kd_karyawan_atasan_l: data.kd_karyawan_atasan_l,
    kd_karyawan_atasan_tl: data.kd_karyawan_atasan_tl,
    pendidikan: data.pendidikan,
    jurusan: data.jurusan,
    lembaga_pendidikan: data.lembaga_pendidikan,
    kd_kota_pendidikan: data.kd_kota_pendidikan,
    status_pendidikan: data.status_pendidikan,
    nama_training1: data.nama_training1,
    lembaga_training1: data.lembaga_training1,
    tgl_training1: data.tgl_training1 ? moment(data.tgl_training1, 'DD MMM YYYY').format('YYYY-MM-DD') : null,
    nama_training2: data.nama_training2,
    lembaga_training2: data.lembaga_training2,
    tgl_training2: data.tgl_training2 ? moment(data.tgl_training2, 'DD MMM YYYY').format('YYYY-MM-DD') : null,
    nama_training3: data.nama_training3,
    lembaga_training3: data.lembaga_training3,
    tgl_training3: data.tgl_training3 ? moment(data.tgl_training3, 'DD MMM YYYY').format('YYYY-MM-DD') : null,
    nama_training4: data.nama_training4,
    lembaga_training4: data.lembaga_training4,
    tgl_training4: data.tgl_training4 ? moment(data.tgl_training4, 'DD MMM YYYY').format('YYYY-MM-DD') : null,
    nama_training5: data.nama_training5,
    lembaga_training5: data.lembaga_training5,
    tgl_training5: data.tgl_training5 ? moment(data.tgl_training5, 'DD MMM YYYY').format('YYYY-MM-DD') : null,
    nama_lisensi1: data.nama_lisensi1,
    lembaga_lisensi1: data.lembaga_lisensi1,
    tgl_lisensi1: data.tgl_lisensi1 ? moment(data.tgl_lisensi1, 'DD MMM YYYY').format('YYYY-MM-DD') : null,
    nomor_lisensi1: data.nomor_lisensi1,
    nama_lisensi2: data.nama_lisensi2,
    lembaga_lisensi2: data.lembaga_lisensi2,
    tgl_lisensi2: data.tgl_lisensi2 ? moment(data.tgl_lisensi2, 'DD MMM YYYY').format('YYYY-MM-DD') : null,
    nomor_lisensi2: data.nomor_lisensi2,
    nama_lisensi3: data.nama_lisensi3,
    lembaga_lisensi3: data.lembaga_lisensi3,
    tgl_lisensi3: data.tgl_lisensi3 ? moment(data.tgl_lisensi3, 'DD MMM YYYY').format('YYYY-MM-DD') : null,
    nomor_lisensi3: data.nomor_lisensi3,
    nama_lisensi4: data.nama_lisensi4,
    lembaga_lisensi4: data.lembaga_lisensi4,
    tgl_lisensi4: data.tgl_lisensi4 ? moment(data.tgl_lisensi4, 'DD MMM YYYY').format('YYYY-MM-DD') : null,
    nomor_lisensi4: data.nomor_lisensi4,
    nama_lisensi5: data.nama_lisensi5,
    lembaga_lisensi5: data.lembaga_lisensi5,
    tgl_lisensi5: data.tgl_lisensi5 ? moment(data.tgl_lisensi5, 'DD MMM YYYY').format('YYYY-MM-DD') : null,
    nomor_lisensi5: data.nomor_lisensi5,
  };

  const setClause = Object.keys(update_data).map(key => `${key} = ?`).join(', ');
  const values = [...Object.values(update_data), id];

  const sql = `UPDATE m_karyawan SET ${setClause} WHERE kd_karyawan = ?`;
  await queryAsync(sql, values);
  return { id, table: 'm_karyawan' };
};

// Hapus data permanen
exports.deleteData = async (id) => {
  await queryAsync('DELETE FROM m_karyawan WHERE kd_karyawan = ?', [id]);
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.nonaktifData = async (id) => {
  await queryAsync('UPDATE m_karyawan SET is_active = 0 WHERE kd_karyawan = ?', [id]);
  return { id, table: 'm_karyawan' };
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.aktifkanData = async (id) => {
  await queryAsync('UPDATE m_karyawan SET is_active = 1 WHERE kd_karyawan = ?', [id]);
};

// select2_m_karyawan
exports.select2_m_karyawan = async () => {
  const rows = await queryAsync(`
    SELECT 
      a.kd_karyawan as id,
      a.nama_karyawan nama
    FROM m_karyawan a
    WHERE a.is_active = 1
    ORDER BY a.nama_karyawan ASC
  `);
  return { select2_m_karyawan: rows };
};

//PRINT
exports.generatePDF = async (res, filter = {}) => {
  try {
    // Ambil data dari DB
    var rows = await queryAsync(
      ` SELECT
          a.*
        FROM m_karyawan a
        WHERE a.kd_karyawan = ?`,
      [filter.id]
    );

    if (!rows || rows.length === 0) {
      return res.status(404).send('Data tidak ditemukan');
    }

    var data = rows.recordset[0];

    // --- HTML template ---
    var html = `
      <!DOCTYPE html>
      <html lang="id">
      <head>
      <meta charset="UTF-8">
      <title>Data Karyawan</title>
      <style>
        body { font-family: Arial, sans-serif; font-size:14px; }
        .wrapper { width: 100%; padding: 20px; }
        .row { margin-bottom: 10px; }
        .label { font-weight: bold; display: inline-block; width: 150px; }
      </style>
      </head>
      <body>

      <div class="wrapper">
        <div class="row">
          <span class="label">No Karyawan:</span>
          <span>${data.no_karyawan}</span>
        </div>

        <div class="row">
          <span class="label">Nama Karyawan:</span>
          <span>${data.nama_karyawan}</span>
        </div>
      </div>

      </body>
      </html>
      `
    ;

    // --- generate PDF ---
    var file = { content: html };
    var options = { format: 'A4', printBackground: true };
    var buffer = await pdf.generatePdf(file, options);

    res.setHeader('Content-Type', 'application/pdf');
    res.send(buffer);

  } catch (err) {
    console.error('PDF Error:', err);
    res.status(500).send('Gagal generate PDF: ' + err.message);
  }
};