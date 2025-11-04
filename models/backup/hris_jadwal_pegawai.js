const db = require('../../utils/db');
const moment = require('moment');
const PDFDocument = require('pdfkit');
const { getUserId, hakakses_user } = require('../../utils/asyncContext');  // ambil id_users
const { sendEmail } = require('../../utils/mailer');
const { sendWhatsapp } = require("../../utils/fonnte");
const QRCode = require('qrcode');
const CodeGenerator = require('../../utils/generateCode');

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

exports.getData = async (data = {}) => {
  const hakakses = await hakakses_user() || [];  // <-- pakai nama lain
  // console.log(hakakses);
  
  let where = '';
  if (data.is_active) {
    where = ` AND a.is_active IN (${data.is_active})`;
  }

  const rows = await queryAsync(
    `SELECT 
      a.*,
      FORMAT(tanggal_awal, "dd MMM yyyy") tanggal_awal, 
      FORMAT(tanggal_akhir, "dd MMM yyyy") tanggal_akhir, 
      b.nama pola_shift,
      c.kode nrp,
      c.nama pegawai
    FROM hris_jadwal_pegawai a
    LEFT JOIN hris_pola_shift b on b.id = id_hris_pola_shift
    LEFT JOIN pegawai_m c on c.id = id_pegawai_m
    WHERE 1 ${where}
    ORDER BY a.id ASC`
  );

  return { hris_jadwal_pegawai_table: rows };
};

// Ambil satu data untuk edit
exports.getDataById = async (id) => {
  const rows = await queryAsync('SELECT * FROM hris_jadwal_pegawai WHERE id = ?', [id]);
  return rows[0];
};

// Insert data baru
exports.insertData = async (data, userId) => {
  var { start_at} = data;

  // 1. Insert data dulu
  const insert_data = {
    created_by: userId,
    start_at: start_at,
    id_hris_pola_shift: data.id_hris_pola_shift,
    id_pegawai_m: data.id_pegawai_m,
    siklus: data.siklus,
    keterangan: data.keterangan,
    tanggal_awal: moment(data.tanggal_awal, 'DD MMM YYYY').format('YYYY-MM-DD'),
    tanggal_akhir: moment(data.tanggal_akhir, 'DD MMM YYYY').format('YYYY-MM-DD'),
  };

  const result = await queryAsync(`INSERT INTO hris_jadwal_pegawai SET ?`, [insert_data]);
  const insertId = result.insertId;

  // 2. Generate kode otomatis setelah insert
  try {
    const generator = new CodeGenerator('hris_jadwal_pegawai'); // cukup nama tabel
    await generator.generate(insertId, { state: 1 }); // state 1 itu untuk generate kode | state 0 tidak generate kode atau bisa hapus saja coding generate codenya
  } catch (err) {
    console.error('Generate kode gagal:', err);
  }

  return { id: result.insertId, table: 'hris_jadwal_pegawai' };
};


// Update data yang sudah ada
exports.updateData = async (id, data) => {
  var { start_at} = data;

  // 1. update data dulu
  const update_data = {
    start_at: start_at,
    id_hris_pola_shift: data.id_hris_pola_shift,
    id_pegawai_m: data.id_pegawai_m,
    siklus: data.siklus,
    keterangan: data.keterangan,
    tanggal_awal: moment(data.tanggal_awal, 'DD MMM YYYY').format('YYYY-MM-DD'),
    tanggal_akhir: moment(data.tanggal_akhir, 'DD MMM YYYY').format('YYYY-MM-DD'),
  };

  // Jalankan query update dengan prepared statement SET ?
  const sql = `UPDATE hris_jadwal_pegawai SET ? WHERE id = ?`;
  await queryAsync(sql, [update_data, id]);
  
  return { id, table: 'hris_jadwal_pegawai' };
};

