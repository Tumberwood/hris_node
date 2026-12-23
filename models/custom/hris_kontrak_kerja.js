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
    where = `WHERE a.is_active IN (${data.is_active}) AND a.is_kandidat = 1`;
  }
  
  if (data.status) {
      where += ` AND a.is_confirm IN (${data.status})`;
  }

  const rows = await queryAsync(`
  SELECT 
    a.*,
    DATE_FORMAT(a.tanggal_mulai, '%d %b %Y') tgl_mulai,
    DATE_FORMAT(a.tanggal_selesai, '%d %b %Y') tgl_selesai,
    atasan_l.nama_karyawan atasan_l,
    atasan_tl.nama_karyawan atasan_tl,
    ttd.nama_karyawan tanda_tangan,
    b.nama_jabatan jabatan,
    d.nama_cabang cabang,
    nama_status_karyawan status_karyawan,
    m_karyawan.nama_karyawan kandidat
  FROM hris_kontrak_kerja a
  JOIN m_karyawan atasan_l ON atasan_l.id = a.id_m_karyawan_atasan_l
  LEFT JOIN m_karyawan atasan_tl ON atasan_tl.id = a.id_m_karyawan_atasan_tl
  JOIN m_karyawan ON m_karyawan.id = a.id_m_karyawan
  JOIN m_jabatan b ON b.id = a.id_m_jabatan
  JOIN m_cabang d ON d.id = a.id_m_cabang
  JOIN m_status_karyawan  ON m_status_karyawan.id = a.id_m_status_karyawan
  
  JOIN hris_sign_kontrak ON hris_sign_kontrak.id = a.id_hris_sign_kontrak
  JOIN m_karyawan ttd ON ttd.id = hris_sign_kontrak.id_m_karyawan
  ${where}
  ORDER BY a.id ASC
  `);
  return { hris_kontrak_kerja_table: rows };
};

// Ambil satu data untuk edit
exports.getDataById = async (id) => {
  const rows = await queryAsync('SELECT * FROM hris_kontrak_kerja WHERE id = ?', [id]);
  return rows[0];
};

// Insert data baru dan generate kode otomatis
exports.insertData = async (data, userId) => {
  var { start_at} = data;

  //SELECT yg bertanda tangan
  // const sign_kontrak = await queryAsync(`
  //   SELECT //     a.id,
  //     a.id_m_karyawan,
  //     a.tanggal
  //   FROM hris_sign_kontrak a
  //   WHERE a.id_m_cabang = ?
  //   ORDER BY a.tanggal DESC
  // `, [
  //   data.id_m_cabang
  // ]);

  // const id_hris_sign_kontrak = sign_kontrak[0]?.id ?? 0;

  // 1. Insert data dulu
  const insert_data = {
    created_by: userId,
    start_at: start_at,
    id_hris_sign_kontrak: data.id_hris_sign_kontrak,

    is_kandidat: 1,
    id_m_karyawan: data.id_m_karyawan,
    id_m_divisi: data.id_m_divisi,
    id_m_departement: data.id_m_departement,
    id_m_level_karyawan: data.id_m_level_karyawan,
    id_m_jabatan: data.id_m_jabatan,
    id_m_cabang: data.id_m_cabang,
    id_m_status_karyawan: data.id_m_status_karyawan,
    jenis: data.jenis,
    tanggal_mulai: moment(data.tanggal_mulai, 'DD MMM YYYY').format('YYYY-MM-DD'),

    tanggal_selesai: data.tanggal_selesai
    ? moment(data.tanggal_selesai, 'DD MMM YYYY').format('YYYY-MM-DD')
    : null,

    id_m_karyawan_atasan_l: data.id_m_karyawan_atasan_l,
    id_m_karyawan_atasan_tl: data.id_m_karyawan_atasan_tl ?? '0',
    id_m_kota_poh: data.id_m_kota_poh,
    keterangan: data.keterangan,
  };

  const columns = Object.keys(insert_data).join(', ');
  const placeholders = Object.keys(insert_data).map(() => '?').join(', ');
  const values = Object.values(insert_data);

  const sql = `INSERT INTO hris_kontrak_kerja (${columns}) VALUES (${placeholders})`;
  const result = await queryAsync(sql, values);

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

  //SELECT yg bertanda tangan
  // const sign_kontrak = await queryAsync(`
  //   SELECT //     a.id,
  //     a.id_m_karyawan,
  //     a.tanggal
  //   FROM hris_sign_kontrak a
  //   WHERE a.id_m_cabang = ?
  //   ORDER BY a.tanggal DESC
  // `, [
  //   data.id_m_cabang
  // ]);

  // const id_hris_sign_kontrak = sign_kontrak[0]?.id ?? 0;

  // 1. update data dulu
  const update_data = {
    start_at: start_at,
    id_hris_sign_kontrak: data.id_hris_sign_kontrak,

    id_m_karyawan: data.id_m_karyawan,
    id_m_divisi: data.id_m_divisi,
    id_m_departement: data.id_m_departement,
    id_m_level_karyawan: data.id_m_level_karyawan,
    id_m_jabatan: data.id_m_jabatan,
    id_m_cabang: data.id_m_cabang,
    id_m_status_karyawan: data.id_m_status_karyawan,
    jenis: data.jenis,
    tanggal_mulai: moment(data.tanggal_mulai, 'DD MMM YYYY').format('YYYY-MM-DD'),
    
    tanggal_selesai: data.tanggal_selesai
    ? moment(data.tanggal_selesai, 'DD MMM YYYY').format('YYYY-MM-DD')
    : null,

    id_m_karyawan_atasan_l: data.id_m_karyawan_atasan_l,
    id_m_karyawan_atasan_tl: data.id_m_karyawan_atasan_tl ?? '0',
    id_m_kota_poh: data.id_m_kota_poh,
    keterangan: data.keterangan,
  };

  const setClause = Object.keys(update_data).map(key => `${key} = ?`).join(', ');
  const values = [...Object.values(update_data), id];

  const sql = `UPDATE hris_kontrak_kerja SET ${setClause} WHERE id = ?`;
  await queryAsync(sql, values);
  return { id, table: 'hris_kontrak_kerja' };
};

