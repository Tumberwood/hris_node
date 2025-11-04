const db = require('./db'); // instance mysql
const moment = require('moment'); // untuk manipulasi tanggal

class CodeGenerator {
  constructor(tableName, locals = {}) {
    this.tableName = tableName;           // nama table
    this.userCabang = locals.kodemhcabang || ''; // kode cabang opsional
  }

  async generate(id_transaksi, options = {}) {
    const state = options.state || 0;
    let formattedKode = '';
    let newNumber = 0;
    let trKode = '';

    if (state !== 1) return { message: 'State bukan 1', type_message: 'danger' };

    // Ambil konfigurasi kode
    const cfg = await this.getGdnxxshConfig(
      this.tableName,
      options.kategori_dokumen,
      options.kategori_dokumen_value
    );
    if (!cfg) return { message: 'Konfigurasi tidak ditemukan', type_message: 'danger' };

    // Ambil data transaksi
    const transaksi = await this.getRowData(this.tableName, id_transaksi);
    if (!transaksi) return { message: 'Data transaksi tidak ditemukan', type_message: 'danger' };

    // Tentukan tanggal field
    let fieldTanggal = transaksi[cfg.field_tanggal]
      ? moment(transaksi[cfg.field_tanggal]).format('YYYY-MM-DD')
      : moment().format('YYYY-MM-DD');

    // Tahun & bulan
    let tahun = cfg.digit_tahun === 2 ? fieldTanggal.substr(2, 2) : fieldTanggal.substr(0, 4);
    let bulan = fieldTanggal.substr(5, 2);

    // Hitung nomor urut baru
    newNumber = await this.getNewNumber(
      this.tableName,
      cfg,
      fieldTanggal,
      options.kategori_dokumen,
      options.kategori_dokumen_value
    );
    trKode = String(newNumber).padStart(cfg.digit, '0');
    // console.log('cfg.mode:' + cfg.mode);
    // Generate kode sesuai mode
    switch (cfg.mode) {
      case 1: // Mode Tahun/Bulan
        if (cfg.reset_by === 'Tahun') {
          formattedKode = `${cfg.prefix}${cfg.separator}${tahun}${trKode}`;
        } else if (cfg.reset_by === 'Bulan') {
          formattedKode = `${cfg.prefix}${cfg.separator}${tahun}${bulan}${cfg.separator}${trKode}`;
        }
        break;
      case 2: // Mode Prefix + Nomor
        formattedKode = `${cfg.prefix}${trKode}`;
        break;
      case 3: // Mode kompleks
        formattedKode = `${trKode}${cfg.separator}${cfg.prefix}${cfg.separator}${cfg.suffix}${cfg.separator}${bulan}${cfg.separator}${tahun}`;
        break;
      case 4: // Mode cabang
        formattedKode = `${this.userCabang}${cfg.separator}${cfg.prefix}${cfg.separator}${tahun}${cfg.separator}${bulan}${cfg.separator}${trKode}`;
        break;
    }

    // console.log('trKode:' + trKode);
    // console.log('formattedKode:' + formattedKode);
    // Update kode di transaksi
    const result = await this.updateKode(this.tableName, id_transaksi, formattedKode);

    return {
      message: result ? 'Generate Kode Berhasil' : 'Generate Kode Gagal',
      type_message: result ? 'success' : 'danger',
      new_number: newNumber,
      formatted_kode: formattedKode,
      field_tanggal: cfg.field_tanggal
    };
  }

  async getGdnxxshConfig(tableName, kategori = '', kategoriValue = '') {
    let where = ' WHERE a.is_active = 1 AND b.link = ?';
    const params = ['/' + tableName];
    if (kategori) {
      where += ` AND kategori_dokumen = ? AND kategori_dokumen_value = ?`;
      params.push(kategori, kategoriValue);
    }
    const sql = `
      SELECT * 
      FROM menus_dokumen a 
      LEFT JOIN menus b ON b.id = a.id_menus 
      ${where} 
      
    `;
    const rows = await queryAsync(sql, params);
    return rows[0] || null;
  }

  async getRowData(table, id) {
    if (!id) return null;
    const sql = `SELECT * FROM \`${table}\` WHERE id = ? `;
    const rows = await queryAsync(sql, [id]);
    return rows[0] || null;
  }

  async getNewNumber(table, cfg, tanggal, kategori, kategoriValue) {
    let where = 'WHERE a.is_active = 1';
    const params = [];
  
    // Reset nomor berdasarkan Tahun / Bulan
    if (cfg.reset_by === 'Tahun') {
      where += ` AND YEAR(${cfg.field_tanggal}) = YEAR(?)`;
      params.push(tanggal);
    } else if (cfg.reset_by === 'Bulan') {
      where += ` AND YEAR(${cfg.field_tanggal}) = YEAR(?) AND MONTH(${cfg.field_tanggal}) = MONTH(?)`;
      params.push(tanggal, tanggal);
    }
  
    // Filter kategori jika ada
    if (kategori) {
      where += ` AND ${kategori} = ?`;
      params.push(kategoriValue);
    }
  
    const sql = `
      SELECT COUNT(a.id) AS c_id_new
      FROM \`${table}\` as a
      ${where}
    `;
    
    const rows = await queryAsync(sql, params);
    return rows[0]?.c_id_new || 0;
  }  

  async updateKode(table, id, kode) {
    // console.log(kode);
    const sql = `UPDATE \`${table}\` SET kode = ? WHERE id = ?`;
    const res = await queryAsync(sql, [kode, id]);
    return res.affectedRows > 0;
  }
}

// Helper async query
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

module.exports = CodeGenerator;
