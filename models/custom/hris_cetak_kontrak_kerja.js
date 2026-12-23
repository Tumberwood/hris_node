const db = require('../../utils/db');
const moment = require('moment');
const { getUserId } = require('../../utils/asyncContext');  // ambil id_users
const CodeGenerator = require('../../utils/generateCode');   // pastikan path benar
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
    where = `WHERE a.is_active IN (${data.is_active}) AND a.is_confirm = 1`;
  }

  const rows = await db.query(`
  SELECT 
    a.*,
    DATE_FORMAT(a.tanggal_mulai, '%d %b %Y') tgl_mulai,
    DATE_FORMAT(a.tanggal_selesai, '%d %b %Y') tgl_selesai,
    atasan_l.nama_karyawan atasan_l,
    atasan_tl.nama_karyawan atasan_tl,
    b.nama_jabatan jabatan,
    d.nama_cabang cabang,
    m_karyawan.nama_karyawan kandidat
  FROM hris_kontrak_kerja a
  JOIN m_karyawan atasan_l ON atasan_l.id = a.id_m_karyawan_atasan_l
  LEFT JOIN m_karyawan atasan_tl ON atasan_tl.id = a.id_m_karyawan_atasan_tl
  JOIN m_karyawan ON m_karyawan.id = a.id_m_karyawan
  JOIN m_jabatan b ON b.id = a.id_m_jabatan
  JOIN m_cabang d ON d.id = a.id_m_cabang
  ${where}
  AND a.id_m_status_karyawan <> 3
  ORDER BY a.id ASC
  `);
  return { hris_cetak_kontrak_kerja_table: rows };
};

// Ambil satu data untuk edit
exports.getDataById = async (id) => {
  const rows = await db.query('SELECT * FROM hris_kontrak_kerja WHERE id = ?', [id]);
  return rows[0];
};

// Insert data baru dan generate kode otomatis
exports.insertData = async (data, userId) => {
  var { start_at} = data;

  // 1. Insert data dulu
  const insert_data = {
    created_by: userId,
    start_at: start_at,
    id_m_karyawan: data.id_m_karyawan,
    id_m_divisi: data.id_m_divisi,
    id_m_departement: data.id_m_departement,
    id_m_level_karyawan: data.id_m_level_karyawan,
    id_m_jabatan: data.id_m_jabatan,
    id_m_cabang: data.id_m_cabang,
    id_m_status_karyawan: data.id_m_status_karyawan,
    keputusan: data.keputusan,
    jenis: data.jenis,
    tanggal_mulai: moment(data.tanggal_mulai, 'DD MMM YYYY').format('YYYY-MM-DD'),
    tanggal_selesai: moment(data.tanggal_selesai, 'DD MMM YYYY').format('YYYY-MM-DD'),
    id_m_karyawan_atasan_l: data.id_m_karyawan_atasan_l,
    id_m_karyawan_atasan_tl: data.id_m_karyawan_atasan_tl ?? '0',
    id_m_kota_poh: data.id_m_kota_poh,
    keterangan: data.keterangan,
  };

  const columns = Object.keys(insert_data).join(', ');
  const placeholders = Object.keys(insert_data).map(() => '?').join(', ');
  const values = Object.values(insert_data);

  const sql = `INSERT INTO hris_kontrak_kerja (${columns}) VALUES (${placeholders})`;
  const result = await db.query(sql, values);

  // 2. Generate kode otomatis setelah insert
  try {
    const generator = new CodeGenerator('hris_kontrak_kerja'); // cukup nama tabel
    await generator.generate(result.insertId, { state: 1 }); // state 1 itu untuk generate kode | state 0 tidak generate kode atau bisa hapus saja coding generate codenya
  } catch (err) {
    console.error('Generate kode gagal:', err);
  }

  
  return { id: result.insertId, table: 'hris_kontrak_kerja' };
};

// Update data yang sudah ada
exports.updateData = async (id, data) => {
  var { start_at} = data;

  // 1. update data dulu
  const update_data = {
    start_at: start_at,
    id_m_karyawan: data.id_m_karyawan,
    id_m_divisi: data.id_m_divisi,
    id_m_departement: data.id_m_departement,
    id_m_level_karyawan: data.id_m_level_karyawan,
    id_m_jabatan: data.id_m_jabatan,
    id_m_cabang: data.id_m_cabang,
    id_m_status_karyawan: data.id_m_status_karyawan,
    keputusan: data.keputusan,
    jenis: data.jenis,
    tanggal_mulai: moment(data.tanggal_mulai, 'DD MMM YYYY').format('YYYY-MM-DD'),
    tanggal_selesai: moment(data.tanggal_selesai, 'DD MMM YYYY').format('YYYY-MM-DD'),
    id_m_karyawan_atasan_l: data.id_m_karyawan_atasan_l,
    id_m_karyawan_atasan_tl: data.id_m_karyawan_atasan_tl ?? '0',
    id_m_kota_poh: data.id_m_kota_poh,
    keterangan: data.keterangan,
  };

  const setClause = Object.keys(update_data).map(key => `${key} = ?`).join(', ');
  const values = [...Object.values(update_data), id];

  const sql = `UPDATE hris_kontrak_kerja SET ${setClause} WHERE id = ?`;
  await db.query(sql, values);
  return { id, table: 'hris_kontrak_kerja' };
};