// Hapus data permanen
exports.deleteData = async (id) => {
  await queryAsync('DELETE FROM hris_jadwal_pegawai WHERE id = ?', [id]);
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.nonaktifData = async (id) => {
  await queryAsync('UPDATE hris_jadwal_pegawai SET is_active = 0 WHERE id = ?', [id]);
  return { id, table: 'hris_jadwal_pegawai' };
};

// Nonaktifkan data (ubah is_active jadi 0)
exports.aktifkanData = async (id) => {
  await queryAsync('UPDATE hris_jadwal_pegawai SET is_active = 1 WHERE id = ?', [id]);
};

// select2_hris_jadwal_pegawai
exports.select2_hris_jadwal_pegawai = async () => {
  const rows = await queryAsync(`
    SELECT 
      a.id,
      a.nama nama
    FROM hris_jadwal_pegawai a
    WHERE a.is_active = 1
    ORDER BY a.nama ASC
  `);
  return { select2_hris_jadwal_pegawai: rows };
};

// Update hak akses permission
exports.generateJadwal = async ({ id}) => {
  var row = await queryAsync(`
    SELECT
      a.id_pegawai_m,
      FORMAT(tanggal_awal, "yyyy-MM-dd") tanggal_awal,
      FORMAT(tanggal_akhir, "yyyy-MM-dd") tanggal_akhir
    FROM hris_jadwal_pegawai a
    WHERE a.id = ${id}
  `);

  var delete_jadwal = await queryAsync(`
    DELETE FROM hris_jadwal_hasil
    WHERE id_pegawai_m IN (${row[0].id_pegawai_m}) AND tanggal BETWEEN "${row[0].tanggal_awal}" AND "${row[0].tanggal_akhir}"
  `);

  try {
      await queryAsync(
          `INSERT INTO hris_jadwal_hasil (
            tanggal,
            id_pegawai_m,
            id_hris_shift_m,
            nama,
            jam_awal,
            jam_akhir,
            jam_awal_istirahat,
            jam_akhir_istirahat,
            menit_toleransi_awal_in,
            menit_toleransi_awal_out,
            menit_toleransi_akhir_in,
            menit_toleransi_akhir_out,
            tanggaljam_awal_t1,
            tanggaljam_awal,
            tanggaljam_awal_t2,
            tanggaljam_akhir_t1,
            tanggaljam_akhir,
            tanggaljam_akhir_t2,
            tanggaljam_awal_istirahat,
            tanggaljam_akhir_istirahat
          )
          WITH RECURSIVE tanggal_range AS (
            SELECT 
              a.id,
              a.tanggal_awal AS tanggal
            FROM hris_jadwal_pegawai a
            WHERE a.id = ${id}

            UNION ALL

            SELECT 
              tr.id,
              DATE_ADD(tr.tanggal, INTERVAL 1 DAY)
            FROM tanggal_range tr
            LEFT JOIN hris_jadwal_pegawai a ON a.id = tr.id
            WHERE DATE_ADD(tr.tanggal, INTERVAL 1 DAY) <= a.tanggal_akhir
          )

          SELECT 
            tr.tanggal,
            a.id_pegawai_m,
            e.id AS id_hris_shift_m,
            e.nama,
            e.jam_awal,
            e.jam_akhir,
            e.jam_awal_istirahat,
            e.jam_akhir_istirahat,
            e.menit_toleransi_awal_in,
            e.menit_toleransi_awal_out,
            e.menit_toleransi_akhir_in,
            e.menit_toleransi_akhir_out,
            
            DATE_SUB(TIMESTAMP(tr.tanggal, e.jam_awal), INTERVAL e.menit_toleransi_awal_in MINUTE) AS tanggaljam_awal_t1,
            TIMESTAMP(tr.tanggal, e.jam_awal) AS tanggaljam_awal,
            DATE_ADD(TIMESTAMP(tr.tanggal, e.jam_awal), INTERVAL e.menit_toleransi_awal_out MINUTE) AS tanggaljam_awal_t2,
            
            DATE_SUB(TIMESTAMP(tr.tanggal, e.jam_akhir), INTERVAL e.menit_toleransi_akhir_in MINUTE) AS tanggaljam_akhir_t1,
            TIMESTAMP(tr.tanggal, e.jam_akhir) AS tanggaljam_akhir,
            DATE_ADD(TIMESTAMP(tr.tanggal, e.jam_akhir), INTERVAL e.menit_toleransi_akhir_out MINUTE) AS tanggaljam_akhir_t2,

            -- TIMESTAMP(tr.tanggal, e.jam_akhir) AS tanggaljam_akhir,
            TIMESTAMP(tr.tanggal, e.jam_awal_istirahat) AS tanggaljam_awal_istirahat,
            TIMESTAMP(tr.tanggal, e.jam_akhir_istirahat) AS tanggaljam_akhir_istirahat
          FROM tanggal_range tr
          LEFT JOIN hris_jadwal_pegawai a ON a.id = tr.id
          LEFT JOIN hris_pola_shift b ON b.id = a.id_hris_pola_shift
          LEFT JOIN hris_pola_shift_jam d 
            ON d.id_hris_pola_shift = b.id AND d.is_active = 1
            AND d.urutan = (
              -- hitung urutan shift berdasarkan selisih hari
              (DATEDIFF(tr.tanggal, a.tanggal_awal) % (
                SELECT COUNT(*) 
                FROM hris_pola_shift_jam 
                WHERE id_hris_pola_shift = b.id AND is_active = 1
              )) + 1
            )
          LEFT JOIN hris_shift_m e ON e.id = d.id_hris_shift_m
          ORDER BY tr.tanggal;
          `
      );

      // selalu return object, mirip getData
      return { success: true };
  } catch (error) {
      console.error('Error update permission:', error);
      return { success: false, error: error.message };
  }
};