const sql = require('mssql');
const dotenv = require('dotenv');

dotenv.config();

const config = {
  user: process.env.DATABASE_USER,
  password: process.env.DATABASE_PASSWORD,
  server: process.env.DATABASE_HOST,
  database: process.env.DATABASE,
  port: parseInt(process.env.DATABASE_PORT, 10) || 1433,
  options: {
    encrypt: false, // true kalau server pakai SSL
    trustServerCertificate: true // penting untuk SQL Server lokal
  },
  pool: {
    max: 10,
    min: 0,
    idleTimeoutMillis: 30000
  }
};

let poolPromise;

async function getPool() {
  if (!poolPromise) {
    try {
      poolPromise = await sql.connect(config);
      console.log('✅ SQL Server connected!');
    } catch (err) {
      console.error('❌ SQL Server connection error:', err);
    }
  }
  return poolPromise;
}

/**
 * Wrapper biar mirip MySQL style:
 * db.query('SELECT * FROM users WHERE email = ?', [email])
 */
async function query(queryText, params = []) {
  try {
    const pool = await getPool();
    const request = pool.request();

    // pasang parameter satu-satu
    params.forEach((val, i) => {
      request.input(`param${i}`, val);
    });

    // ganti tanda ? jadi @param0, @param1, dst
    let index = 0;
    const parsedQuery = queryText.replace(/\?/g, () => `@param${index++}`);

    const result = await request.query(parsedQuery);
    return result.recordset || [];
  } catch (err) {
    console.error('❌ SQL Query Error:', err);
    throw err;
  }
}

module.exports = {
  sql,
  getPool,
  query // biar bisa dipanggil langsung db.query()
};