// Hapus data permanen
exports.deleteData = async (id) => {
  await db.query('DELETE FROM hris_kontrak_kerja WHERE id = ?', [id]);
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.nonaktifData = async (id) => {
  await db.query('UPDATE hris_kontrak_kerja SET is_active = 0 WHERE id = ?', [id]);
  return { id, table: 'hris_kontrak_kerja' };
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.aktifkanData = async (id) => {
  await db.query('UPDATE hris_kontrak_kerja SET is_active = 1 WHERE id = ?', [id]);
};

exports.confirm = async (data = {}) => {
  const {
    id,
    id_m_karyawan,
    id_m_kota_poh,
    id_m_status_karyawan,
    id_m_karyawan_atasan_l,
    id_m_karyawan_atasan_tl,
    tgl_awal_kontrak,
    tgl_akhir_kontrak
  } = data;

  try {
    // =====================
    // UPDATE KONTRAK
    // =====================
    const qu_kontrak = `
      UPDATE hris_kontrak_kerja
      SET is_confirm = 1
      WHERE id = ?
    `;
    const params_kontrak = [id];
    const confirm_kontrak = await db.query(qu_kontrak, params_kontrak);

    if (!confirm_kontrak || confirm_kontrak.affectedRows === 0) {
      return {
        success: false,
        message: 'Data kontrak tidak ditemukan / tidak terupdate',
        debug: { sql: qu_kontrak, params: params_kontrak }
      };
    }

    // ==================================
    // ACTIVITY LOG CONFIRM KONTRAK KERJA
    // ==================================
    
    const [kontrak] = await db.query(`
      SELECT *
      FROM hris_kontrak_kerja
      WHERE id = ?
    `, [id]);

    const jsonData = JSON.stringify(kontrak);

    const startOn = moment();
    const finishOn = moment();
    const durasiDetik = 0;

    const kode = 'CONFIRM';
    const nama = 'hris_kontrak_kerja';

    const fullKeterangan = `Data: ${jsonData} | Durasi: ${durasiDetik} detik`;
    
    const sql_log = `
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
    `;

    const params_log = [
      id,                    // id_transaksi (id kontrak)
      'CONFIRM',             // kode
      'hris_kontrak_kerja',  // nama tabel
      fullKeterangan,        // keterangan + JSON
      data.userId,           
      data.username,           
      startOn.format('YYYY-MM-DD HH:mm:ss'),
      finishOn.format('YYYY-MM-DD HH:mm:ss'),
      finishOn.format('YYYY-MM-DD HH:mm:ss'),
      durasiDetik
    ];

    await db.query(sql_log, params_log);

    // =====================
    // UPDATE KARYAWAN
    // =====================
    const qu_karyawan = `
      UPDATE m_karyawan SET 
        tgl_awal_kontrak = ?,
        tgl_akhir_kontrak = ?,
        id_m_kota_poh = ?,
        id_m_status_karyawan = ?,
        id_m_karyawan_atasan_l = ?,
        id_m_karyawan_atasan_tl = ?,
        is_karyawan = 1
      WHERE id = ?
    `;
    const params_karyawan = [
      tgl_awal_kontrak,
      tgl_akhir_kontrak,
      id_m_kota_poh,
      id_m_status_karyawan,
      id_m_karyawan_atasan_l,
      id_m_karyawan_atasan_tl,
      id_m_karyawan
    ];

    const confirm_karyawan = await db.query(qu_karyawan, params_karyawan);

    if (!confirm_karyawan || confirm_karyawan.affectedRows === 0) {
      return {
        success: false,
        message: 'Data karyawan tidak ditemukan / tidak terupdate',
        debug: { sql: qu_karyawan, params: params_karyawan }
      };
    }

    // =====================
    // SELECT DATA KARYAWAN
    // =====================
    const [karyawan] = await db.query(`
      SELECT 
        *
      FROM m_karyawan
      WHERE id = ?
    `, [id_m_karyawan]);

    if (!karyawan) {
      return {
        success: false,
        message: 'Data karyawan tidak ditemukan saat select pergerakan'
      };
    }
    // =====================
    // INSERT PERGERAKAN
    // =====================
    const insert_data = {      created_by: data.userId,
      keterangan: 'Kontrak Kerja Kandidat',
      kode: kontrak.kode,
      id_m_karyawan: karyawan.id_m_karyawan,

      id_m_divisi: karyawan.id_m_divisi,
      id_m_departement: karyawan.id_m_departement,
      id_m_sub_departement: karyawan.id_m_sub_departement,
      id_m_level_karyawan: karyawan.id_m_level_karyawan,
      id_m_section: karyawan.id_m_section,
      id_m_jenis_karyawan: karyawan.id_m_jenis_karyawan,

      id_m_jabatan: karyawan.id_m_jabatan,
      id_m_golongan_karyawan: karyawan.id_m_golongan_karyawan,
      id_m_sub_golongan_karyawan: karyawan.id_m_sub_golongan_karyawan,
      id_m_company: karyawan.id_m_company,
      id_m_cabang: karyawan.id_m_cabang,

      id_m_status_karyawan: karyawan.id_m_status_karyawan,
      id_m_karyawan_atasan_l: karyawan.id_m_karyawan_atasan_l,
      id_m_karyawan_atasan_tl: karyawan.id_m_karyawan_atasan_tl ?? '0',

      tanggal: tgl_awal_kontrak
    };

    const columns = Object.keys(insert_data).join(', ');
    const placeholders = Object.keys(insert_data).map(() => '?').join(', ');
    const values = Object.values(insert_data);

    const sql_insert = `
      INSERT INTO m_karyawan_pergerakan (${columns})
      VALUES (${placeholders})
    `;
    const insert_pergerakan = await db.query(sql_insert, values);

    if (!insert_pergerakan || insert_pergerakan.length === 0) {
      return {
        success: false,
        message: 'Insert pergerakan gagal',
        debug: {
          sql: sql_insert,
          values
        }
      };
    }

    // =====================
    // SUCCESS
    // =====================
    return {
      success: true,
      debug: {
        kontrak: confirm_kontrak.affectedRows,
        karyawan: confirm_karyawan.affectedRows,
        pergerakan: insert_pergerakan.insertId
      }
    };

  } catch (error) {
    console.error('Error confirm kontrak:', error);
    return { success: false, error: error.message };
  }
};


//PRINT
exports.generatePDF = async (res, filter = {}) => {
  try {
    const words = {
        0: '',
        1: 'satu',
        2: 'dua',
        3: 'tiga',
        4: 'empat',
        5: 'lima',
        6: 'enam',
        7: 'tujuh',
        8: 'delapan',
        9: 'sembilan',
        10: 'sepuluh',
        11: 'sebelas'
        }
    ;

    function spellIndonesian(number) {
        number = Math.floor(number);

        if (number < 12) {
            return words[number];
        } 
        else if (number < 20) {
            return words[number - 10] + ' belas';
        } 
        else if (number < 100) {
            return words[Math.floor(number / 10)] + ' puluh ' + spellIndonesian(number % 10);
        } 
        else if (number < 200) {
            return 'seratus ' + spellIndonesian(number - 100);
        } 
        else if (number < 1000) {
            return words[Math.floor(number / 100)] + ' ratus ' + spellIndonesian(number % 100);
        } 
        else if (number < 2000) {
            return 'seribu ' + spellIndonesian(number - 1000);
        } 
        else if (number < 1_000_000) {
            return spellIndonesian(Math.floor(number / 1000)) + ' ribu ' + spellIndonesian(number % 1000);
        } 
        else if (number < 1_000_000_000) {
            return spellIndonesian(Math.floor(number / 1_000_000)) + ' juta ' + spellIndonesian(number % 1_000_000);
        } 
        else if (number < 1_000_000_000_000) {
            return spellIndonesian(Math.floor(number / 1_000_000_000)) + ' miliar ' + spellIndonesian(number % 1_000_000_000);
        } 
        else if (number < 1_000_000_000_000_000) {
            return spellIndonesian(Math.floor(number / 1_000_000_000_000)) + ' triliun ' + spellIndonesian(number % 1_000_000_000_000);
        } 
        else {
            return 'Angka terlalu besar';
        }
    }

    function formatNumberID(val) {
        if (val == null || val === '') return '0';
        return Number(val).toLocaleString('id-ID');
    }

    // Ambil data dari DB
    var rows = await db.query(
      ` SELECT
            k.kode kode_kontrak,
            gaji.gaji,
            k.jenis,
            DATE_FORMAT(k.tanggal_mulai, '%d %b %Y') AS tanggal_mulai_kontrak,
            DATE_FORMAT(k.tanggal_selesai, '%d %b %Y') AS tanggal_selesai_kontrak,
            sign_karyawan.nama_karyawan nama_sign,
            jab_sign.nama_jabatan jabatan_sign,
            a.*,
            b.nama_status_karyawan,
            c.nama_status_pajak,
            d.nama_cabang,
            nama_departement departemen,
            m_jabatan.nama_jabatan jabatan,
            poh.nama_kota poh,
            atasan_l.nama_karyawan atasan,
            jab_al.nama_jabatan jabatan_atasan,
            CASE DAYNAME(NOW())
                WHEN 'Monday'    THEN 'Senin'
                WHEN 'Tuesday'   THEN 'Selasa'
                WHEN 'Wednesday' THEN 'Rabu'
                WHEN 'Thursday'  THEN 'Kamis'
                WHEN 'Friday'    THEN 'Jumat'
                WHEN 'Saturday'  THEN 'Sabtu'
                WHEN 'Sunday'    THEN 'Minggu'
            END AS day,
            DATE_FORMAT(NOW(), '%d %b %Y') AS date,
            m_roster_kerja.roster_cuti,
            m_roster_kerja.roster_kerja,
            m_roster_kerja.nama_roster_kerja

        FROM hris_kontrak_kerja k
        JOIN m_karyawan a on a.id = k.id_m_karyawan
        LEFT JOIN m_status_karyawan b on b.id = k.id_m_status_karyawan
        LEFT JOIN m_status_pajak c on c.id = a.id_m_status_pajak
        LEFT JOIN m_cabang d ON d.id = a.id_m_cabang
        LEFT JOIN m_roster_kerja ON m_roster_kerja.id = a.id_m_roster_kerja
        LEFT JOIN m_jabatan ON m_jabatan.id = k.id_m_jabatan
        LEFT JOIN m_departement ON m_departement.id = k.id_m_departement
        LEFT JOIN m_kota poh ON poh.id = k.id_m_kota_poh
        LEFT JOIN m_karyawan atasan_l ON atasan_l.id = k.id_m_karyawan_atasan_l
        LEFT JOIN m_jabatan jab_al ON jab_al.id = atasan_l.id_m_jabatan
        LEFT JOIN hris_sign_kontrak sign ON sign.id = k.id_hris_sign_kontrak
        LEFT JOIN m_karyawan sign_karyawan on sign_karyawan.id = sign.id_m_karyawan
        LEFT JOIN m_jabatan jab_sign ON jab_sign.id = sign_karyawan.id_m_jabatan
        OUTER APPLY (
            SELECT g.gaji
            FROM m_gaji_pkwt g
            WHERE g.tanggal <= k.tanggal_mulai
            ORDER BY g.tanggal DESC
        ) gaji
        WHERE k.id = ?`,
        [filter.id]
    );

    if (!rows || rows.length === 0) {
      return res.status(404).send('Data tidak ditemukan');
    }

    var data = rows[0];
    
    // contoh pemakaian
    const number = data.gaji;
    let terbilang = spellIndonesian(number);

    // PHP ucwords(strtolower())
    terbilang = terbilang.toLowerCase().replace(/\b\w/g, c => c.toUpperCase());

    const imgpsg = path.join(__dirname, '../../public/print/psg.png');
    const psgBase64 = fs.readFileSync(imgpsg).toString('base64');
    const imgpsgUrl = `data:image/png;base64,${psgBase64}`;

    // --- HTML template ---
    var html = `
<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="UTF-8">
<title>PKWT - PT. Prima Sarana Gemilang</title>

<style>
    .page-break {
        page-break-before: always;
    }

    body {
        font-family: Arial, sans-serif;
        margin: 40px 60px;
        font-size: 9.5pt;
        line-height: 1.5;
        position: relative;
    }

    /* HEADER */
    .header-wrap {
        width: 100%;
        display: flex;
        align-items: center;
        margin-bottom: 5px;
        margin-top: -40px;
    }

    .logo {
        width: 120px;
        margin-right: 10px;
    }

    .title-block {
        text-align: center;
        width: 100%;
    }

    .title-block h1 {
        font-size: 18pt;
        margin: 0;
        font-weight: bold;
        letter-spacing: 1px;
    }

    .site {
        font-size: 9.5pt;
        margin-top: 3px;
        color: #b00;
        font-weight: bold;
    }

    .line-bold {
        margin-top: 10px;
        border-bottom: 2px solid #000;
        width: 100%;
    }

    /* BOX JUDUL */
    .contract-box {
        margin-top: 25px;
        border: 1px solid #000;
        padding: 12px;
        text-align: center;
        font-size: 9.5pt;
        font-weight: bold;
    }

    .contract-box .sub {
        font-weight: normal;
        margin-top: 3px;
    }

    /* SECTION TITLE */
    .section-title {
        margin-top: 20px;
        font-weight: bold;
    }

    .section-pasal {
        margin-top: 20px;
        font-weight: bold;
        text-align: center;
    }
    .subjudul-pasal {
        font-weight: bold;
        text-align: center;
    }

    /* PARAGRAF */
    .content {
        margin-top: 10px;
        text-align: justify;
    }

    /* TABEL INFO */
    table.info {
        margin-left: 15px;
        margin-top: 5px;
        font-size: 9.5pt;
    }

    table.info td {
        padding: 3px 0;
    }

    /* TABEL DATA KANDIDAT */
    table.candidate {
        width: 100%;
        border-collapse: collapse;
        margin-top: 10px;
        font-size: 9.5pt;
    }

    table.candidate td {
        border: 1px solid #000;
        padding: 6px;
    }

    /* NOMOR LIST */
    ol {
        margin-top: 10px;
        margin-left: 20px;
    }

    ol li {
        margin-bottom: 3px;
        text-align: justify;
    }

    .list-huruf {
        list-style-type: lower-alpha;
        padding-left: 5px;
    }

    .list-huruf li {
        padding-left: 10px;
        position: relative;
    }

    .hari {
        float: right;
        margin-left: 10px;
    }

</style>
</head>

<body>

<div class="header-wrap">
    <img src="${imgpsgUrl}" class="logo">
    <div class="title-block">
        <h1>PT. PRIMA SARANA GEMILANG</h1>
        <div class="site"><a style="color: black">SITE</a> ${data.nama_cabang}</div>
    </div>
</div>

<div class="line-bold"></div>

<div class="contract-box">
    PERJANJIAN KERJA WAKTU TERTENTU [I/II/III]
    <div class="sub">NO. ${data.kode_kontrak}</div>
</div>

<!-- MUKADIMAH -->
<div class="section-title">MUKADIMAH</div>

<div class="content">
    Perjanjian Kerja Waktu Tertentu, yang selanjutnya disebut Perjanjian Kerja adalah surat kesepakatan 
    yang mengatur hak dan kewajiban masing-masing Pihak (Perusahaan dan Karyawan) yang saling mengikat diri 
    untuk berbuat sesuatu atau tidak berbuat sesuatu.
</div>

<div class="content">
    Tujuan utama dibuatnya Surat Perjanjian Kerja ini untuk menjamin keterikatan masing-masing Pihak 
    (Perusahaan dan Karyawan) agar hal-hal yang dapat merugikan salah satu Pihak tidak terjadi dan secara 
    bersama tetap menjunjung tinggi hubungan kerja yang harmonis.
</div>

<!-- PARA PIHAK -->
<div class="section-title">PARA PIHAK</div>

<div class="content">Perjanjian Kerja dibuat pada:</div>

<table class="info">
    <tr><td width="110">Hari</td><td>:</td><td>${data.day}</td></tr>
    <tr><td>Tanggal</td><td>:</td><td>${data.date}</td></tr>
    <tr><td>Tempat</td><td>:</td><td>Kantor PT. Prima Sarana Gemilang</td></tr>
</table>

<div class="content">
    Yang bertanda tangan di bawah ini:
</div>

<table class="info">
    <tr><td width="110">Nama</td><td>: ${data.nama_sign}</td></tr>
    <tr><td>Jabatan</td><td>: ${data.jabatan_sign}</td></tr>
</table>

<div class="content">
    Bertindak untuk dan atas nama PT. Prima Sarana Gemilang, dan selanjutnya disebut <b>PIHAK PERTAMA</b>.
</div>

<!-- TABEL KANDIDAT -->
<table class="candidate">
    <tr>
        <td width="180">Nama</td>
        <td>${data.nama_karyawan}</td>
    </tr>
    <tr>
        <td>Tempat/Tgl.Lahir</td>
        <td>${data.tempat_lahir}, ${moment(data.tgl_lahir).format('DD MMM YYYY')}</td>
    </tr>
    <tr>
        <td>Jenis Kelamin</td>
        <td>${data.gender}</td>
    </tr>
    <tr>
        <td>Status</td>
        <td>${data.nama_status_karyawan} / ${data.nama_status_pajak}</td>
    </tr>
    <tr>
        <td>Alamat</td>
        <td>${data.alamat}</td>
    </tr>
</table>

<div class="content">
    Bertindak untuk dan atas namanya sendiri dan selanjutnya disebut 
    <b>PIHAK KEDUA/KARYAWAN</b>.
</div>

<div class="content">
    Pertama – tama Kedua Belah Pihak Menerangkan hal – hal sebagai berikut:
</div>

<ol>
    <li>
        Bahwa PIHAK PERTAMA mengerjakan proyek tambang mineral dengan lokasi site 
        ${data.nama_cabang}.
    </li>
    <li>
        Bahwa untuk melaksanakan Proyek sebagaimana dimaksud dalam butir 1 (satu) di atas, 
        PIHAK PERTAMA membutuhkan <b>Pekerja Waktu Tertentu</b>.
    </li>
    <li>
        Bahwa PIHAK KEDUA mampu dan bersedia bekerja pada PIHAK PERTAMA untuk 
        melaksanakan Proyek dimaksud.
    </li>
</ol>

<div class="content">
    Berdasarkan hal – hal tersebut di atas, Kedua Belah Pihak sepakat untuk mengadakan 
    Perjanjian Kerja untuk Waktu Tertentu, dimana PIHAK PERTAMA memberi pekerjaan kepada 
    PIHAK KEDUA dan PIHAK KEDUA menerima pekerjaan dari PIHAK PERTAMA, untuk 
    melakukan pekerjaan di Perusahaan PIHAK PERTAMA, dengan syarat dan ketentuan sebagai berikut:
</div>

<!-- PASAL 1 -->
<div class="section-pasal">Pasal 1</div>
<div class="subjudul-pasal">Status Hubungan Kerja Dan Posisi Jabatan</div>
<ol>
    <li>Status PIHAK KEDUA adalah Pekerja Waktu Tertentu.</li>
    <li>
        PIHAK KEDUA ditugaskan di Departemen ${data.departemen}
        sebagai ${data.jabatan}.
    </li>
    <li>
        Atasan langsung PIHAK KEDUA adalah ${data.atasan} - ${data.jabatan_atasan}.
    </li>
    <li>
        Atasan tidak langsung PIHAK KEDUA adalah semua jabatan Supervisor
        sampai ke Project Manager.
    </li>
</ol>

<!-- PASAL 2 -->
<div class="section-pasal">Pasal 2</div>
<div class="subjudul-pasal">Jangka Waktu</div>
<ol>
    <li>
        Perjanjian Kerja ini berlangsung untuk jangka waktu ${data.jenis} bulan, yaitu terhitung mulai tanggal  ${data.tanggal_mulai_kontrak}
        sampai dengan tanggal
        ${data.tanggal_selesai_kontrak}
    </li>
    <li>
        Apabila pada saat berakhirnya Perjanjian Kerja ini ternyata
        Proyek tersebut belum selesai, maka atas kesepakatan Kedua Belah
        Pihak, Perjanjian Kerja ini dapat diperpanjang.
    </li>
    <li>
        Dalam hal perjanjian kerja ini tidak diperpanjang oleh PIHAK PERTAMA,
        maka perjanjian ini akan berakhir dengan sendirinya.
    </li>
    <li>
        Ketentuan mengenai jangka waktu perjanjian kerja berdasarkan pada
        ketentuan perundangan ketenagakerjaan.
    </li>
</ol>

<!-- PASAL 3 -->
<div class="section-pasal">Pasal 3</div>
<div class="subjudul-pasal">Waktu Kerja</div>
<ol>
    <li>
        Waktu kerja adalah jam kerja yang ditetapkan oleh Perusahaan, yaitu :
        menggunakan periode kerja roster berdasarkan Waktu Kerja dan Waktu Istirahat
        Sektor Pertambangan, atau sesuai pengaturan di lapangan yang selanjutnya
        akan diatur dalam ketentuan tersendiri berupa jadwal atau jam kerja site
        ${data.nama_cabang}.
    </li>
    <li>
        Apabila menurut Perusahaan dan atau atasan langsung/tidak langsung Karyawan,
        terdapat pekerjaan dan tugas yang mendesak yang wajib diselesaikan,
        Karyawan wajib menyelesaikan pekerjaan dan tugas tersebut pada hari dan jam
        kerja sesuai permintaan Perusahaan, dan perhitungan lembur akan disesuaikan
        dengan ketentuan yang berlaku.
    </li>
    <li>Kerja Lembur akan dilakukan sesuai kebutuhan Perusahaan.</li>
    <li>
        Perusahaan akan meniadakan kerja lembur apabila kondisi lingkungan kerja sudah
        tidak memungkinkan atau dianggap membahayakan karyawan maupun kelangsungan hidup
        perusahaan.
    </li>
    <li>
        Jam Kerja lembur sah apabila telah menggunakan Surat Perintah Kerja Lembur (SPKL)
        yang ditandatangani oleh atasan yang ditetapkan oleh perusahaan. SPKL yang dilakukan
        tanpa prosedur dianggap tidak sah dan kerja lembur tersebut tidak dibayar.
    </li>
    <li>
        Ketentuan mengenai waktu kerja berdasarkan pada ketentuan perundangan
        ketenagakerjaan.
    </li>
</ol>

<!-- PASAL 4 -->
<div class="section-pasal">Pasal 4</div>
<div class="subjudul-pasal">Waktu Libur</div>
<ol>
    <li>
        Setelah bekerja selama <b>${data.roster_kerja}</b> minggu berturut-turut, karyawan
        berhak mendapat libur roster selama <b>${data.roster_cuti}</b> minggu /
        (${data.roster_kerja}: ${data.roster_cuti}).
    </li>
    <li>
        Karyawan harus tetap mengikuti prosedur tentang tata cara pelaksanaan
        Libur Roster tersebut sesuai dengan peraturan perusahaan.
    </li>
    <li>Proses Perekrutan dan Penerimaan (Point of Hire / Point of Origin) PIHAK KEDUA adalah ${data.poh}.</li>
    <li>
        Perusahaan dibebaskan atas biaya yang muncul karena karyawan mendapatkan libur roster,
        kecuali ditetapkan lain oleh perusahaan.
    </li>
    <li>
        Penetapan Point of Hire adalah kewenangan sepenuhnya pihak perusahaan.
    </li>
    <li>
        Tidak ada hari libur lain selain yang telah ditetapkan pada ayat (1) di atas,
        kecuali ditetapkan lain oleh Perusahaan.
    </li>
    <li>
        Ketentuan mengenai waktu libur berdasarkan pada peraturan perusahaan dan ketentuan perundangan ketenagakerjaan.
    </li>
</ol>

<!-- PASAL 5 -->
<div class="section-pasal">Pasal 5</div>
<div class="subjudul-pasal">Upah Dan Kompensasi Lainnya</div>
<ol>
    <li>
        Perusahaan akan memberikan upah bulanan yang akan dibayarkan satu (1) kali 
        dalam satu (1) bulan kepada Karyawan dengan rincian sebagai berikut:
        <br>a. Upah pokok sebesar: ${formatNumberID(number)} (${terbilang})
    </li>
    <li>
        Upah dibayarkan sebulan sekali pada tiap tanggal 28, dimajukan akhir bulan 
        selambat-lambatnya 1 (satu) hari kerja sebelum akhir bulan berjalan, melalui 
        rekening giro/tabungan masing-masing Karyawan. Apabila tanggal tersebut jatuh 
        pada hari minggu/libur, maka pembayaran dimajukan pada hari kerja terdekat.
    </li>
    <li>
        Upah tidak dibayar bila Karyawan tidak melakukan pekerjaan, kecuali pada 
        hal-hal tertentu yang telah diatur dalam Peraturan Perusahaan dan Ketentuan 
        Perundangan Ketenagakerjaan.
    </li>
    <li>
        Perusahaan akan mendaftarkan Karyawan sebagai peserta BPJS Ketenagakerjaan 
        (JHT, JKK, JKM, JP). Sebagai konsekuensinya, Perusahaan akan memotong Upah 
        Karyawan sebesar 3% sesuai ketentuan BPJS Ketenagakerjaan.
    </li>
    <li>
        Perusahaan akan mendaftarkan Karyawan sebagai peserta BPJS Kesehatan dengan 
        menanggung 1 orang istri dan maksimal 3 orang anak. Sebagai konsekuensinya, 
        Perusahaan akan memotong Upah Karyawan sebesar 1% sesuai ketentuan BPJS 
        Kesehatan.
    </li>
    <li>
        Pajak Penghasilan pasal 21 (PPh 21) akan ditanggung oleh perusahaan dengan 
        besaran sesuai ketentuan yang berlaku.
    </li>
    <li>
        Bila terjadi kecelakaan kerja, pembayaran/ganti rugi dan santunannya akan 
        dibayarkan kepada yang bersangkutan/ahli waris sesuai aturan BPJS 
        Ketenagakerjaan. Perusahaan tidak memberikan santunan tambahan dalam bentuk 
        apapun.
    </li>
    <li>
        Upah akan disesuaikan dengan kenaikan upah sektor yang ditetapkan oleh 
        Dinas Tenaga Kerja dan Transmigrasi Kabupaten Berau setiap tahunnya.
    </li>
</ol>


<!-- PASAL 6 -->
<div class="section-pasal">Pasal 6</div>
<div class="subjudul-pasal">Ijin Meninggalkan Pekerjaan</div>
<ol>
  <li>
      Menurut keperluan dan keadaan yang sangat khusus, Karyawan dapat diberikan 
      ijin meninggalkan kerja dengan tetap menerima upah penuh. Keperluan/keadaan 
      khusus tersebut adalah:

      <ol class="list-huruf">
        <li>Memenuhi panggilan hak dan kewajibannya sebagai warga negara: <span class="hari">seperlunya</span></li>
        <li>Pernikahan sah Karyawan sendiri: <span class="hari">3 (tiga) hari</span></li>
        <li>Karyawan menikahkan/mengkhitankan/membaptiskan anaknya: <span class="hari">2 (dua) hari</span></li>
        <li>Istri Karyawan yang sah melahirkan/keguguran: <span class="hari">2 (dua) hari</span></li>
        <li>Istri/suami/anak/orang tua/mertua Karyawan yang sah meninggal dunia: <span class="hari">2 (dua) hari</span></li>
        <li>Saudara kandung Karyawan yang sah meninggal dunia: <span class="hari">1 (satu) hari</span></li>
        <li>
            Mendapat musibah (kebakaran, kebanjiran atau hal-hal lain) lamanya akan 
            ditetapkan berdasarkan pertimbangan Perusahaan.
        </li>
        <li>
            Memenuhi panggilan instansi pemerintah yang dibuktikan dengan surat resmi 
            dari instansi yang bersangkutan sesuai isi surat.
        </li>
    </ol>
  </li>

    <li>
        Permintaan ijin diajukan secara tertulis dan harus mendapatkan persetujuan 
        Atasan selambat-lambatnya 1 (satu) minggu sebelumnya, kecuali untuk kondisi pada 
        ayat 1 huruf d, e, f, g dan h, atau bila terjadi musibah, maka pemberitahuan 
        dapat dilakukan secara lisan melalui telepon atau rekan kerja pada hari yang 
        bersangkutan tidak masuk.
    </li>

    <li>
        Jika peristiwa pada ayat 1 terjadi pada Karyawan yang bertugas di project site, 
        maka akan diberikan tambahan untuk perjalanan pulang-pergi.
    </li>

    <li>
        Jika membutuhkan waktu lebih lama dari ketentuan ayat 1, kelebihannya 
        diperhitungkan sebagai pengurangan hak cuti tahunan.
    </li>

    <li>
        Karyawan yang menjalankan ijin meninggalkan pekerjaan sesuai ayat 1 wajib 
        melampirkan bukti tertulis yang menjelaskan bahwa peristiwa tersebut benar-benar 
        terjadi setelah Karyawan kembali bekerja.
    </li>
</ol>
<br>
<br>
<br>

<!-- PASAL 7 -->
<div class="section-pasal" style="margin-top: 13px">Pasal 7</div>
<div class="subjudul-pasal">Ijin Meninggalkan Pekerjaan pada Waktu Jam Kerja</div>

<ol class="list-angka">
    <li>
        Atasan dapat memberikan ijin kepada Karyawan yang terlambat datang atau meninggalkan pekerjaan 
        pada waktu jam kerja untuk suatu urusan atau kepentingan pribadi dengan alasan yang dapat 
        diterima oleh Perusahaan dengan terlebih dahulu mengisi formulir surat ijin yang diajukan kepada 
        Atasan dan diketahui oleh Departemen HRD.
    </li>

    <li>
        Karyawan yang mengajukan ijin karena terlambat datang atau meninggalkan pekerjaan pada waktu 
        jam kerja dengan alasan yang tidak dapat diterima oleh Perusahaan, dapat dikenakan sanksi 
        pelanggaran tata tertib kerja.
    </li>
</ol>

<!-- PASAL 8 -->
<div class="section-pasal">Pasal 8</div>
<div class="subjudul-pasal">Ijin Meninggalkan Pekerjaan Tanpa Upah</div>

<p>
    Perusahaan dapat memberikan ijin karyawan meninggalkan pekerjaan tanpa mendapatkan upah dengan syarat:
</p>

<ol class="list-angka">
    <li>Karyawan tetap dengan masa kerja minimal 3 tahun.</li>
    <li>
        Alasan yang diberikan karyawan untuk menyelesaikan program pendidikan (skripsi) atau 
        urusan keluarga yang membutuhkan waktu khusus.
    </li>
    <li>
        Diketahui dan mendapat persetujuan dari Atasan/Pimpinan Departemennya dan tidak mengganggu 
        kelancaran kerja/produktivitas.
    </li>
    <li>
        Terhadap ijin ini pengajuan harus dilakukan minimal 2 (dua) minggu / 14 (empat belas) hari 
        sebelum pelaksanaan, kecuali dalam hal mendesak atau darurat.
    </li>
</ol>

<!-- PASAL 9 -->
<div class="section-pasal">Pasal 9</div>
<div class="subjudul-pasal">Hak dan Kewajiban Karyawan</div>

<ol class="list-angka">
    <li>
        Setiap Karyawan wajib mentaati/mematuhi seluruh Undang-Undang, Peraturan dan Ketentuan 
        Pemerintah Republik Indonesia yang berlaku.
    </li>

    <li>
        Setiap Karyawan wajib mentaati setiap Ketentuan Perusahaan yang dituangkan dalam Peraturan 
        Perusahaan dan Peraturan Pelaksananya dan melaksanakan setiap pekerjaan yang ditugaskan 
        kepadanya dengan penuh tanggung jawab dan sesuai dengan prosedur yang ditetapkan.
    </li>

    <li>
        Setiap Karyawan wajib menjunjung tinggi nama baik Perusahaan, menghormati para pimpinan, 
        menghormati sesama Karyawan dan para tamu Perusahaan.
    </li>

    <li>
        Setiap Karyawan wajib memberikan keterangan yang sebenarnya mengenai diri sendiri maupun 
        pekerjaannya kepada Pimpinan Perusahaan apabila hal-hal tersebut diperlukan.
    </li>

    <li>
        Setiap Karyawan wajib memegang teguh dan menyimpan segala keterangan dan data yang dianggap 
        sebagai rahasia Perusahaan yang diketahuinya, baik karena jabatan maupun karena pergaulan 
        di lingkungan Perusahaan.
    </li>

    <li>
        Setiap Karyawan harus selalu menjaga tingkah laku, sopan santun serta norma-norma susila 
        dalam lingkungan Perusahaan / masyarakat.
    </li>

    <li>
        Setiap Karyawan wajib menjaga dan memelihara dengan baik semua asset/barang Perusahaan serta 
        segera melaporkan kepada Perusahaan apabila mengetahui hal-hal yang dapat menimbulkan 
        bahaya atau kerugian bagi Perusahaan.
    </li>

    <li>
        Setiap Karyawan diharuskan berpakaian rapi, tertib dan sopan. Khusus untuk karyawan di 
        lokasi site project diwajibkan menggunakan seragam kerja yang diberikan oleh perusahaan.
    </li>

    <li>
        Setiap Karyawan wajib ikut memelihara kebersihan lingkungan kerja dan menjaga kesehatan diri 
        dari penyakit-penyakit menular. Setiap Karyawan wajib dan bersedia melakukan pemeriksaan 
        kesehatan ke dokter Perusahaan/medis yang ditunjuk, dalam rangka melindungi kepentingan 
        kesehatan Karyawan tersebut atau seluruh Karyawan Perusahaan.
    </li>

    <li>
        Setiap Karyawan wajib melakukan serah terima pekerjaan, menyerahkan kembali semua dokumen 
        dan aset Perusahaan apabila hubungan kerjanya berakhir.
    </li>

    <li>
        Setiap Karyawan berhak untuk maju, meningkatkan pengetahuan, sikap, ketrampilan dan potensi 
        kerjanya dalam rangka mendukung produktifitas dan kesejahteraan keluarganya.
    </li>

    <li>
        Setiap Karyawan berhak atas pengupahan, jaminan pemeliharaan, jaminan sosial tenaga kerja 
        dan kesejahteraan yang baik, sesuai dengan kontribusi masing-masing Karyawan dan kebijakan 
        Perusahaan.
    </li>
</ol>

<div class="section-pasal">Pasal 10</div>
<div class="subjudul-pasal">Hak dan Kewajiban Perusahaan</div>

<ol class="list-angka">
    <li>Memberitahu tugas dan tanggung jawab yang harus dilaksanakan Karyawan.</li>
    <li>Memberikan kesempatan dan perlakuan yang sama tanpa diskriminasi.</li>
    <li>Memberikan bimbingan dan motivasi untuk meningkatkan, ketrampilan, pengetahuan dan efisiensi kerja.</li>
    <li>Memberikan perintah atau pekerjaan yang layak kepada Karyawan selama waktu kerja.</li>
    <li>Menugaskan Karyawan untuk kerja lembur dengan mengindahkan perundangan/ketentuan Pemerintah dan Peraturan Perusahaan yang berlaku.</li>
    <li>Menerima, memilih dan menempatkan Karyawan di seluruh lingkungan/lokasi/site pekerjaan yang terdapat di seluruh wilayah Perusahaan.</li>
    <li>Memindahkan/mutasi Karyawan di seluruh lingkungan pekerjaan atau di seluruh wilayah/cabang/site/camp Perusahaan untuk kepentingan operasional Perusahaan.</li>
    <li>Menuntut suatu prestasi kerja tertentu sesuai dengan yang telah ditetapkan oleh Perusahaan sebelumnya.</li>
    <li>Menegur Karyawan serta memperingatkan Karyawan yang melakukan pelanggaran ketentuan Perusahaan.</li>
    <li>Melaksanakan Pemutusan Hubungan Kerja dengan Karyawan dalam hal Karyawan melanggar aturan-aturan tata tertib maupun aturan-aturan yang lain dengan mengindahkan perundangan/ketentuan Pemerintah dan Peraturan Perusahaan yang berlaku.</li>
    <li>Memimpin, mengarahkan, membina Karyawan serta memperhatikan dan memelihara kesehatan Karyawan.</li>
    <li>Memberikan hak-hak Karyawan sesuai dengan ketentuan yang ditetapkan Perusahaan.</li>
    <li>Memperhatikan kesejahteraan serta memelihara keselamatan Karyawan sesuai dengan yang ditetapkan oleh Peraturan Perusahaan.</li>
</ol>

<div class="section-pasal">Pasal 11</div>
<div class="subjudul-pasal">Kesalahan atau Pelanggaran <br>Dengan Sanksi Surat Peringatan Pertama (SP I)</div>

<p>
    Kesalahan atau pelanggaran yang dilakukan Karyawan yang dapat diberikan Surat Peringatan Pertama (SP I) adalah sebagai berikut:
</p>

<ol class="list-angka">
    <li>Mangkir selama 2 (dua) hari kerja dalam 1 (satu) bulan kalender berjalan.</li>
    <li>Terlambat datang dari waktu jam kerja yang telah ditentukan tanpa ijin atau alasan yang dapat diterima, sebanyak 3 (tiga) kali dalam 1 (satu) bulan kalender, meskipun telah diberikan peringatan lisan oleh Atasannya.</li>
    <li>Karyawan tidak masuk kerja karena sakit dan tidak memberikan surat keterangan dokter pada waktu masuk kerja kembali.</li>
    <li>Menolak perintah kerja lembur yang diminta Atasannya tanpa alasan yang jelas.</li>
    <li>Tidak mematuhi dan/atau mengikuti perintah-perintah yang diumumkan oleh perusahaan pada pengumuman dan media informasi lainnya.</li>
    <li>Tidak mematuhi dan/atau mengikuti perintah Atasannya tanpa alasan yang jelas dan dapat dipertanggungjawabkan.</li>
    <li>Tetap tidak menunjukkan kemampuan dan kesungguhan bekerja, walaupun sudah diberikan peringatan lisan oleh Atasan Langsungnya.</li>
    <li>Tanpa alasan yang dapat diterima, tidak menggunakan pakaian kerja, dan tanda pengenal diri (ID Card) pada saat memasuki dan berada di dalam lingkungan perusahaan meskipun telah ditegur/diberikan peringatan lisan oleh Atasannya.</li>
    <li>Tidak memakai perlengkapan keselamatan, kesehatan dan perlindungan kerja yang telah ditentukan pada waktu memasuki dan/atau berada di dalam lingkungan perusahaan atau pada saat melakukan pekerjaan dimana perlengkapan tersebut wajib dipakai.</li>
    <li>Tidak melaksanakan Pemeliharan Perlengkapan Harian (P2H) untuk unit sarana, Alat-Alat Berat (A2B) dan perlatan kerja yang mengharuskan pelaksanaan P2H sebelum menggunakan peralatan/kendaraan/mesin/alat angkut/alat berat/sarana lainnya tersebut.</li>
    <li>Melakukan jual beli di dalam lingkungan perusahaan untuk kepentingan pribadi dan mengganggu aktivitas pekerjaan, walaupun sudah diberikan peringatan lisan oleh Atasannya Langsungnya.</li>
    <li>Tidak melapor kepada Atasannya atau tidak mengambil tindakan pencegahan atas perbuatan/tindakan sesama karyawan atau orang lain yang diketahuinya di dalam lingkungan perusahaan yang dapat menimbulkan bahaya bagi sesama karyawan atau merugikan perusahaan.</li>
    <li>Tidak melakukan tindakan atas pelanggaran yang telah dilakukan oleh Bawahannya.</li>
    <li>Keluar-masuk ruangan atau gedung dalam lingkungan pekerjaan yang bukan merupakan kewenangannya tanpa ijin atau prosedur yang telah ditetapkan.</li>
    <li>Tidak memakai tanda pengenal diri (ID Card) atau simper pada saat mengoperasikan kendaraan/alat angkut/alat berat/sarana lainnya.</li>
    <li>Tidak segera melaporkan kecelakaan kerja yang terjadi di area kerjanya.</li>
</ol>

<div class="section-pasal">Pasal 12</div>
<div class="subjudul-pasal">Kesalahan atau Pelanggaran <br>Dengan Sanksi Surat Peringatan Kedua (SP II)</div>

<p>
    Kesalahan atau pelanggaran yang dilakukan Karyawan yang dapat diberikan Surat Peringatan Kedua (SP II) adalah sebagai berikut:
</p>

<ol class="list-angka">
    <li>Melakukan pengulangan pelanggaran yang setara dengan pelanggaran yang diatur dalam Surat Peringatan Pertama (SP I) pada periode Surat Peringatan Pertama (SP I) masih berlaku.</li>
    <li>Menolak pemberian sanksi Surat Peringatan Pertama (SP I) yang harus diterimanya tanpa alasan beserta bukti yang jelas dan dapat dipertanggungjawabkan.</li>
    <li>Mangkir selama 3 (tiga) hari kerja dalam 1 (satu) bulan kalender berjalan.</li>
    <li>Pada saat mengoperasikan kendaraan Produksi seperti alat berat, Dump Truck, Water Truck dan Fuel Truck serta alat produksi lainnya membawa penumpang selain Atasannya, trainer, petugas keselamatan yang sedang observasi tugas, mekanik yang sedang tes unit.</li>
    <li>Dengan sengaja memperlambat pekerjaan walaupun sudah diberi peringatan lisan oleh Atasan Langsungnya.</li>
    <li>Tidak memasang tanda bahaya dan/atau alat pengaman sesuai dengan prosedur yang ditetapkan.</li>
    <li>Bukan menjadi tugasnya memindahkan peralatan keselamatan dan kesehatan kerja dari tempatnya atau mempergunakannya bukan untuk tujuan yang semestinya. Melepaskan/merusak/merubah perlatan komunikasi/radio yang bukan wewenangnya.</li>
    <li>Merokok di tempat yang diberi tanda "Dilarang Merokok" tetapi tempat tersebut letaknya tidak berdekatan dengan bahan bakar atau bahan lain yang mudah menyala/meledak.</li>
    <li>Memaksa memberikan tugas/pekerjaan yang seharusnya dilakukan sendiri kepada orang lain dan/atau melakukan pekerjaan yang bukan tugasnya tanpa izin atau perintah langsung dari Atasannya.</li>
    <li>Berpindah shift kerja tanpa pemberitahuan dan ijin Atasan.</li>
</ol>

<div class="section-pasal">Pasal 13</div>
<div class="subjudul-pasal">Kesalahan atau Pelanggaran<br>Dengan Sanksi Surat Peringatan Ketiga (SP III)</div>

<p>Kesalahan atau pelanggaran yang dilakukan Karyawan yang dapat diberikan Surat Peringatan Ketiga (SP III) adalah sebagai berikut:</p>

<ol>
    <li>Melakukan pengulangan pelanggaran yang setara dengan pelanggaran yang diatur dalam Surat Peringatan Pertama atau Kedua (SP I/SP II) pada periode Surat Peringatan Kedua (SP II) masih berlaku.</li>

    <li>Menolak pemberian sanksi Surat Peringatan Kedua (SP II) yang harus diterimanya tanpa alasan beserta bukti yang jelas dan dapat dipertanggungjawabkan.</li>

    <li>Mangkir selama 4 (empat) hari kerja dalam 1 (satu) bulan kalender berjalan.</li>

    <li>Selama jam kerja meninggalkan tempat kerja tanpa ijin atau alasan yang dapat diterima, sebanyak 3 (tiga) kali dalam 1 (satu) bulan kalender meskipun telah diberikan peringatan lisan oleh atasannya.</li>

    <li>Tidur tanpa ijin di lingkungan Perusahaan pada waktu kerja atau dalam menjalankan pekerjaan atau tugas.</li>

    <li>Mencatat waktu kehadiran secara tidak benar, meminta karyawan lain untuk mencatatkan waktu kehadirannya atau mencatatkan kehadiran Karyawan lain.</li>

    <li>Mempergunakan barang-barang/peralatan milik perusahaan untuk hal-hal yang bersifat pribadi tanpa seijin pimpinan perusahaan.</li>

    <li>Tidak mematuhi arahan dari Atasan, pengarahan dimana maksudnya untuk mencegah kecelakaan kerja.</li>

    <li>Mencoret-coret, merobek, atau mengambil surat pengumuman atau pemberitahuan yang ditempel pada papan pengumuman.</li>

    <li>Dengan sengaja kendaraan/alat angkut/alat berat/sarana lainnya keluar area tambang tidak sesuai dengan tugasnya dan tanpa ijin Atasannya.</li>

<br>
<br>

    <li>Menolak untuk mengikuti program pemeriksaan kesehatan, Medical Check Up (MCU), maupun tindak lanjut dari program MCU yang diselenggarakan oleh Perusahaan.</li>

    <li>Menghilangkan dengan sengaja atau tidak sengaja surat-surat penting termasuk dokumen kendaraan milik perusahaan.</li>

    <li>Tidak mengikuti prosedur kerja yang aman atau Standart Operating Procedure (SOP), sehingga membahayakan diri sendiri dan orang lain.</li>

    <li>Berpindah tugas dan/atau mengalihkan tugas dan/atau melaksanakan tugas orang lain yang bukan tanggungjawabnya tanpa seijin dari Atasan kerjanya.</li>

    <li>Merokok dan/atau menyalakan api di tempat-tempat yang mudah meledak dan/atau tempat-tempat yang telah dipasang tanda “Dilarang Merokok/Menyalakan Api” yang dapat membahayakan diri sendiri dan/atau orang lain dan atau mengakibatkan kerugian bagi perusahaan.</li>

    <li>Tidak melaporkan adanya kerusakan pada alat peringatan/tanda bahaya pada kendaraan yang dioperasikan.</li>

    <li>Tidak memberi informasi/tidak segera memberikan laporan kepada Atasannya atas segala kemungkinan mengenai kondisi/situasi yang dapat menimbulkan/mengakibatkan kecelakaan/cidera terhadap dirinya maupun orang lain dan/atau kerusakan material terhadap barang milik dan/atau kerugian bagi perusahaan.</li>

    <li>Membuang limbah Bahan Kimia Berbahaya/B3 (Oli, Grease, aki, dll) yang bukan tempatnya dan/atau menyebabkan kerusakan material atau kerugian bagi perusahaan.</li>

    <li>Menyebarkan berita-berita yang tidak benar di dalam lingkungan Perusahaan sehingga menimbulkan keresahan diantara sesama Karyawan dan mengakibatkan pekerjaan terganggu atau suasana kerja yang tidak kondusif.</li>

    <li>Merintangi petugas keamanan/keselamatan Perusahaan dalam menjalankan tugas pengamanan atau menolak diperiksa oleh petugas keamanan/keselamatan (K3) Perusahaan pada waktu sedang diadakan pemeriksaan/investigasi.</li>

    <li>Menggunakan peralatan/kendaraan/mesin/alat angkut/alat berat/sarana/mobil yang tidak aman untuk digunakan yang dapat membayakan diri sendiri dan/atau orang lain dan/atau mengakibatkan kerugian bagi perusahaan.</li>

    <li>Melakukan kanibalisasi pada peralatan/kendaraan/mesin/alat angkut/alat berat/sarana lainnya tanpa ijin Atasan.</li>

    <li>Merubah settingan peralatan/kendaraan/mesin/alat angkut/alat berat/sarana/mobil yang dapat membahayakan diri sendiri dan/atau orang lain dan/atau mengakibatkan kerugian bagi perusahaan.</li>

    <li>Memakirkan kendaraan/alat angkut/alat berat/sarana lainnya pada kondisi yang berbahaya atau memakirkan tidak sesuai prosedur, terkecuali darurat/emergency sebagaimana tercantum dalam SOP/Task Specific Procedure Emergency.</li>

    <li>Melepaskan/merusak alat peringatan/tanda bahaya pada alat yang bukan wewenangnya.</li>

    <li>Menempatkan barang atau peralatan kerja tidak pada tempatnya, bermain-main dengan peralatan kerja dan/atau perlengkapan keselamatan kerja atau memperlakukannya secara sembrono/ceroboh dan tidak semestinya sehingga dapat membahayakan diri sendiri dan/atau orang lain dan/atau menimbulkan kecelakaan/cidera maupun kerugian terhadap perusahaan.</li>

    <li>
        Mengoperasikan atau mengendarai kendaraan/alat angkut/alat berat/sarana lainnya:
        <ol class="list-huruf">
            <li>Tanpa memperhatikan atau tidak mematuhi rambu-rambu lalu lintas dan tanda-tanda lain (klakson, lampu sign, buggy whip, rotary lamp, dll) atau melanggar batas kecepatan yang telah ditetapkan.</li>
            <li>Yang bukan wewenangnya tanpa ijin Atasan yang dapat membahayakan diri sendiri dan/atau orang lain dan/atau mengakibatkan kecelakaan/cidera pada manusia dan/atau kerugian bagi Perusahaan.</li>
            <li>Melampui batas kecepatan, menyalip tidak sesuai prosedur yang ditetapkan sehingga dapat membahayakan diri sendiri dan/atau orang lain dan/atau menimbulkan kecelakaan/cidera maupun kerusakan material terhadap barang milik dan/atau kerugian bagi perusahaan.</li>
            <li>Sambil menggunakan telepon genggam/handphone.</li>
            <li>Tidak memberhentikan kendaraan/alat angkut/alat berat/sarana lainnya yang dikemudikannya pada saat diberikan rambu tanda “STOP”/melanggar rambu “STOP”.</li>
        </ol>
    </li>
    <li>Masih tetap tidak cakap dalam melakukan pekerjaannya meskipun telah dicoba ditempatkan pada beberapa jenis pekerjaan yang dianggap sesuai kemampuannya.</li>

    <li>Melalaikan kewajiban yang menjadi tanggung jawabnya sehingga dapat membahayakan diri sendiri dan/atau orang lain dan/atau menimbulkan kecelakaan/cidera maupun kerugian perusahaan.</li>

    <li>Tidak memasang tanda bahaya dan/atau alat pengaman keselamatan kerja atau melepaskan/memindahkan/mengabaikan tanda bahaya dan/atau alat pengaman keselamatan kerja yang telah dipasang orang lain tanpa ijin atau prosedur yang ditetapkan.</li>

    <li>Tidak memakai perlengkapan keselamatan, kesehatan kerja dan perlindungan kerja pada waktu melakukan pekerjaan sehingga mengakibatkan kecelakaan kerja dan/atau membahayakan orang lain maupun perusahaan.</li>

    <li>Mencoret-coret ruangan atau gedung di dalam lingkungan perusahaan.</li>
</ol>

<!-- PASAL 14 -->
<div class="section-pasal">Pasal 14</div>
<div class="subjudul-pasal">Kesalahan atau Pelanggaran dengan Sanksi PHK</div>

<ol>
    <li>
        Kesalahan atau pelanggaran yang dilakukan Karyawan yang dapat dikenakan sanksi Pemutusan Hubungan Kerja (PHK) berlaku untuk kategori sebagai berikut:
        <ol class="list-huruf">
            <li>Merokok dan/atau menyalakan api di tempat-tempat yang mudah meledak dan/atau tempat-tempat yang telah dipasang tanda “Dilarang Merokok/Menyalakan Api” dan oleh karena pelanggaran tersebut mengakibatkan kecelakaan/cidera terhadap dirinya maupun orang lain dan/atau kerusakan material terhadap barang milik dan/atau kerugian bagi Perusahaan.</li>
            <li>Menyalahgunakan kedudukannya/jabatan di dalam Perusahaan baik langsung maupun tidak langsung untuk memperoleh keuntungan pribadi maupun kekayaan diri dan oleh karena pelanggaran tersebut mengakibatkan kecelakaan/cidera terhadap dirinya maupun orang lain dan/atau kerusakan material terhadap barang milik dan/atau kerugian bagi Perusahaan.</li>
            <li>Mempunyai hubungan kerja pada Perusahaan lain baik secara langsung ataupun tidak langsung atau mempunyai usaha lain yang dapat mengganggu pelaksanaan tugasnya atau menjadi eksekutif/pengurus suatu organisasi tanpa ijin pimpinan Perusahaan, sehingga dapat menimbulkan pertentangan kepentingan (conflict of interest) dan oleh karena pelanggaran tersebut mengakibatkan kerugian bagi Perusahaan.</li>
            <li>Mengoperasikan peralatan/kendaraan/mesin/alat angkut/alat-berat/sarana lainnya secara sengaja/sembrono/ceroboh dan/atau tidak aman, dan/atau tidak sesuai prosedur yang ditetapkan, dan oleh karena pelanggaran tersebut mengakibatkan kecelakaan/cidera terhadap dirinya maupun orang lain dan/atau kerusakan material terhadap barang milik dan/atau kerugian bagi Perusahaan.</li>
            <li>Mengoperasikan atau memerintahkan pengoperasian peralatan/kendaraan/mesin/alat angkut/alat-berat/sarana lainnya yang rusak atau tidak layak/aman dan oleh karena pelanggaran tersebut mengakibatkan kecelakaan/cidera terhadap dirinya maupun orang lain dan/atau kerusakan material terhadap barang milik dan/atau kerugian bagi Perusahaan.</li>
            <li>Mengoperasikan kendaraan/mesin/alat angkut/alat-berat/sarana lainnya tanpa ijin (tidak memiliki simper yang masih berlaku/aktif) dan/atau memerintahkan orang lain yang tidak memiliki ijin/simper untuk mengoperasikan kendaraan/mesin/alat angkut/alat-berat/sarana lainnya dan oleh karena pelanggaran tersebut mengakibatkan kecelakaan/cidera terhadap dirinya maupun orang lain dan/atau kerusakan material terhadap barang milik dan/atau kerugian bagi Perusahaan.</li>
            <li>Berkelahi secara fisik dan/atau memukul dan/atau melakukan tindakan sewenang-wenang menyakiti/melukai/menyiksa secara fisik terhadap Bawahan, rekan sekerja, Atasan baik langsung maupun tidak langsung, Pimpinan Perusahaan di lingkungan Perusahaan.</li>
            <li>Melakukan sabotase atau perbuatan lain dalam bentuk apapun dan oleh karena pelanggaran tersebut mengakibatkan kecelakaan/cidera terhadap dirinya maupun orang lain dan/atau kerusakan material terhadap barang milik dan/atau kerugian bagi Perusahaan.</li>
            <li>Membawa senjata tajam, senjata api, bahan peledak ke dalam lingkungan Perusahaan tanpa ijin dari Pimpinan Perusahaan dan/atau pihak yang berwajib.</li>
            <li>Melakukan penipuan, pencurian, atau penggelapan barang dan/atau uang milik Perusahaan.</li>
            <li>Melakukan pemalsuan apapun bentuknya dan/atau memberikan keterangan palsu atau yang dipalsukan baik dalam hal berkaitan dengan dokumen maupun pada saat investigasi atas kejadian atau kecelakaan sehingga merugikan Perusahaan.</li>
            <li>Bermain-main atau bercanda pada waktu bekerja dan oleh karena pelanggaran tersebut mengakibatkan kecelakaan/cidera terhadap dirinya maupun orang lain dan/atau kerusakan material terhadap barang milik dan/atau kerugian bagi Perusahaan.</li>
            <li>Mabuk, meminum minuman keras yang memabukkan, memakai dan/atau mengedarkan narkotika, psikotropika, dan zat adiktif lainnya di lingkungan kerja.</li>
            <li>Melakukan perbuatan asusila dan/atau pelecehan seksual terhadap orang lain dan/atau perjudian di lingkungan kerja.</li>
            <li>Menyerang, menganiaya, mengancam, atau mengintimidasi teman sekerja atau Pimpinan Perusahaan di lingkungan kerja.</li>
            <li>Membujuk teman sekerja/Atasan untuk melakukan perbuatan yang bertentangan dengan Peraturan perundang-undangan.</li>
            <li>Dengan ceroboh atau sengaja merusak atau membiarkan dalam keadaan bahaya barang milik Perusahaan yang menimbulkan kerugian bagi Perusahaan.</li>
            <li>Membongkar atau membocorkan rahasia Perusahaan yang seharusnya dirahasiakan kecuali untuk kepentingan Negara.</li>
            <li>Memalsukan surat-surat dokumen, surat keterangan dokter, resep dokter, kwitansi, surat-surat atau data-data yang berhubungan dengan perusahaan lainnya.</li>
            <li>Mengadakan rapat, pidato, propaganda, atau menempelkan selebaran yang mengganggu ketertiban dan keamanan di lingkungan perusahaan.</li>
            <li>Dengan sengaja tanpa alasan yang dapat diterima atau tanpa ijin Atasan langsungnya memindahkan atau menyimpan barang milik Perusahaan di suatu tempat yang tidak semestinya sebagai usaha pencurian/penggelapan dan/atau membantu pencurian/penggelapan.</li>
            <li>Melakukan perbuatan lainnya di lingkungan Perusahaan yang diancam pidana penjara 5 (lima) tahun atau lebih.</li>
        </ol>
    </li>

    <li>
        Kesalahan atau pelanggaran berat sebagaimana dimaksud dalam pasal 14 ayat 1 harus didukung dengan bukti sebagai berikut:
        <ol class="list-huruf">
            <li>Karyawan tertangkap tangan.</li>
            <li>Ada pengakuan dari Karyawan yang bersangkutan.</li>
            <li>Bukti lain berupa laporan kejadian yang dibuat oleh pihak yang berwenang di Perusahaan dan didukung oleh sekurang-kurangnya 2 (dua) orang saksi.</li>
            <li>Kesalahan berat yang mengadopsi dari UU 13 tahun 2003 pasal 158, apabila ada unsur pidananya harus ada inkrah Putusan Pengadilan terlebih dahulu berdasarkan Surat Edaran Menteri Tenaga Kerja dan Transmigrasi RI Nomor: SE.13/MEN/SJ-HK/I/2005 tentang Putusan Mahkamah Konstitusi atas Hak Uji Materiil Undang-Undang Nomor 13 Tahun 2003 tentang Ketenagakerjaan Terhadap Undang-Undang Dasar Negara RI Tahun 1945.</li>
        </ol>

    </li>
</ol>

<div class="page-break"></div>

<!-- PASAL 15 -->
<div class="section-pasal">Pasal 15</div>
<div class="subjudul-pasal">Pengakhiran Perjanjian</div>

<p>
    Sesuai dengan sifat dari Perjanjian ini yang jangka waktunya telah ditentukan terlebih dahulu,
    maka dengan berakhirnya hubungan kerja ini tidak menimbulkan kewajiban kepada perusahaan
    untuk membayar kompensasi apapun kepada Karyawan, atas sebab:
</p>

<ol>
    <li>Karyawan meninggal dunia.</li>
    <li>Berakhirnya jangka waktu perjanjian.</li>
    <li>Karyawan melanggar tata tertib kerja dan atau tata tertib kerja yang dapat dikenakan sanksi PHK.</li>
    <li>Karyawan mengundurkan diri atas kemauan sendiri.</li>
    <li>Terhadap ketentuan butir 4 (empat) pada ayat ini maka kepada karyawan diwajibkan membayar ganti rugi terhadap segala biaya kerugian yang timbul atas keputusan tersebut sebesar sisa kontrak kerja dan biaya lainnya.</li>
</ol>

<!-- PASAL 16 -->
<div class="section-pasal">Pasal 16</div>
<div class="subjudul-pasal">Pilihan Hukum</div>

<ol>
    <li>Perjanjian ini tunduk pada hukum dan peraturan Perundang-undangan Republik Indonesia.</li>
    <li>Para pihak sepakat untuk menyelesaikan segala perselisihan yang timbul sehubungan dengan pelaksanaan perjanjian ini dengan cara musyawarah untuk mufakat.</li>
    <li>Dalam musyawarah untuk mufakat sebagaimana disebut dalam ayat dua (2) Pasal ini tidak dapat menyelesaikan perselisihan, maka Para Pihak setuju untuk menyelesaikan perselisihan tersebut melalui Lembaga yang telah ditetapkan oleh Pemerintah.</li>
</ol>

<div class="page-break"></div>

<!-- PASAL 17 -->
<div class="section-pasal">Pasal 17</div>
<div class="subjudul-pasal">Lain-Lain</div>

<ol>
    <li>Ketentuan Penerimaan Karyawan ini tunduk pada ketentuan Peraturan Perusahaan dan ketentuan perundangan ketenagakerjaan.</li>
    <li>Perjanjian ini tidak dapat diubah, ditambah dan atau dialihkan tanpa persetujuan secara tertulis oleh Para Pihak.</li>
    <li>Hal-hal yang belum diatur dalam perjanjian ini atau kesepakatan/perjanjian tambahan (addendum) yang akan dibuat kemudian oleh para pihak merupakan bagian yang integral dan tidak dapat terpisahkan dari perjanjian ini.</li>
</ol>

<p>
    Demikian Perjanjian ini, setelah terbilang dan diteliti dan dimengerti, dalam keadaan sadar, sehat jasmani dan rohani, tanpa paksaan maupun tekanan dari pihak manapun, ditandatangani oleh kedua pihak pada hari dan tanggal yang tertera pada permulaan perjanjian kerja ini.
</p>

<!-- Tabel tanda tangan dengan kotak -->
<table style="width:100%; margin-top:50px; text-align:center; border-collapse:collapse;">
    <tr>
        <td style="border:1px solid #000; width:50%; padding:10px;"><b>PIHAK PERTAMA</b></td>
        <td style="border:1px solid #000; width:50%; padding:10px;"><b>PIHAK KEDUA/KARYAWAN</b></td>
    </tr>
    <tr>
        <td style="border:1px solid #000; height:100px;"></td> <!-- ruang untuk tanda tangan -->
        <td style="border:1px solid #000; height:100px;"></td>
    </tr>
    <tr>
        <td style="border:1px solid #000; padding:10px;"><strong>${data.nama_sign}</strong></td>
        <td style="border:1px solid #000; padding:10px;"><strong>${data.nama_karyawan}</strong></td>
    </tr>
</table>

<p style="text-align:center; margin-top:50px;">
    Taliabu, ${data.date}<br>
    Mengetahui/Mengesahkan,
</p>

</body>
</html>

      `
    ;

    // --- generate PDF ---
    var file = { content: html };
    // var options = { format: 'A4', printBackground: true };
    let options = {
        format: 'A4',
        printBackground: true,
        displayHeaderFooter: true,
        footerTemplate: `
            <div style="
                width:100%;
                border-top:1px solid #4b4b4bff;
                padding-top:3px;
                font-size:8px;
            ">
                <div style="margin-left:20px;">
                    <span class="pageNumber"></span> | Page
                </div>
            </div>
        `,
        headerTemplate: "<div></div>",  // header kosong
        margin: {
            top: "40px",
            bottom: "50px"
        }
    };

    var buffer = await pdf.generatePdf(file, options);

    res.setHeader('Content-Type', 'application/pdf');
    res.send(buffer);

  } catch (err) {
    console.error('PDF Error:', err);
    res.status(500).send('Gagal generate PDF: ' + err.message);
  }
};