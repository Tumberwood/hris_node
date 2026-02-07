const db = require('../../utils/db');
const { getUserId } = require('../../utils/asyncContext');  // ambil id_users
const CodeGenerator = require('../../utils/generateCode');   // pastikan path benar
const moment = require('moment');
const xlsx = require("xlsx");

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
    ${where} AND a.is_karyawan IS NULL
    ORDER BY a.kd_karyawan ASC
  `);
  return { upload_kandidat_table: rows };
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
    SET kd_karyawan = ?
    WHERE created_by = ?
    AND is_active = 1
    AND (kd_karyawan IS NULL OR kd_karyawan = '')
  `;

  await queryAsync(update_susunan_keluarga, [id_increment, userId]);
  console.log('update_susunan_keluarga: '+update_susunan_keluarga);
  debug.push({ query: update_susunan_keluarga, params: [id_increment, userId] });

  //UPDATE DETAIL INLINE training
  var update_training = `
    UPDATE m_karyawan_training
    SET kd_karyawan = ?
    WHERE created_by = ?
    AND is_active = 1
    AND (kd_karyawan IS NULL OR kd_karyawan = '')
  `;

  await queryAsync(update_training, [id_increment, userId]);
  console.log('update_training: '+update_training);
  debug.push({ query: update_training, params: [id_increment, userId] });
  
  //UPDATE DETAIL INLINE lisensi
  var update_lisensi = `
    UPDATE m_karyawan_lisensi
    SET kd_karyawan = ?
    WHERE created_by = ?
    AND is_active = 1
    AND (kd_karyawan IS NULL OR kd_karyawan = '')
  `;

  await queryAsync(update_lisensi, [id_increment, userId]);
  console.log('update_lisensi: '+update_lisensi);
  debug.push({ query: update_lisensi, params: [id_increment, userId] });
  
  //UPDATE DETAIL INLINE pendidikan
  var update_pendidikan = `
    UPDATE m_karyawan_pendidikan
    SET kd_karyawan = ?
    WHERE created_by = ?
    AND is_active = 1
    AND (kd_karyawan IS NULL OR kd_karyawan = '')
  `;

  await queryAsync(update_pendidikan, [id_increment, userId]);
  console.log('update_pendidikan: '+update_pendidikan);
  debug.push({ query: update_pendidikan, params: [id_increment, userId] });

  return { id: result.insertId, table: 'm_karyawan', debug: debug };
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

// select2_m_kandidat
// data-url="/api/data/upload_kandidat/select2_m_kandidat"
exports.select2_m_kandidat = async (data = {}) => {

  const search = (data.search || '').trim();
  const selectedId = data.id || null;

  const page = Number(data.page) || 1;
  const limit = 20;
  const offset = (page - 1) * limit;

  const rows = await db.query(`

      SELECT 
        kd_karyawan as id,
        CONCAT(nama_karyawan, ' - ', no_karyawan) AS nama
      FROM m_karyawan
      WHERE
        (
          (is_active = 1 AND is_karyawan IS NULL)
          OR kd_karyawan = ?
        )
        AND (
          nama_karyawan LIKE '%' + ? + '%'
          OR no_karyawan LIKE '%' + ? + '%'
          OR kd_karyawan = ?
        )

      ORDER BY nama_karyawan ASC
      OFFSET ? ROWS
      FETCH NEXT ? ROWS ONLY

  `, [
      selectedId,
      search,
      search,
      search,
      offset,
      limit
  ]);

  return { select2_m_kandidat: rows };
};

// konversi Excel date (number) atau string ke MySQL YYYY-MM-DD
function parseExcelDate(value) {
  if (!value) return null;

  if (typeof value === 'number') {
    // Excel serial date simple: pakai epoch 25569 + milidetik
    const date = new Date((value - 25569) * 86400 * 1000);
    return moment(date).format('YYYY-MM-DD');
  }

  if (typeof value === 'string') {
    const m = moment(value, ['DD/MM/YYYY','DD MMM YYYY','YYYY-MM-DD'], true);
    if (m.isValid()) return m.format('YYYY-MM-DD');
  }

  return null;
}

