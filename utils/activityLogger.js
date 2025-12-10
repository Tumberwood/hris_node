const db = require('./db');
const moment = require('moment');

class ActivityLogger {
  constructor(tableName, locals = {}) {
    this.tableName = tableName;
    this.created_by = locals.userId || null;
    this.username = locals.userName || null;
  }

  async log(kode, id_transaksi = 0, keterangan = '') {
    try {
      // Ambil data baris sesuai id_transaksi
      const dataRows = await this.getRowData(id_transaksi);
      const jsonData = dataRows ? JSON.stringify(dataRows) : '{}';

      let startOn;
      if (kode === 'NONAKTIF' || kode === 'ACTIVATE') {
        startOn = moment().utcOffset(7);
      } else {
        startOn = dataRows && dataRows.start_at
          ? moment.utc(dataRows.start_at)
          : null;
      }

      var finishOn = moment().utcOffset(7);
      // console.log('startOn: '+startOn);
      // console.log('finishOn: '+finishOn);
      // console.log('startOn tgl: '+startOn.format('YYYY-MM-DD HH:mm:ss'));
      // console.log('finishOn tgl: '+finishOn.format('YYYY-MM-DD HH:mm:ss'));

      var query_durasi = `
          SELECT DATEDIFF(
              SECOND,
              CAST('${startOn.format('YYYY-MM-DD HH:mm:ss')}' AS DATETIME),
              CAST('${finishOn.format('YYYY-MM-DD HH:mm:ss')}' AS DATETIME)
          ) AS selisih_detik;
      `;
      
      var result_durasi = await queryAsync(query_durasi);
      var durasiDetik = result_durasi?.recordset?.[0]?.selisih_detik ?? 0;

      const fullKeterangan = keterangan
        ? `${keterangan} | Data: ${jsonData} | Durasi: ${durasiDetik} detik`
        : `Data: ${jsonData} | Durasi: ${durasiDetik} detik`;

      // ✅ SQL Server pakai tanda [ ] bukan ` `
      const sql = `
        INSERT INTO [activity_log] 
        ([id_transaksi], [kode], [nama], [keterangan], [created_by], [username], [start_on], [finish_on], [created_on], [durasi_detik])
        VALUES (@p0, @p1, @p2, @p3, @p4, @p5, @p6, @p7, @p8, @p9)
      `;

      const params = [
        id_transaksi,
        kode,
        this.tableName,
        fullKeterangan,
        this.created_by,
        this.username,
        startOn ? startOn.format('YYYY-MM-DD HH:mm:ss') : null,
        finishOn.format('YYYY-MM-DD HH:mm:ss'),
        finishOn.format('YYYY-MM-DD HH:mm:ss'),
        durasiDetik
      ];

      await queryAsync(sql, params);
    } catch (err) {
      console.error('[ActivityLogger] Gagal log activity:', err);
    }
  }

  // Ambil satu baris data dari tabel
  async getRowData(id) {
    if (!id || id === 0) return null;

    // Default column id
    let keyColumn = "id";

    try {
      // Cek apakah kolom "id" ada di tabel
      const checkColSql = `
        SELECT COLUMN_NAME
        FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_NAME = @p0 AND COLUMN_NAME = 'id'
      `;
      const check = await queryAsync(checkColSql, [this.tableName]);

      // Jika kolom id tidak ditemukan, cari kolom kunci lain
      if (!check.recordset.length) {
        // cari kolom yang diawali 'kd_'
        const altSql = `
          SELECT TOP 1 COLUMN_NAME
          FROM INFORMATION_SCHEMA.COLUMNS
          WHERE TABLE_NAME = @p0 AND COLUMN_NAME LIKE 'kd_%'
        `;
        const alt = await queryAsync(altSql, [this.tableName]);
        if (alt.recordset.length) keyColumn = alt.recordset[0].COLUMN_NAME;
      }

      // Query utama ambil baris
      const sql = `SELECT * FROM [${this.tableName}] WHERE [${keyColumn}] = @p1`;
      const rows = await queryAsync(sql, [this.tableName, id]);
      return rows.recordset && rows.recordset[0] ? rows.recordset[0] : null;

    } catch (err) {
      console.error("Error getRowData:", err);
      return null;
    }
  }

}

// Helper async query untuk SQL Server
async function queryAsync(sql, params = []) {
  const pool = await db.getPool();
  const request = pool.request();

  // Binding parameter dengan @p0, @p1, dst.
  params.forEach((p, i) => {
    request.input(`p${i}`, p);
  });

  const result = await request.query(sql);

  // Kalau INSERT, ambil ID terakhir
  if (/^\s*insert/i.test(sql)) {
    const idResult = await pool.request().query('SELECT SCOPE_IDENTITY() AS insertId');
    result.insertId = idResult.recordset[0].insertId;
  }

  return result;
}

module.exports = ActivityLogger;