// Hapus data permanen
exports.deleteData = async (id) => {
  await queryAsync('DELETE FROM hris_kontrak_kerja WHERE id = ?', [id]);
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.nonaktifData = async (id) => {
  await queryAsync('UPDATE hris_kontrak_kerja SET is_active = 0 WHERE id = ?', [id]);
  return { id, table: 'hris_kontrak_kerja' };
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.aktifkanData = async (id) => {
  await queryAsync('UPDATE hris_kontrak_kerja SET is_active = 1 WHERE id = ?', [id]);
};

exports.confirm = async (data = {}) => {
  // 🚫 dicegah agar tidak dipanggil loadAllModelFunctions
  if (!data || Object.keys(data).length === 0) {
    return {
      success: false,
      message: 'Data kosong'
    };
  }

  const {
    id,
    id_m_karyawan,
    id_m_kota_poh,
    id_m_cabang,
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
      SET 
        tanggal_confirm = NOW(),
        is_confirm = 1
      WHERE id = ?
    `;
    const params_kontrak = [id];
    const confirm_kontrak = await queryAsync(qu_kontrak, params_kontrak);

    if (!confirm_kontrak || confirm_kontrak.affectedRows === 0) {
      return {
        success: false,
        message: 'Data kontrak tidak ditemukan / tidak terupdate',
        debug: { sql: qu_kontrak, params: params_kontrak }
      };
    }
    
    var qs_kode_kontrak = `
      SELECT
        o.id_m_cabang,
        o.id_m_status_karyawan,

        CONCAT(
            RIGHT('0000' + CAST(COUNT(o.id) AS VARCHAR(10)), 4),
            '/PSG/HRD-',
            c.kode COLLATE DATABASE_DEFAULT,
            '/',
            b.nama_status_karyawan COLLATE DATABASE_DEFAULT,
            '/',
            CASE MONTH(NOW())
                WHEN 1 THEN 'I'
                WHEN 2 THEN 'II'
                WHEN 3 THEN 'III'
                WHEN 4 THEN 'IV'
                WHEN 5 THEN 'V'
                WHEN 6 THEN 'VI'
                WHEN 7 THEN 'VII'
                WHEN 8 THEN 'VIII'
                WHEN 9 THEN 'IX'
                WHEN 10 THEN 'X'
                WHEN 11 THEN 'XI'
                WHEN 12 THEN 'XII'
            END,
            '/',
            YEAR(NOW())
        ) AS kode_kontrak
    FROM hris_kontrak_kerja o
    JOIN m_status_karyawan b ON b.id = o.id_m_status_karyawan
    JOIN m_cabang c ON c.id = o.id_m_cabang
    WHERE
        YEAR(o.tanggal_confirm) = YEAR(NOW())
        AND MONTH(o.tanggal_confirm) = MONTH(NOW())
        AND o.id_m_cabang = '${id_m_cabang}'
        AND o.id_m_status_karyawan = '${id_m_status_karyawan}'
    GROUP BY
        o.id_m_cabang,
        o.id_m_status_karyawan,
        c.kode,
        b.nama_status_karyawan
    `;
    const rs_kode_kontrak = await queryAsync(qs_kode_kontrak);

    const kode_kontrak = rs_kode_kontrak.recordset[0].kode_kontrak;
    
    const qu_kode_kontrak = await queryAsync(
      `UPDATE hris_kontrak_kerja
      SET 
        kode = ?
      WHERE id = ?`
      , [kode_kontrak, id]
    );

    // ==================================
    // ACTIVITY LOG CONFIRM KONTRAK KERJA
    // ==================================
    
    const [kontrak] = await queryAsync(`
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

    await queryAsync(sql_log, params_log);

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

    const confirm_karyawan = await queryAsync(qu_karyawan, params_karyawan);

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
    const [karyawan] = await queryAsync(`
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
    }    // =====================
    // INSERT PERGERAKAN
    // =====================
    const insert_data = {
      created_by: data.userId,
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
    const insert_pergerakan = await queryAsync(sql_insert, values);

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


// select2_m_lanjut_kontrak
// data-url="/api/data/hris_kontrak_kerja/select2_m_lanjut_kontrak"
exports.select2_m_lanjut_kontrak = async (data = {}) => {

  const search = (data.search || '').trim();
  const selectedId = data.id || null;

  const page   = Number(data.page) || 1;
  const limit  = 20;
  const offset = (page - 1) * limit;

  const rows = await db.query(`

      SELECT
          a.id AS id,
          a.kode AS nama
      FROM hris_kontrak_kerja a
      WHERE
            (
                (
                    a.is_active = 1
                    AND a.kelanjutan_kontrak = 'Lanjut Kontrak'
                    AND a.is_kandidat = 1

                    AND NOT EXISTS (
                        SELECT 1
                        FROM hris_rekomendasi_kontrak b
                        WHERE b.id_hris_kontrak_kerja = a.id
                          AND b.is_active = 1
                    )
                )
                OR a.id = ?
            )

        AND (
              a.kode LIKE CONCAT('%', ?, '%')
              OR a.id = ?
        )

      ORDER BY a.kode ASC
      LIMIT ? OFFSET ?

  `, [selectedId, search, search, limit, offset]);

  return { select2_m_lanjut_kontrak: rows };
};

exports.qs_kontrak = async ({ id}) => {
  if (id > 0) {
    var row = await queryAsync(`
      SELECT
        *
      FROM hris_kontrak_kerja a 
      WHERE a.id = ${id} AND a.is_active = 1 
    `);
    // console.log(row);
    // console.log(row.recordset);
    
    return { success: true, data: row.recordset['0'] };
  }
};

// select2_m_rekomendasi_kontrak
// data-url="/api/data/hris_kontrak_kerja/select2_m_rekomendasi_kontrak"
exports.select2_m_rekomendasi_kontrak = async (data = {}) => {

  const search = (data.search || '').trim();
  const selectedId = data.id || null;

  const page   = Number(data.page) || 1;
  const limit  = 20;
  const offset = (page - 1) * limit;

  const result = await queryAsync(`
      
      SELECT
          b.id AS id,
          b.kode AS nama
      FROM hris_kontrak_kerja b
      WHERE
        (
          (
            EXISTS (
                SELECT 1
                FROM hris_rekomendasi_kontrak a
                WHERE a.id_hris_kontrak_kerja = b.id
                  AND a.is_active = 1
                  AND a.is_confirm = 1
            )

            AND NOT EXISTS (
                SELECT 1
                FROM hris_kontrak_kerja c
                WHERE c.id_hris_kontrak_kerja = b.id
            )
          )
          OR b.id = ?
        )

        AND (
              b.kode LIKE CONCAT('%', ?, '%')
              OR b.id = ?
        )

      ORDER BY b.kode ASC
      LIMIT ? OFFSET ?

  `, [selectedId, search, search, limit, offset]);

  return {
    select2_m_rekomendasi_kontrak: result.recordset
  };
};