exports.importExcel = async ({ file, userId }) => {
  if (!file) return { success: false, error: "File tidak ditemukan" };

  try {
    var buffer = Buffer.from(file, "base64");
    var workbook = xlsx.read(buffer, { type: "buffer" });
    var sheet = workbook.Sheets[workbook.SheetNames[0]];
    var rows = xlsx.utils.sheet_to_json(sheet, { defval: null });

    let inserted = 0;
    let skippedKK = [];

    // sub_golongan_karyawan
    var users = await queryAsync(`
      SELECT 
        username
      FROM users
      WHERE id = '${userId}'
    `);

    for (var row of rows) {
      if (!row['NAMA']) continue; // skip jika row kosong

      // ===============================
      // CEK DUPLIKASI KK (is_active = 1)
      // ===============================
      if (row['NIK']) {
        const cekKK = await queryAsync(`
          SELECT TOP 1 kd_karyawan, nama_karyawan
          FROM m_karyawan
          WHERE no_karyawan = '${row['NIK']}'
            AND is_active = 1
        `);

        if (cekKK.length > 0) {

          skippedKK.push({
            no_ktp: row['NIK'],
            nama_excel: row['NAMA'],
            konflik_dengan: cekKK[0].nama_karyawan,
          });

          continue; // ⛔ skip row ini
        }
      }
          
      var last_id = await queryAsync(`
        SELECT 
          CAST(MAX(CAST(a.kd_karyawan AS BIGINT)) + 1 AS VARCHAR(50)) AS c_id
        FROM m_karyawan a
        `
      );
      
      var kd_karyawan = last_id[0].c_id;
          
      // STATUS KARYAWAN
      var status_karyawan = await queryAsync(`
        SELECT 
          COALESCE(kd_status_karyawan, 0) AS id
        FROM m_status_karyawan
        WHERE nama_status_karyawan = '${row['Status Karyawan']}'
      `);

      var kd_status_karyawan = status_karyawan[0]?.id ?? 0;
          
          
      // STATUS KARYAWAN
      var roster_kerja = await queryAsync(`
        SELECT 
          COALESCE(kd_roster_kerja, 0) AS id
        FROM m_roster_kerja
        WHERE nama_roster_kerja = '${row['Roster Cuti Lapangan']}'
      `);

      var kd_roster_kerja = roster_kerja[0]?.id ?? 0;
          
      // bank_group
      var bank_group = await queryAsync(`
        SELECT 
          COALESCE(CAST(kd_bank_group AS VARCHAR(50)), '0') AS id
        FROM m_bank_group
        WHERE nama_bank_group = '${row['NAMA BANK']}'
      `);

      var kd_bank_group = bank_group[0]?.id ?? 0;
          
      // status_pajak
      var status_pajak = await queryAsync(`
        SELECT 
          COALESCE(CAST(kd_status_pajak AS VARCHAR(50)), '0') AS id
        FROM m_status_pajak
        WHERE nama_status_pajak = '${row['STATUS PAJAK']}'
      `);

      var kd_status_pajak = status_pajak[0]?.id ?? 0;
          
      // kd_kota_poh
      var kota_poh = await queryAsync(`
        SELECT 
          COALESCE(CAST(kd_kota AS VARCHAR(50)), '0') AS id
        FROM m_kota
        WHERE nama_kota = '${row['POH']}'
      `);

      var kd_kota_poh = kota_poh[0]?.id ?? 0;
          
      // kd_kota_poo
      var kota_poo = await queryAsync(`
        SELECT 
          COALESCE(CAST(kd_kota AS VARCHAR(50)), '0') AS id
        FROM m_kota
        WHERE nama_kota = '${row['POO']}'
      `);

      var kd_kota_poo = kota_poo[0]?.id ?? 0;

      // agama
      var agama = await queryAsync(`
        SELECT 
          COALESCE(CAST(kd_agama AS VARCHAR(50)), '0') AS id
        FROM m_agama
        WHERE nama_agama = '${row['AGAMA']}'
      `);

      var kd_agama = agama[0]?.id ?? 0;

      // jabatan
      var jabatan = await queryAsync(`
        SELECT 
          COALESCE(CAST(kd_jabatan AS VARCHAR(50)), '0') AS id
        FROM m_jabatan
        WHERE nama_jabatan = '${row['POSISI']}'
      `);

      var kd_jabatan = jabatan[0]?.id ?? 0;

      // jabatan
      var jabatan_assign = await queryAsync(`
        SELECT 
          COALESCE(CAST(kd_jabatan AS VARCHAR(50)), '0') AS id
        FROM m_jabatan
        WHERE nama_jabatan = '${row['ASSIGN']}'
      `);

      var kd_jabatan_assign = jabatan_assign[0]?.id ?? 0;

      // kategori_jabatan
      var kategori_jabatan = await queryAsync(`
        SELECT 
          COALESCE(CAST(kd_kategori_jabatan AS VARCHAR(50)), '0') AS id
        FROM m_kategori_jabatan
        WHERE nama_kategori_jabatan = '${row['KATEGORI']}'
      `);

      var kd_kategori_jabatan = kategori_jabatan[0]?.id ?? 0;

      // level_karyawan
      var level_karyawan = await queryAsync(`
        SELECT 
          COALESCE(CAST(kd_level_karyawan AS VARCHAR(50)), '0') AS id
        FROM m_level_karyawan
        WHERE nama_level_karyawan = '${row['Rank']}'
      `);

      var kd_level_karyawan = level_karyawan[0]?.id ?? 0;

      // golongan_karyawan
      var golongan_karyawan = await queryAsync(`
        SELECT 
          COALESCE(CAST(kd_golongan_karyawan AS VARCHAR(50)), '0') AS id
        FROM m_golongan_karyawan
        WHERE nama_golongan_karyawan = '${row['Golongan']}'
      `);

      var kd_golongan_karyawan = golongan_karyawan[0]?.id ?? 0;

      // sub_golongan_karyawan
      var sub_golongan_karyawan = await queryAsync(`
        SELECT 
          COALESCE(CAST(kd_sub_golongan_karyawan AS VARCHAR(50)), '0') AS id
        FROM m_sub_golongan_karyawan
        WHERE nama_sub_golongan_karyawan = '${row['Sub Golongan']}'
      `);

      var kd_sub_golongan_karyawan = sub_golongan_karyawan[0]?.id ?? 0;

      // company
      var company = await queryAsync(`
        SELECT 
          COALESCE(CAST(kd_company AS VARCHAR(50)), '0') AS id
        FROM m_company
        WHERE nama_company = '${row['Company']}'
      `);

      var kd_company = company[0]?.id ?? 0;

      // cabang
      var cabang = await queryAsync(`
        SELECT 
          COALESCE(CAST(kd_cabang AS VARCHAR(50)), '0') AS id
        FROM m_cabang
        WHERE nama_cabang = '${row['Cabang']}'
      `);

      var kd_cabang = cabang[0]?.id ?? 0;

      // cabang_costing
      var cabang_costing = await queryAsync(`
        SELECT 
          COALESCE(CAST(kd_cabang AS VARCHAR(50)), '0') AS id
        FROM m_cabang
        WHERE nama_cabang = '${row['Lokasi Costing']}'
      `);

      var kd_cabang_costing = cabang_costing[0]?.id ?? 0;

      // divisi
      var divisi = await queryAsync(`
        SELECT 
          COALESCE(CAST(kd_divisi AS VARCHAR(50)), '0') AS id
        FROM m_divisi
        WHERE nama_divisi = '${row['Divisi']}'
      `);

      var kd_divisi = divisi[0]?.id ?? 0;

      // departement
      var departement = await queryAsync(`
        SELECT 
          COALESCE(CAST(kd_departement AS VARCHAR(50)), '0') AS id
        FROM m_departement
        WHERE nama_departement = '${row['Departemen']}'
      `);

      var kd_departement = departement[0]?.id ?? 0;

      // sub_departement
      var sub_departement = await queryAsync(`
        SELECT 
          COALESCE(CAST(kd_sub_departement AS VARCHAR(50)), '0') AS id
        FROM m_sub_departement
        WHERE nama_sub_departement = '${row['Sub Departemen']}'
      `);

      var kd_sub_departement = sub_departement[0]?.id ?? 0;

      // section
      var section = await queryAsync(`
        SELECT 
          COALESCE(CAST(kd_section AS VARCHAR(50)), '0') AS id
        FROM m_section
        WHERE nama_section = '${row['Section']}'
      `);

      var kd_section = section[0]?.id ?? 0;

      // jenis_karyawan
      var jenis_karyawan = await queryAsync(`
        SELECT 
          COALESCE(CAST(kd_jenis_karyawan AS VARCHAR(50)), '0') AS id
        FROM m_jenis_karyawan
        WHERE nama_jenis_karyawan = '${row['Jenis Karyawan']}'
      `);

      var kd_jenis_karyawan = jenis_karyawan[0]?.id ?? 0;

      // unit_dibawa
      var unit_dibawa = await queryAsync(`
        SELECT 
          COALESCE(CAST(kd_unit_dibawa AS VARCHAR(50)), '0') AS id
        FROM m_unit_dibawa
        WHERE nama_unit_dibawa = '${row['UNIT YANG DIBAWA']}'
      `);

      var kd_unit = unit_dibawa[0]?.id ?? 0;

      // atasan_l
      var atasan_l = await queryAsync(`
        SELECT 
          COALESCE(CAST(kd_karyawan AS VARCHAR(50)), '0') AS id
        FROM m_karyawan
        WHERE nama_karyawan = '${row['Atasan Langsung']}'
      `);

      var kd_karyawan_atasan_l = atasan_l[0]?.id ?? 0;

      // atasan_tl
      var atasan_tl = await queryAsync(`
        SELECT 
          COALESCE(CAST(kd_karyawan AS VARCHAR(50)), '0') AS id
        FROM m_karyawan
        WHERE nama_karyawan = '${row['Atasan Tidak Langsung']}'
      `);

      var kd_karyawan_atasan_tl = atasan_tl[0]?.id ?? 0;

      // mapping kolom Excel / form ke DB
      var insert_data = {
        created_by: userId,
        kd_karyawan: kd_karyawan,
        
        //DATA INTI
        no_karyawan: row['NIK'] ?? null,
        nama_karyawan: row['NAMA'] ?? null,
        kd_status_karyawan: kd_status_karyawan || '0',
        kd_roster_kerja: kd_roster_kerja || '0',
        tgl_group: parseExcelDate(row['Tanggal Group']),
        tgl_masuk: parseExcelDate(row['Tanggal Masuk']),
        tgl_awal_kontrak: parseExcelDate(row['Tanggal Awal Kontrak']),
        tgl_akhir_kontrak: parseExcelDate(row['Tanggal Akhir Kontrak']),
        tgl_tetap: parseExcelDate(row['Tanggal Tetap']),
        tgl_keluar: parseExcelDate(row['Tanggal Keluar']),
        no_kk: row['KK'] ?? null,
        no_ktp: row['KTP'] ?? null,
        no_sim: row['SIM'] ?? null,
        no_npwp: row['NPWP'] ?? null,
        no_bpjs: row['BPJS KES'] ?? null,
        no_jamsostek: row['BPJS TK'] ?? null,
        dapen: row['DAPEN'] ?? null,
        no_rekening_bank: row['NOMOR REKENING'] ?? null,
        nama_rekening: row['NAMA REKENING'] ?? null,
        kd_bank_group: kd_bank_group,
        kawin_tidak: row['KAWIN / TIDAK KAWIN'] ?? '',
        jumlah_anak: row['JUMLAH ANAK'] ?? '0',
        kd_status_pajak: kd_status_pajak,
        kd_kota_poh: kd_kota_poh,
        kd_kota_poo: kd_kota_poo,

        //PRIBADI
        tempat_lahir: row['TEMPAT LAHIR'] ?? null,
        tgl_lahir: parseExcelDate(row['TANGGAL LAHIR']),
        gender: row['JENIS KELAMIN'] ?? '',
        kd_agama: kd_agama,
        alamat: row['ALAMAT DOMISILI'] ?? null,
        alamat_ktp: row['ALAMAT KTP'] ?? null,
        telepon: row['NOMOR TELEPON'] ?? null,
        no_hp1: row['NOMOR HANDPHONE'] ?? null,
        email1: row['EMAIL'] ?? null,
        golongan_darah: row['GOL DARAH'] ?? '',
        pernikahan: row['STATUS PERNIKAHAN'] ?? '',
        tgl_nikah: parseExcelDate(row['TANGGAL MENIKAH/CERAI']),
        nama_darurat: row['NAMA KONTAK DARURAT'] ?? null,
        hubungan_darurat: row['JENIS HUBUNGAN KONTAK DARURAT'] ?? '',
        alamat_darurat: row['ALAMAT DARURAT'] ?? null,
        telepon_darurat: row['NOMOR TELEPON DARURAT'] ?? null,
        no_baju: row['UKURAN BAJU'] ?? '',
        no_celana: row['UKURAN CELANA'] ?? null,
        no_sepatu: row['UKURAN SEPATU'] ?? null,

        //ORGANISASI
        kd_jabatan: kd_jabatan,
        kd_jabatan_assign: kd_jabatan_assign,
        kd_kategori_jabatan: kd_kategori_jabatan,
        kd_level_karyawan: kd_level_karyawan,
        kd_golongan_karyawan: kd_golongan_karyawan,
        kd_sub_golongan_karyawan: kd_sub_golongan_karyawan,
        kd_company: kd_company,
        kd_cabang: kd_cabang,
        kd_cabang_costing: kd_cabang_costing,
        kd_divisi: kd_divisi,
        kd_departement: kd_departement,
        kd_sub_departement: kd_sub_departement,
        kd_section: kd_section,
        kd_jenis_karyawan: kd_jenis_karyawan,
        kd_unit: kd_unit,
        kd_karyawan_atasan_l: kd_karyawan_atasan_l,
        kd_karyawan_atasan_tl: kd_karyawan_atasan_tl,
      };

      // bikin format dinamis INSERT
      var columns = Object.keys(insert_data).join(', ');
      var placeholders = Object.keys(insert_data).map(() => '?').join(', ');
      var values = Object.values(insert_data);

      // SQL Server insert (auto OUTPUT id)
      var sql = `INSERT INTO m_karyawan (${columns}) OUTPUT INSERTED.kd_karyawan VALUES (${placeholders})`;
      await queryAsync(sql, values);

      // ==================================
      // ACTIVITY LOG UPLOAD KARYAWAN
      // ==================================
      const jsonData = JSON.stringify({
        source: 'IMPORT_EXCEL',
        row_excel: inserted + 1,
        data_excel: row,
        data_insert: insert_data
      });

      const startOn = moment().utcOffset(7).format('YYYY-MM-DD HH:mm:ss');
      const finishOn = startOn;
      const durasiDetik = 0;

      const sql_log = `
      BEGIN TRY
        INSERT INTO activity_log
        (
          id_transaksi,
          kode,
          nama,
          keterangan,
          created_by,
          username,
          start_on,
          finish_on,
          created_on,
          durasi_detik
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      END TRY
      BEGIN CATCH
        -- DIABAIKAN: log tidak boleh menggagalkan import
      END CATCH
      `;

      const params_log = [
        kd_karyawan,      // id_transaksi
        'UPLOAD',         // kode
        'm_karyawan',     // nama
        jsonData,         // keterangan
        userId,           // created_by
        users.username,
        startOn,
        finishOn,
        finishOn,
        durasiDetik
      ];

      await queryAsync(sql_log, params_log);

      inserted++;
    }

    return {
      success: true,
      inserted,
      skipped_kk_count: skippedKK.length,
      skipped_kk: skippedKK
    };


  } catch (err) {
    console.error("❌ ERROR Import:", err);
    return { success: false, error: err.message || err };
  }
};

