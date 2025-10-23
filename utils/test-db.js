const { getPool } = require('./db'); // karena satu folder (utils)

async function testConnection() {
  try {
    const pool = await getPool();
    const result = await pool.request().query('SELECT GETDATE() AS now');
    console.log('✅ Koneksi ke SQL Server BERHASIL!');
    console.log('🕒 Waktu server:', result.recordset[0].now);
  } catch (err) {
    console.error('❌ Gagal konek ke SQL Server:', err);
  }
}

testConnection();
