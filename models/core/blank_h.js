const db = require('../../utils/db');
const moment = require('moment');
const PDFDocument = require('pdfkit');
const { getUserId, hakakses_user } = require('../../utils/asyncContext');  // ambil id_users
const { sendEmail } = require('../../utils/mailer');
const { sendWhatsapp } = require("../../utils/fonnte");
const QRCode = require('qrcode');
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
    sqlFixed = sqlFixed.replace(/values/i, 'OUTPUT INSERTED.id AS insertId VALUES');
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
  const start_date = data.start_date ? moment(data.start_date, 'DD MMM YYYY').format('YYYY-MM-DD') : null;
  const end_date   = data.end_date   ? moment(data.end_date, 'DD MMM YYYY').format('YYYY-MM-DD') : null;

  let where = '';
  if (data.is_active) {
    // where = `WHERE a.is_active IN (${data.is_active})`;
    where = `WHERE a.is_active IN (${data.is_active}) AND tanggal BETWEEN '${start_date}' AND '${end_date}'`;
  }

  const rows = await queryAsync(`
  SELECT 
    a.*
  FROM blank_h a
  ${where}
  ORDER BY a.nama ASC
  `);
  return { blank_h_table: rows };
};

// Ambil satu data untuk edit
exports.getDataById = async (id) => {
  const rows = await queryAsync('SELECT * FROM blank_h WHERE id = ?', [id]);
  return rows.recordset[0];
};

// ================= INSERT =================
exports.insertData = async (data, userId) => {
  const insert_data = {
    created_by: userId,
    start_at: data.start_at,
    kode: data.kode,
    nama: data.nama,
    keterangan: data.keterangan,
    email: data.email,
    no_whatsapp: data.no_whatsapp,
    tanggal: moment(data.tanggal, 'DD MMM YYYY').format('YYYY-MM-DD')
  };

  const columns = Object.keys(insert_data).join(', ');
  const placeholders = Object.keys(insert_data).map(() => '?').join(', ');
  const values = Object.values(insert_data);

  const sql = `INSERT INTO blank_h (${columns}) VALUES (${placeholders})`;
  const result = await queryAsync(sql, values);

  return { id: result.insertId, table: 'blank_h' };
};

// ================= UPDATE =================
exports.updateData = async (id, data) => {
  const update_data = {
    start_at: data.start_at,
    kode: data.kode,
    nama: data.nama,
    keterangan: data.keterangan,
    email: data.email,
    no_whatsapp: data.no_whatsapp,
    tanggal: moment(data.tanggal, 'DD MMM YYYY').format('YYYY-MM-DD')
  };

  const setClause = Object.keys(update_data).map(key => `${key} = ?`).join(', ');
  const values = [...Object.values(update_data), id];

  const sql = `UPDATE blank_h SET ${setClause} WHERE id = ?`;
  await queryAsync(sql, values);

  return { id, table: 'blank_h' };
};

// ================= DELETE =================
exports.deleteData = async (id) => {
  await queryAsync('DELETE FROM blank_h WHERE id = ?', [id]);
};

// ================= NONAKTIF =================
exports.nonaktifData = async (id) => {
  await queryAsync('UPDATE blank_h SET is_active = 0 WHERE id = ?', [id]);
  return { id, table: 'blank_h' };
};

// ================= AKTIF =================
exports.aktifkanData = async (id) => {
  await queryAsync('UPDATE blank_h SET is_active = 1 WHERE id = ?', [id]);
};