exports.importKeluarga = async ({ file, userId }) => {
  if (!file) return { success: false, error: "File tidak ditemukan" };

  try {
    // Konversi base64 ke buffer
    const buffer = Buffer.from(file, "base64");
    const workbook = xlsx.read(buffer, { type: "buffer" });

    // Ambil sheet pertama
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    const rows = xlsx.utils.sheet_to_json(sheet, { defval: null });

    if (rows.length === 0) {
      return { success: false, error: "File kosong" };
    }

    // Validasi kolom header (harus ada 'hubungan' dan 'ktp')
    const headers = Object.keys(rows[0]).map(h => h.toLowerCase());
    if (!headers.includes("hubungan") || !headers.includes("nik")) {
      return { 
        success: false, 
        error: "Template Excel salah. Kolom 'hubungan' dan 'nik' tidak ditemukan." 
      };
    }

    let inserted = 0;
    let skipped = [];

    for (let row of rows) {
      // Skip row kosong
      if (!row["hubungan"] && !row["nama"] && !row["nik"]) continue;

      // Cari kd_karyawan dari nomor KTP
      const karyawan = await queryAsync(
        `SELECT kd_karyawan FROM m_karyawan WHERE no_karyawan = '${row["nik"]}'`
      );

      if (!karyawan.length) {
        skipped.push({
          ktp: row["nik"],
          nama_excel: row["nama"] || "",
          alasan: "KTP tidak ditemukan"
        });
        continue;
      }

      const kd_karyawan = karyawan[0].kd_karyawan;

      // Ambil id_increment
      const lastRow = await queryAsync(`
        SELECT CAST(MAX(CAST(kd_karyawan_susunan_keluarga AS BIGINT)) + 1 AS VARCHAR(50)) AS c_id
        FROM m_karyawan_susunan_keluarga
      `);
      const id_increment = lastRow[0].c_id || "1";

      // Build data insert
      const insert_data = {
        kd_karyawan_susunan_keluarga: id_increment,
        created_by: userId,
        start_at: moment().format("YYYY-MM-DD"),
        kd_karyawan: kd_karyawan,
        pendidikan: row["pendidikan"] || null,
        nama: row["nama"] || null,
        hubungan: row["hubungan"] || null,
        gender: row["jenis kelamin"] || null,
        pekerjaan: row["pekerjaan"] || null,
        tgl_lahir: parseExcelDate(row['tanggal lahir']),
      };

      // Cek duplikat: kd_karyawan + hubungan + nama
      const exists = await queryAsync(
        `SELECT 1 FROM m_karyawan_susunan_keluarga WHERE kd_karyawan = ? AND hubungan = ? AND nama = ?`,
        [insert_data.kd_karyawan, insert_data.hubungan, insert_data.nama]
      );

      if (exists.length) {
        skipped.push({
          ktp: row["nik"],
          title: insert_data.nama,
          alasan: "Data sudah ada"
        });
        continue;
      }

      // Insert data
      const columns = Object.keys(insert_data).join(", ");
      const placeholders = Object.keys(insert_data).map(() => "?").join(", ");
      const values = Object.values(insert_data);
      const sql = `INSERT INTO m_karyawan_susunan_keluarga (${columns}) VALUES (${placeholders})`;
      await queryAsync(sql, values);

      inserted++;
    }

    return {
      success: true,
      inserted,
      skipped_count: skipped.length,
      skipped: skipped
    };

  } catch (err) {
    console.error("❌ ERROR Import:", err);
    return { success: false, error: err.message || err };
  }
};

