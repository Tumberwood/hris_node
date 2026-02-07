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
    encrypt: false, // true kalau server pakai SSL
    trustServerCertificate: true // false SSL revisi DB SQL Server Pak Haryo - 6 Nov 2025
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
 * Wrapper MySQL-style (HASIL SAMA, LEBIH CEPAT)
 * db.query('SELECT * FROM users WHERE email = ?', [email])
 */
async function query(queryText, params, callback) {
  try {
    // deteksi callback
    if (typeof params === 'function') {
      callback = params;
      params = [];
    }

    const pool = await getPool();
    const request = pool.request();

    // pasang parameter dengan TYPE AMAN (index-friendly)
    if (Array.isArray(params)) {
      params.forEach((val, i) => {
        const name = `param${i}`;

        if (val === null || val === undefined) {
          request.input(name, null);
        } else if (typeof val === 'number') {
          Number.isInteger(val)
            ? request.input(name, sql.Int, val)
            : request.input(name, sql.Float, val);
        } else if (val instanceof Date) {
          request.input(name, sql.DateTime2, val);
        } else if (typeof val === 'boolean') {
          request.input(name, sql.Bit, val);
        } else {
          // STRING → batasi panjang supaya index kepakai
          request.input(name, sql.VarChar(255), String(val));
        }
      });
    }

    // ganti ? → @param0, @param1, dst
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
  query // biar bisa dipanggil langsung db.query()
};
