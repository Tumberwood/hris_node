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
    trustServerCertificate: true,
    enableArithAbort: true
  },

  pool: {
    max: 15,
    min: 5,
    idleTimeoutMillis: 30000,
    acquireTimeoutMillis: 15000 // 🔥 cegah nunggu pool kelamaan
  }
};

let poolPromise;

/**
 * SINGLE GLOBAL POOL
 */
async function getPool() {

  if (!poolPromise) {

    const pool = new sql.ConnectionPool(config);

    pool.on('error', err => {
      console.error('❌ SQL Pool Error', err);
      poolPromise = null; // auto reconnect next call
    });

    poolPromise = pool.connect()
      .then(p => {
        console.log('✅ SQL Server connected!');
        return p;
      })
      .catch(err => {
        poolPromise = null;
        console.error('❌ SQL Server connection error:', err);
        throw err;
      });
  }

  return poolPromise;
}

/**
 * 🔥 SMART TYPE DETECTION
 * Hindari NVARCHAR(MAX) kecuali benar-benar perlu.
 */
function detectSqlType(val) {

  if (val === null || val === undefined)
    return sql.NVarChar(255); // jauh lebih sehat dari MAX

  if (typeof val === 'number') {

    if (Number.isInteger(val)) {

      // BIGINT safety
      if (val > 2147483647 || val < -2147483648)
        return sql.BigInt;

      return sql.Int;
    }

    return sql.Decimal(18, 4);
  }

  if (typeof val === 'boolean')
    return sql.Bit;

  if (val instanceof Date)
    return sql.DateTime2;

  if (typeof val === 'string') {

    // Auto naik ke MAX hanya jika panjang
    if (val.length > 4000)
      return sql.NVarChar(sql.MAX);

    return sql.NVarChar(255);
  }

  return sql.NVarChar(255);
}

/**
 * MYSQL-STYLE QUERY WRAPPER
 */
async function query(queryText, params = [], callback) {

  try {

    if (typeof params === 'function') {
      callback = params;
      params = [];
    }

    const pool = await getPool();
    const request = pool.request();

    request.timeout = 15000; // 🔥 anti query zombie

    // PARAMETER BINDING
    params.forEach((val, i) => {
      request.input(`param${i}`, detectSqlType(val), val);
    });

    // replace ? -> @param
    let index = 0;
    let parsedQuery = queryText.replace(/\?/g, () => `@param${index++}`);

    // 🔥 AUTO INSERT ID
    if (/^\s*insert/i.test(parsedQuery) && !/OUTPUT\s+INSERTED/i.test(parsedQuery)) {

      parsedQuery = parsedQuery.replace(
        /\bvalues\b/i,
        'OUTPUT INSERTED.id AS insertId VALUES'
      );
    }

    const result = await request.query(parsedQuery);

    const queryType = queryText.trim().match(/^\w+/)?.[0]?.toLowerCase();

    let response;

    switch (queryType) {

      case 'select':
        response = result.recordset ?? [];
        break;

      case 'insert':
        response = {
          insertId: result.recordset?.[0]?.insertId ?? null,
          affectedRows: result.rowsAffected?.[0] ?? 0
        };
        break;

      case 'update':
      case 'delete':
        response = {
          affectedRows: result.rowsAffected?.[0] ?? 0
        };
        break;

      default:
        response = result;
    }

    if (callback)
      return callback(null, response);

    return response;

  } catch (err) {

    console.error('❌ SQL Query Error:', err);

    if (callback)
      return callback(err, null);

    throw err;
  }
}

module.exports = {
  sql,
  getPool,
  query,
  detectSqlType
};