exports.importPendidikan = async ({ file, userId }) => {
  if (!file) return { success: false, error: "File tidak ditemukan" };

  try {
    const buffer = Buffer.from(file, "base64");
    const workbook = xlsx.read(buffer, { type: "buffer" });
    const sheet = workbook.Sheets[workbook.SheetNames[0]];

    // ================= VALIDASI TEMPLATE (POSISI KOLOM) =================

    // Ambil nilai header langsung dari cell
    const headerA1 = (sheet["A1"]?.v || "").toString().toLowerCase().trim();
    const headerB1 = (sheet["B1"]?.v || "").toString().toLowerCase().trim();

    // Validasi posisi kolom
    if (headerA1 !== "nik" || headerB1 !== "pendidikan") {
      return {
        success: false,
        error: "Template Excel salah. Kolom A harus 'nik' dan kolom B harus 'pendidikan'."
      };
    }

    // ================= END VALIDASI =================

    const rows = xlsx.utils.sheet_to_json(sheet, { defval: null });

    if (!rows.length) {
      return { success: false, error: "File kosong" };
    }

    // Validasi header
    const headers = Object.keys(rows[0]).map(h => h.toLowerCase());
    const requiredHeaders = [
      "nik",
      "pendidikan",
      "lembaga",
      "kota",
      "tahun awal",
      "tahun akhir"
    ];

    for (const h of requiredHeaders) {
      if (!headers.includes(h)) {
        return {
          success: false,
          error: `File Excel tidak valid. Kolom '${h}' tidak ditemukan.`
        };
      }
    }

    let inserted = 0;
    let skipped = [];

    for (const row of rows) {
      if (!row["nik"] && !row["pendidikan"] && !row["lembaga"]) continue;

      // Cari kd_karyawan dari KTP
      const karyawan = await queryAsync(
        `SELECT kd_karyawan FROM m_karyawan WHERE no_karyawan = '${row["nik"]}'`
      );

      if (!karyawan.length) {
        skipped.push({
          ktp: row["nik"],
          alasan: "KTP tidak ditemukan"
        });
        continue;
      }

      const kd_karyawan = karyawan[0].kd_karyawan;

      // Ambil ID increment
      const lastRow = await queryAsync(`
        SELECT CAST(MAX(CAST(kd_karyawan_pendidikan AS BIGINT)) + 1 AS VARCHAR(50)) AS c_id
        FROM m_karyawan_pendidikan
      `);

      const id_increment = lastRow[0].c_id || "1";

      // Optional: cari kd_kota_sekolah dari nama kota
      let kd_kota_sekolah = null;
      if (row["kota"]) {
        const kota = await queryAsync(
          `SELECT kd_kota FROM m_kota WHERE nama_kota = ?`,
          [row["kota"]]
        );
        if (kota.length) {
          kd_kota_sekolah = kota[0].kd_kota;
        }
      }

      const insert_data = {
        kd_karyawan_pendidikan: id_increment,
        created_by: userId,
        start_at: moment().format("YYYY-MM-DD"),
        kd_karyawan: kd_karyawan,
        pendidikan: row["pendidikan"] || null,
        nama_sekolah: row["lembaga"] || null,
        kd_kota_sekolah: kd_kota_sekolah,
        jurusan: row["jurusan"] || null,
        nilai: row["nilai"] || null,
        tahun_awal: row["tahun awal"] || null,
        tahun_akhir: row["tahun akhir"] || null
      };

      // Cek duplikat
      const exists = await queryAsync(
        `SELECT 1 
         FROM m_karyawan_pendidikan 
         WHERE kd_karyawan = ? 
           AND pendidikan = ? 
           AND nama_sekolah = ? 
           AND tahun_awal = ? 
           AND tahun_akhir = ?`,
        [
          insert_data.kd_karyawan,
          insert_data.pendidikan,
          insert_data.nama_sekolah,
          insert_data.tahun_awal,
          insert_data.tahun_akhir
        ]
      );

      if (exists.length) {
        skipped.push({
          ktp: row["nik"],
          pendidikan: row["pendidikan"],
          title: row["lembaga"],
          alasan: "Data sudah ada"
        });
        continue;
      }

      // Insert
      const columns = Object.keys(insert_data).join(", ");
      const placeholders = Object.keys(insert_data).map(() => "?").join(", ");
      const values = Object.values(insert_data);

      const sql = `
        INSERT INTO m_karyawan_pendidikan (${columns})
        VALUES (${placeholders})
      `;

      await queryAsync(sql, values);
      inserted++;
    }

    return {
      success: true,
      inserted,
      skipped_count: skipped.length,
      skipped
    };

  } catch (err) {
    console.error("❌ ERROR Import Pendidikan:", err);
    return { success: false, error: err.message || err };
  }
};

