const sql = require('mssql');
const dotenv = require('dotenv');

dotenv.config();

const config = {
  user: process.env.DATABASE_USER,
  password: process.env.DATABASE_PASSWORD,
  server: process.env.DATABASE_HOST,
  database: process.env.DATABASE,
  port: parseInt(process.env.DATABASE_PORT, 10) || 11433,
  options: {
    encrypt: false,
    trustServerCertificate: false
  },
  pool: {
    max: 20,
    min: 5,               // 🔥 KEEP CONNECTION ALIVE
    idleTimeoutMillis: 60000
  }
};

let pool;

/**
 * Singleton pool (AMAN dari race condition)
 */
async function getPool() {
  if (pool) return pool;

  pool = new sql.ConnectionPool(config);

  pool.on('error', err => {
    console.error('❌ SQL Pool Error:', err);
    pool = null;
  });

  await pool.connect();
  console.log('✅ SQL Server connected (pool ready)');

  return pool;
}

/**
 * MySQL-like query wrapper
 */
async function query(queryText, params = [], callback) {
  try {
    if (typeof params === 'function') {
      callback = params;
      params = [];
    }

    const pool = await getPool();
    const request = pool.request();

    if (Array.isArray(params)) {
      params.forEach((val, i) => {
        if (typeof val === 'number') {
          request.input(`param${i}`, sql.Int, val);
        } else if (val instanceof Date) {
          request.input(`param${i}`, sql.DateTime, val);
        } else {
          request.input(`param${i}`, sql.NVarChar, val);
        }
      });
    }

    let index = 0;
    const parsedQuery = queryText.replace(/\?/g, () => `@param${index++}`);

    const result = await request.query(parsedQuery);
    const data = result.recordset || [];

    if (typeof callback === 'function') {
      return callback(null, data);
    }

    return data;
  } catch (err) {
    console.error('❌ SQL Query Error:', err);
    if (typeof callback === 'function') {
      return callback(err, null);
    }
    throw err;
  }
}

module.exports = {
  sql,
  getPool,
  query
};
