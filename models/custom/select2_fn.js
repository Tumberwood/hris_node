const db = require('../../utils/db');
const moment = require('moment');

// select2_m_kota
exports.select2_m_kota = async () => {
  const rows = await db.query(`
    SELECT 
      a.kd_kota as id,
      a.nama_kota nama
    FROM m_kota a
    ORDER BY TRIM(a.nama_kota) ASC
  `);
  return { select2_m_kota: rows };
};

// select2_m_provinsi
exports.select2_m_provinsi = async () => {
  const rows = await db.query(`
    SELECT 
      a.kd_provinsi as id,
      a.nama_provinsi nama
    FROM m_provinsi a
    ORDER BY a.nama_provinsi ASC
  `);
  return { select2_m_provinsi: rows };
};
