const { getPool } = require('./db');

async function testConnection() {
  try {
    const pool = await getPool();
    const result = await pool.request().query('SELECT NOW() AS now');
    console.log('✅ Koneksi ke MariaDB BERHASIL!');
    console.log('🕒 Waktu server:', result.recordset[0].now);
    process.exit(0);
  } catch (err) {
    console.error('❌ Gagal konek ke MariaDB:', err.message);
    process.exit(1);
  }
}

testConnection();