// fungsi generatePDF
exports.generatePDF = async (res, filter = {}) => {
  let where = 'WHERE 1';
  const params = [];

  if (filter.id) {
    where += ' AND id = ?';
    params.push(filter.id);
  }
  if (filter.start_date && filter.end_date) {
    where += ' AND tanggal BETWEEN ? AND ?';
    params.push(
      moment(filter.start_date, 'DD MMM YYYY').format('YYYY-MM-DD'),
      moment(filter.end_date, 'DD MMM YYYY').format('YYYY-MM-DD')
    );
  }

  // Ambil data header
  const headers = await queryAsync(
    `SELECT id, kode, nama, tanggal, keterangan FROM blank_h ${where} ORDER BY id ASC`,
    params
  );

  if (!headers.length) {
    res.status(404).send('Data tidak ditemukan');
    return;
  }

  // Ambil data detail
  const details = await queryAsync(
    `SELECT id_blank_h, kode, nama, keterangan FROM blank_d WHERE id_blank_h IN (${headers.map(h => h.id).join(',')}) ORDER BY id_blank_h ASC`
  );

  const doc = new PDFDocument({ 
    margin: 30, 
    size: 'A4',
    layout: 'portrait'
  });

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', 'inline; filename=data_blank_h.pdf');

  doc.pipe(res);

  const tableTop = 80;
  const rowHeight = 25;
  const tableLeft = doc.page.margins.left;

  function drawRow(yPos, columns, row) {
    let x = tableLeft;
    columns.forEach((col, i) => {
      doc.rect(x, yPos, col.width, rowHeight).stroke();
      const text = row[i] ?? '';
      doc.text(text, x + 5, yPos + 7, { width: col.width - 10, ellipsis: true });
      x += col.width;
    });
  }

  headers.forEach(header => {
    doc.font('Helvetica-Bold').fontSize(12).text(`Print ${header.nama}`, { align: 'center' });
    
    doc.font('Helvetica').fontSize(10);    
    doc.moveDown(1);

    let y = tableTop;

    // Tabel Header
    const headerColumns = [
      { header: 'ID', width: 50 },
      { header: 'Kode', width: 100 },
      { header: 'Nama', width: 150 },
      { header: 'Tanggal', width: 100 },
      { header: 'Keterangan', width: 150 },
    ];
    drawRow(y, headerColumns, headerColumns.map(c => c.header));
    y += rowHeight;

    drawRow(y, headerColumns, [
      header.id?.toString(),
      header.kode,
      header.nama,
      header.tanggal ? moment(header.tanggal).format('DD MMM YYYY') : '',
      header.keterangan
    ]);
    y += rowHeight * 2;

    // === Tambahkan teks bebas sebelum tabel detail ===
    const customText = `Detail ${header.nama}`;
    doc.font('Helvetica-Bold').fontSize(12).text(customText, tableLeft, y);
    
    doc.font('Helvetica').fontSize(10);
    y += 20; // beri jarak sebelum tabel detail

    // Tabel Detail
    const detailColumns = [
      { header: 'Kode', width: 100 },
      { header: 'Nama', width: 200 },
      { header: 'Keterangan', width: 200 },
    ];
    
    drawRow(y, detailColumns, detailColumns.map(c => c.header));
    y += rowHeight;

    details
      .filter(d => d.id_blank_h === header.id)
      .forEach(d => {
        drawRow(y, detailColumns, [ d.kode, d.nama, d.keterangan ]);
        y += rowHeight;

        if (y + rowHeight > doc.page.height - doc.page.margins.bottom) {
          doc.addPage();
          y = tableTop;
          drawRow(y, detailColumns, detailColumns.map(c => c.header));
          y += rowHeight;
        }
      });
  });

  // === Tambahkan QR Code di paling bawah halaman ===
  const qrData = headers[0].kode;

  // generate QR lebih aman pakai Buffer langsung
  const qrBuffer = await QRCode.toBuffer(qrData);  

  // posisi di bawah
  const bottomY = doc.page.height - 140;
  doc.image(qrBuffer, doc.page.width / 2 - 50, bottomY, { width: 100, height: 100 });
  doc.fontSize(8).text(qrData, 0, bottomY + 100, {
    align: 'center',
    width: doc.page.width
  });

  doc.end();
};