exports.importTraining = async ({ file, userId }) => {
  if (!file) return { success: false, error: "File tidak ditemukan" };

  try {
    const buffer = Buffer.from(file, "base64");
    const workbook = xlsx.read(buffer, { type: "buffer" });
    const sheet = workbook.Sheets[workbook.SheetNames[0]];

    // ================= VALIDASI TEMPLATE (POSISI KOLOM) =================
    const headerA1 = (sheet["A1"]?.v || "").toString().toLowerCase().trim();
    const headerB1 = (sheet["B1"]?.v || "").toString().toLowerCase().trim();

    if (headerA1 !== "nik" || headerB1 !== "training") {
      return {
        success: false,
        error: "Template Excel salah. Kolom A harus 'nik' dan kolom B harus 'training'."
      };
    }
    // ================= END VALIDASI =================

    const rows = xlsx.utils.sheet_to_json(sheet, { defval: null });

    if (!rows.length) {
      return { success: false, error: "File kosong" };
    }

    // Validasi header wajib
    const headers = Object.keys(rows[0]).map(h => h.toLowerCase());
    const requiredHeaders = ["nik", "training", "lembaga", "tanggal"];

    for (const h of requiredHeaders) {
      if (!headers.includes(h)) {
        return {
          success: false,
          error: `File Excel tidak valid. Kolom '${h}' tidak ditemukan.`
        };
      }
    }

    let inserted = 0;
    let skipped = [];

    for (const row of rows) {
      if (!row["nik"] && !row["training"] && !row["lembaga"]) continue;

      // Cari kd_karyawan dari KTP
      const karyawan = await queryAsync(
        `SELECT kd_karyawan FROM m_karyawan WHERE no_karyawan = '${row["nik"]}'`
      );

      if (!karyawan.length) {
        skipped.push({
          ktp: row["nik"],
          alasan: "KTP tidak ditemukan"
        });
        continue;
      }

      const kd_karyawan = karyawan[0].kd_karyawan;

      // Ambil ID increment
      const lastRow = await queryAsync(`
        SELECT CAST(MAX(CAST(kd_karyawan_training AS BIGINT)) + 1 AS VARCHAR(50)) AS c_id
        FROM m_karyawan_training
      `);

      const id_increment = lastRow[0].c_id || "1";

      const insert_data = {
        kd_karyawan_training: id_increment,
        created_by: userId,
        start_at: moment().format("YYYY-MM-DD"),
        kd_karyawan: kd_karyawan,
        nama_training: row["training"] || null,
        lembaga: row["lembaga"] || null,
        tgl_training: parseExcelDate(row['tanggal']),
      };

      // Cek duplikat
      const exists = await queryAsync(
        `SELECT 1 
         FROM m_karyawan_training 
         WHERE kd_karyawan = ?
           AND nama_training = ?
           AND lembaga = ?
           AND tgl_training = ?`,
        [
          insert_data.kd_karyawan,
          insert_data.nama_training,
          insert_data.lembaga,
          insert_data.tgl_training
        ]
      );

      if (exists.length) {
        skipped.push({
          ktp: row["nik"],
          title: row["training"],
          alasan: "Data sudah ada"
        });
        continue;
      }

      // Insert
      const columns = Object.keys(insert_data).join(", ");
      const placeholders = Object.keys(insert_data).map(() => "?").join(", ");
      const values = Object.values(insert_data);

      const sql = `
        INSERT INTO m_karyawan_training (${columns})
        VALUES (${placeholders})
      `;

      await queryAsync(sql, values);
      inserted++;
    }

    return {
      success: true,
      inserted,
      skipped_count: skipped.length,
      skipped
    };

  } catch (err) {
    console.error("❌ ERROR Import Training:", err);
    return { success: false, error: err.message || err };
  }
};

