const db = require('../../utils/db');
const moment = require('moment');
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

// Ambil semua data aktif
exports.getData = async (data = {}) => {
  let where = '';
  if (data.is_active) {
    where = `WHERE a.is_active IN (${data.is_active})`;
  }

  const rows = await queryAsync(`
  SELECT 
    a.*,
    comp.nama company,
    cab.nama cabang,
    divisi.nama divisi,
    dep.nama departemen,
    jab.nama jabatan,
    lev.nama level,
    lokasi_kerja_m.nama lokasi_kerja,
    bagian_m.nama bagian,
    al.nama atasan_l,
    atl.nama atasan_tl
  FROM pegawai_m a
  LEFT JOIN company_m comp on comp.id = a.id_company_m
  LEFT JOIN cabang_m cab on cab.id = a.id_cabang_m
  LEFT JOIN divisi_m divisi on divisi.id = a.id_divisi_m
  LEFT JOIN departemen_m dep on dep.id = a.id_departemen_m
  LEFT JOIN jabatan_m jab on jab.id = a.id_jabatan_m
  LEFT JOIN level_m lev on lev.id = a.id_level_m
  LEFT JOIN lokasi_kerja_m on lokasi_kerja_m.id = a.id_lokasi_kerja_m
  LEFT JOIN bagian_m on bagian_m.id = a.id_bagian_m
  LEFT JOIN pegawai_m al on al.id = a.id_pegawai_m_atasan_l
  LEFT JOIN pegawai_m atl on atl.id = a.id_pegawai_m_atasan_tl
  ${where}
  ORDER BY a.id ASC
  `);
  return { pegawai_m_table: rows };
};

// Ambil satu data untuk edit
exports.getDataById = async (id) => {
  const rows = await queryAsync('SELECT * FROM pegawai_m WHERE id = ?', [id]);
  return rows[0];
};

// Insert data baru dan generate kode otomatis
exports.insertData = async (data, userId) => {
  var { start_at, id_company_m, id_cabang_m, id_jabatan_m, id_departemen_m, id_divisi_m, id_level_m, id_pegawai_m_atasan_l, id_pegawai_m_atasan_tl, no_ktp, kode, nama, keterangan } = data;
  console.log(userId);

  // 1. Insert data dulu
  const insert_data = {
    created_by: userId,
    start_at: start_at,
    id_ptkp_m: data.id_ptkp_m,
    no_ktp: data.no_ktp,
    id_company_m: data.id_company_m,
    id_cabang_m: data.id_cabang_m,
    id_divisi_m: data.id_divisi_m,
    id_departemen_m: data.id_departemen_m,
    id_jabatan_m: data.id_jabatan_m,
    id_level_m: data.id_level_m,
    id_lokasi_kerja_m: data.id_lokasi_kerja_m,
    id_bagian_m: data.id_bagian_m,
    id_pegawai_m_atasan_l: data.id_pegawai_m_atasan_l,
    id_pegawai_m_atasan_tl: data.id_pegawai_m_atasan_tl,
    id_kota_m_lahir: data.id_kota_m_lahir,
    id_kota_m_tinggal: data.id_kota_m_tinggal,
    id_kota_m_ktp: data.id_kota_m_ktp,
    id_kota_m_npwp: data.id_kota_m_npwp,
    id_bank_m: data.id_bank_m,
    kode: data.kode,
    nama: data.nama,
    keterangan: data.keterangan,
    alamat_ktp: data.alamat_ktp,
    gol_darah: data.gol_darah,
    gender: data.gender,
    warga_negara: data.warga_negara,
    berat_badan: data.berat_badan,
    tinggi_badan: data.tinggi_badan,
    suku: data.suku,
    pernikahan: data.pernikahan,
    agama: data.agama,
    pendidikan: data.pendidikan,
    no_hp: data.no_hp,
    no_whatsapp: data.no_whatsapp,
    facebook: data.facebook,
    twitter: data.twitter,
    instagram: data.instagram,
    sim_a: data.sim_a,
    sim_b: data.sim_b,
    sim_c: data.sim_c,
    no_kontak_perusahaan: data.no_kontak_perusahaan,
    no_kontak_darurat: data.no_kontak_darurat,
    email: data.email,
    alamat: data.alamat,
    alamat_npwp: data.alamat_npwp,
    no_npwp: data.no_npwp,
    no_kk: data.no_kk,
    asal_sekolah: data.asal_sekolah,
    jurusan_sekolah: data.jurusan_sekolah,
    no_rekening: data.no_rekening,
    nama_rekening: data.nama_rekening,
    interview1: data.interview1,
    interview2: data.interview2,
    interview3: data.interview3,
    interview4: data.interview4,
    interview5: data.interview5,
    interview6: data.interview6,
    interview7: data.interview7,
    interview8: data.interview8,
    interview9: data.interview9,
    ukuran_sepatu: data.ukuran_sepatu,
    ukuran_seragam: data.ukuran_seragam,
    ukuran_celana: data.ukuran_celana,
    tanggal_lahir: moment(data.tanggal_lahir, 'DD MMM YYYY').format('YYYY-MM-DD'),
  };

  const result = await queryAsync(`INSERT INTO pegawai_m SET ?`, [insert_data]);
  const insertId = result.insertId;
  
  // 2. Generate kode otomatis setelah insert
  try {
    const generator = new CodeGenerator('pegawai_m'); // cukup nama tabel
    await generator.generate(insertId, { state: 1 }); // state 1 itu untuk generate kode | state 0 tidak generate kode atau bisa hapus saja coding generate codenya
  } catch (err) {
    console.error('Generate kode gagal:', err);
  }

  return { id: result.insertId, table: 'pegawai_m' };
};