exports.sendDataEmail = async (data = {}) => {
  const { id, rows, email, subject = 'Data Baru Dibuat' } = data;

  if (!email) {
    return { success: false, message: 'Email tujuan belum diset' };
  }

  let tableRows = [];

  if (rows && Array.isArray(rows) && rows.length > 0) {
    tableRows = rows;
  } else if (id) {
    const [row] = await queryAsync(
      'SELECT kode, nama, tanggal, keterangan FROM blank_h WHERE id = ?',
      [id]
    );
    if (row) tableRows = [row];
  }

  if (!tableRows.length) {
    return { success: false, message: 'Data tidak ditemukan' };
  }

  // Buat tabel HTML
  let htmlTableRows = '';
  tableRows.forEach(d => {
    htmlTableRows += `
      <tr>
        <td>${d.kode}</td>
        <td>${d.nama}</td>
        <td>${moment(d.tanggal).format('DD MMM YYYY')}</td>
        <td>${d.keterangan}</td>
      </tr>
    `;
  });

  const htmlContent = `
    <p>Halo, berikut data terbaru:</p>
    <table border="1" cellpadding="5" cellspacing="0">
      <thead>
        <tr>
          <th>Kode</th>
          <th>Nama</th>
          <th>Tanggal</th>
          <th>Keterangan</th>
        </tr>
      </thead>
      <tbody>
        ${htmlTableRows}
      </tbody>
    </table>
  `;

  try {
    const info = await sendEmail(email, subject, htmlContent, true);
    return { success: true, info };
  } catch (err) {
    return { success: false, message: err.message || err };
  }
};

/**
 * 
 * SEND WHATSAPP
 * 
 */
exports.sendWhatsappFonnte = async (data = {}) => {
  const { id, target, message } = data;

  if (!id) {
    return { success: false, message: "ID data belum diset" };
  }
  if (!target) {
    return { success: false, message: "Nomor WA tujuan belum diset" };
  }

  // Ambil data dari blank_h berdasarkan id
  const [row] = await queryAsync(
    "SELECT kode, nama, tanggal, keterangan FROM blank_h WHERE id = ?",
    [id]
  );

  if (!row) {
    return { success: false, message: "Data tidak ditemukan" };
  }

  // Buat pesan default kalau message tidak dikirim
  const waMessage = message || 
    `Halo, data baru dibuat:\nKode: ${row.kode}\nNama: ${row.nama}\nTanggal: ${moment(row.tanggal).format("DD MMM YYYY")}\nKeterangan: ${row.keterangan}`;

  try {
    const result = await sendWhatsapp({
      target,
      message: waMessage
    });

    return { success: true, result };
  } catch (err) {
    return { success: false, message: err.message || err };
  }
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
    const buffer = Buffer.from(file, "base64");
    const workbook = xlsx.read(buffer, { type: "buffer" });
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    const rows = xlsx.utils.sheet_to_json(sheet, { defval: null });

    let inserted = 0;

    for (const row of rows) {
      if (!row.kode && !row.nama) continue; // skip jika row kosong

      // mapping kolom Excel ke DB
      const insert_data = {
        created_by: userId,
        kode: row.kode ?? null,
        nama: row.nama ?? null,
        keterangan: row.keterangan ?? null,
        tanggal: parseExcelDate(row.tanggal),
      };

      // bikin format dinamis INSERT
      const columns = Object.keys(insert_data).join(', ');
      const placeholders = Object.keys(insert_data).map(() => '?').join(', ');
      const values = Object.values(insert_data);

      // SQL Server insert (auto OUTPUT id)
      const sql = `INSERT INTO blank_h (${columns}) OUTPUT INSERTED.id VALUES (${placeholders})`;
      await queryAsync(sql, values);

      inserted++;
    }

    return { success: true, inserted };

  } catch (err) {
    console.error("❌ ERROR Import:", err);
    return { success: false, error: err.message || err };
  }
};