exports.importLisensi = async ({ file, userId }) => {
  if (!file) return { success: false, error: "File tidak ditemukan" };

  try {
    const buffer = Buffer.from(file, "base64");
    const workbook = xlsx.read(buffer, { type: "buffer" });
    const sheet = workbook.Sheets[workbook.SheetNames[0]];

    // ================= VALIDASI TEMPLATE (POSISI KOLOM) =================
    const headerA1 = (sheet["A1"]?.v || "").toString().toLowerCase().trim();
    const headerB1 = (sheet["B1"]?.v || "").toString().toLowerCase().trim();

    if (headerA1 !== "nik" || headerB1 !== "lisensi") {
      return {
        success: false,
        error: "Template Excel salah. Kolom A harus 'nik' dan kolom B harus 'lisensi'."
      };
    }
    // ================= END VALIDASI =================

    const rows = xlsx.utils.sheet_to_json(sheet, { defval: null });

    if (!rows.length) {
      return { success: false, error: "File kosong" };
    }

    // Validasi header wajib
    const headers = Object.keys(rows[0]).map(h => h.toLowerCase());
    const requiredHeaders = [
      "nik",
      "lisensi",
      "nomor lisensi",
      "lembaga",
      "tanggal"
    ];

    for (const h of requiredHeaders) {
      if (!headers.includes(h)) {
        return {
          success: false,
          error: `File Excel tidak valid. Kolom '${h}' tidak ditemukan.`
        };
      }
    }

    let inserted = 0;
    let skipped = [];

    for (const row of rows) {
      if (!row["nik"] && !row["lisensi"] && !row["nomor lisensi"]) continue;

      // Cari kd_karyawan dari KTP
      const karyawan = await queryAsync(
        `SELECT kd_karyawan FROM m_karyawan WHERE no_karyawan = '${row["nik"]}'`
      );

      if (!karyawan.length) {
        skipped.push({
          ktp: row["nik"],
          alasan: "KTP tidak ditemukan"
        });
        continue;
      }

      const kd_karyawan = karyawan[0].kd_karyawan;

      // Ambil ID increment
      const lastRow = await queryAsync(`
        SELECT CAST(MAX(CAST(kd_karyawan_lisensi AS BIGINT)) + 1 AS VARCHAR(50)) AS c_id
        FROM m_karyawan_lisensi
      `);

      const id_increment = lastRow[0].c_id || "1";

      const insert_data = {
        kd_karyawan_lisensi: id_increment,
        created_by: userId,
        start_at: moment().format("YYYY-MM-DD"),
        kd_karyawan: kd_karyawan,
        nama_lisensi: row["lisensi"] || null,
        kode_lisensi: row["nomor lisensi"] || null,
        lembaga: row["lembaga"] || null,
        tgl_lisensi: parseExcelDate(row['tanggal']),
      };

      // Cek duplikat
      const exists = await queryAsync(
        `SELECT 1
         FROM m_karyawan_lisensi
         WHERE kd_karyawan = ?
           AND nama_lisensi = ?
           AND kode_lisensi = ?
           AND lembaga = ?
           AND tgl_lisensi = ?`,
        [
          insert_data.kd_karyawan,
          insert_data.nama_lisensi,
          insert_data.kode_lisensi,
          insert_data.lembaga,
          insert_data.tgl_lisensi
        ]
      );

      if (exists.length) {
        skipped.push({
          ktp: row["nik"],
          title: row["lisensi"],
          alasan: "Data sudah ada"
        });
        continue;
      }

      // Insert
      const columns = Object.keys(insert_data).join(", ");
      const placeholders = Object.keys(insert_data).map(() => "?").join(", ");
      const values = Object.values(insert_data);

      const sql = `
        INSERT INTO m_karyawan_lisensi (${columns})
        VALUES (${placeholders})
      `;

      await queryAsync(sql, values);
      inserted++;
    }

    return {
      success: true,
      inserted,
      skipped_count: skipped.length,
      skipped
    };

  } catch (err) {
    console.error("❌ ERROR Import Lisensi:", err);
    return { success: false, error: err.message || err };
  }
};