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
    trustServerCertificate: false // false SSL revisi DB SQL Server Pak Haryo - 6 Nov 2025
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
async function query(queryText, params, callback) {
  try {
    // deteksi otomatis: kalau param ke-2 bukan array tapi function
    if (typeof params === 'function') {
      callback = params;
      params = [];
    }

    const pool = await getPool();
    const request = pool.request();

    // pasang parameter satu-satu (kalau ada)
    if (Array.isArray(params)) {
      params.forEach((val, i) => {
        request.input(`param${i}`, val);
      });
    }

    // ganti tanda ? jadi @param0, @param1, dst
    let index = 0;
    const parsedQuery = queryText.replace(/\?/g, () => `@param${index++}`);

    const result = await request.query(parsedQuery);
    const data = result.recordset || [];

    // kalau pakai callback
    if (typeof callback === 'function') {
      return callback(null, data);
    }

    // kalau pakai Promise/await
    return data;
  } catch (err) {
    console.error('❌ SQL Query Error:', err);

    // callback-style
    if (typeof callback === 'function') {
      return callback(err, null);
    }

    // promise-style
    throw err;
  }
}

module.exports = {
  sql,
  getPool,
  query // biar bisa dipanggil langsung db.query()
};