// Update data yang sudah ada
exports.updateData = async (id, data) => {
  var { start_at, id_company_m, id_cabang_m, id_jabatan_m, id_departemen_m, id_divisi_m, id_level_m, id_pegawai_m_atasan_l, id_pegawai_m_atasan_tl, no_ktp, kode, nama, keterangan } = data;

  // 1. update data dulu
  const update_data = {
    start_at: start_at,
    id_ptkp_m: data.id_ptkp_m,
    no_ktp: data.no_ktp,
    id_company_m: data.id_company_m,
    id_cabang_m: data.id_cabang_m,
    id_divisi_m: data.id_divisi_m,
    id_departemen_m: data.id_departemen_m,
    id_jabatan_m: data.id_jabatan_m,
    id_level_m: data.id_level_m,
    id_lokasi_kerja_m: data.id_lokasi_kerja_m,
    id_bagian_m: data.id_bagian_m,
    id_pegawai_m_atasan_l: data.id_pegawai_m_atasan_l,
    id_pegawai_m_atasan_tl: data.id_pegawai_m_atasan_tl,
    id_kota_m_lahir: data.id_kota_m_lahir,
    id_kota_m_tinggal: data.id_kota_m_tinggal,
    id_kota_m_ktp: data.id_kota_m_ktp,
    id_kota_m_npwp: data.id_kota_m_npwp,
    id_bank_m: data.id_bank_m,
    kode: data.kode,
    nama: data.nama,
    keterangan: data.keterangan,
    alamat_ktp: data.alamat_ktp,
    gol_darah: data.gol_darah,
    gender: data.gender,
    warga_negara: data.warga_negara,
    berat_badan: data.berat_badan,
    tinggi_badan: data.tinggi_badan,
    suku: data.suku,
    pernikahan: data.pernikahan,
    agama: data.agama,
    pendidikan: data.pendidikan,
    no_hp: data.no_hp,
    no_whatsapp: data.no_whatsapp,
    facebook: data.facebook,
    twitter: data.twitter,
    instagram: data.instagram,
    sim_a: data.sim_a,
    sim_b: data.sim_b,
    sim_c: data.sim_c,
    no_kontak_perusahaan: data.no_kontak_perusahaan,
    no_kontak_darurat: data.no_kontak_darurat,
    email: data.email,
    alamat: data.alamat,
    alamat_npwp: data.alamat_npwp,
    no_npwp: data.no_npwp,
    no_kk: data.no_kk,
    asal_sekolah: data.asal_sekolah,
    jurusan_sekolah: data.jurusan_sekolah,
    no_rekening: data.no_rekening,
    nama_rekening: data.nama_rekening,
    interview1: data.interview1,
    interview2: data.interview2,
    interview3: data.interview3,
    interview4: data.interview4,
    interview5: data.interview5,
    interview6: data.interview6,
    interview7: data.interview7,
    interview8: data.interview8,
    interview9: data.interview9,
    ukuran_sepatu: data.ukuran_sepatu,
    ukuran_seragam: data.ukuran_seragam,
    ukuran_celana: data.ukuran_celana,
    tanggal_lahir: moment(data.tanggal_lahir, 'DD MMM YYYY').format('YYYY-MM-DD'),
  };

  // Jalankan query update dengan prepared statement SET ?
  const sql = `UPDATE pegawai_m SET ? WHERE id = ?`;
  await queryAsync(sql, [update_data, id]);
  return { id, table: 'pegawai_m' };
};

// Hapus data permanen
exports.deleteData = async (id) => {
  await queryAsync('DELETE FROM pegawai_m WHERE id = ?', [id]);
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.nonaktifData = async (id) => {
  await queryAsync('UPDATE pegawai_m SET is_active = 0 WHERE id = ?', [id]);
  return { id, table: 'pegawai_m' };
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.aktifkanData = async (id) => {
  await queryAsync('UPDATE pegawai_m SET is_active = 1 WHERE id = ?', [id]);
};


//SELECT2

// select2_pegawai_m
exports.select2_pegawai_m = async () => {
  const rows = await queryAsync(`
    SELECT 
      a.id,
      a.nama,
      a.kode
    FROM pegawai_m a
    WHERE a.is_active = 1
    ORDER BY a.id ASC
  `);
  return { select2_pegawai_m: rows };
};