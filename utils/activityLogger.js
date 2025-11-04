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
      let jsonData = dataRows ? JSON.stringify(dataRows) : '{}';

      let startOn;
      
      // Ambil start_on dari field start_at
      if (kode == "NONAKTIF" || kode == "ACTIVATE") {
        // start_on = now() juga kalau Nonaktif
        startOn = moment().utcOffset(7);
      } else {
        // Ambil start_on dari field start_at
        // startOn = dataRows && dataRows.start_at ? moment(dataRows.start_at) : null;

        startOn = dataRows && dataRows.start_at ? moment(dataRows.start_at).utcOffset(7) : null;
      }

      const finishOn = moment().utcOffset(7); // sekarang

      // Hitung durasi_detik
      var durasiDetik = startOn ? finishOn.diff(startOn, 'seconds') : null;
      durasiDetik = Math.max(durasiDetik, 0);

      // Gabungkan keterangan manual dan data json
      const fullKeterangan = keterangan
        ? `${keterangan} | Data: ${jsonData} | Durasi: ${durasiDetik || 0} detik`
        : `Data: ${jsonData} | Durasi: ${durasiDetik || 0} detik`;

      const sql = `
        INSERT INTO activity_log 
        (id_transaksi, kode, nama, keterangan, created_by, username, start_on, finish_on, created_on, durasi_detik)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?,?)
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

  // Helper: ambil satu baris data berdasar primary key id
  async getRowData(id) {
    if (!id || id === 0) return null;

    // Berhati-hati agar nama tabel valid dan tidak inject sql langsung (disarankan whitelist)
    const sql = `SELECT * FROM \`${this.tableName}\` WHERE id = ? `;
    const rows = await queryAsync(sql, [id]);
    return rows[0] || null;
  }
}

// Helper untuk query async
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

module.exports = ActivityLogger;
