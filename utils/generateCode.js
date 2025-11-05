const db = require('./db'); // instance SQL Server (mssql)
const moment = require('moment'); // untuk manipulasi tanggal

class CodeGenerator {
  constructor(tableName, locals = {}) {
    this.tableName = tableName;
    this.userCabang = locals.kodemhcabang || '';
  }

  async generate(id_transaksi, options = {}) {
    const state = options.state || 0;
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
    const newNumber = await this.getNewNumber(
      this.tableName,
      cfg,
      fieldTanggal,
      options.kategori_dokumen,
      options.kategori_dokumen_value
    );

    const trKode = String(newNumber).padStart(cfg.digit, '0');
    let formattedKode = '';

    // Generate kode sesuai mode
    switch (cfg.mode) {
      case 1:
        formattedKode =
          cfg.reset_by === 'Tahun'
            ? `${cfg.prefix}${cfg.separator}${tahun}${trKode}`
            : `${cfg.prefix}${cfg.separator}${tahun}${bulan}${cfg.separator}${trKode}`;
        break;
      case 2:
        formattedKode = `${cfg.prefix}${trKode}`;
        break;
      case 3:
        formattedKode = `${trKode}${cfg.separator}${cfg.prefix}${cfg.separator}${cfg.suffix}${cfg.separator}${bulan}${cfg.separator}${tahun}`;
        break;
      case 4:
        formattedKode = `${this.userCabang}${cfg.separator}${cfg.prefix}${cfg.separator}${tahun}${cfg.separator}${bulan}${cfg.separator}${trKode}`;
        break;
    }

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
    let where = 'WHERE a.is_active = 1 AND b.link = @p0';
    const params = ['/' + tableName];

    if (kategori) {
      where += ' AND kategori_dokumen = @p1 AND kategori_dokumen_value = @p2';
      params.push(kategori, kategoriValue);
    }

    const sql = `
      SELECT TOP 1 a.*, b.link
      FROM hris_menus_dokumen a
      LEFT JOIN hris_menus b ON b.id = a.id_hris_menus
      ${where}
    `;

    const rows = await queryAsync(sql, params);
    return rows[0] || null;
  }

  async getRowData(table, id) {
    if (!id) return null;
    const sql = `SELECT TOP 1 * FROM [${table}] WHERE id = @p0`;
    const rows = await queryAsync(sql, [id]);
    return rows[0] || null;
  }

  async getNewNumber(table, cfg, tanggal, kategori, kategoriValue) {
    let where = 'WHERE 1=1';
    const params = [];

    // Reset berdasarkan Tahun / Bulan
    if (cfg.reset_by === 'Tahun') {
      where += ` AND YEAR(${cfg.field_tanggal}) = YEAR(@p${params.length})`;
      params.push(tanggal);
    } else if (cfg.reset_by === 'Bulan') {
      where += ` AND YEAR(${cfg.field_tanggal}) = YEAR(@p${params.length}) AND MONTH(${cfg.field_tanggal}) = MONTH(@p${params.length})`;
      params.push(tanggal);
    }

    // Filter kategori jika ada
    if (kategori) {
      where += ` AND ${kategori} = @p${params.length}`;
      params.push(kategoriValue);
    }

    const sql = `
      SELECT COUNT(id) + 1 AS c_id_new
      FROM [${table}] ${where}
    `;

    const rows = await queryAsync(sql, params);
    return rows[0]?.c_id_new || 1;
  }

  async updateKode(table, id, kode) {
    const sql = `UPDATE [${table}] SET kode = @p0 WHERE id = @p1`;
    const res = await queryAsync(sql, [kode, id]);
    return res.rowsAffected && res.rowsAffected[0] > 0;
  }
}

// Helper async query untuk SQL Server
async function queryAsync(sql, params = []) {
  const pool = await db.getPool();
  const request = pool.request();

  params.forEach((p, i) => request.input(`p${i}`, p));

  const result = await request.query(sql);
  const rows = result.recordset || [];
  return rows;
}

module.exports = CodeGenerator;
