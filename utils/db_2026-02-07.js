const mysql = require('mysql2/promise');
const dotenv = require('dotenv');

dotenv.config();

const config = {
  host: process.env.DATABASE_HOST || '127.0.0.1',
  user: process.env.DATABASE_USER,
  password: process.env.DATABASE_PASSWORD,
  database: process.env.DATABASE,
  port: parseInt(process.env.DATABASE_PORT, 10) || 3306,
  waitForConnections: true,
  connectionLimit: 15,
  queueLimit: 0,
  connectTimeout: 15000,
  dateStrings: true,
};

let pool;

function getPool() {
  if (!pool) {
    pool = mysql.createPool(config);
    // quick sanity check (non-blocking)
    pool.getConnection()
      .then((conn) => {
        console.log('✅ MariaDB connected!');
        conn.release();
      })
      .catch((err) => {
        console.error('❌ MariaDB connection error:', err.message);
      });
  }
  return pool;
}

/**
 * Compatibility helper for legacy MSSQL-style usage:
 *   const pool = await db.getPool();
 *   const request = pool.request();
 *   request.input('p0', value);
 *   const result = await request.query(sql);
 *   // result.recordset, result.rowsAffected
 */
function createRequest(poolInstance) {
  const inputs = {};
  return {
    input(name, _typeOrValue, maybeValue) {
      // supports input(name, value) and input(name, sqlType, value)
      const value = maybeValue === undefined ? _typeOrValue : maybeValue;
      inputs[name] = value;
      return this;
    },
    async query(sqlText) {
      // Collect params in order of appearance @pN ...; otherwise no params.
      const raw = String(sqlText);
      const matches = [...raw.matchAll(/@p(\d+)/g)].map(m => Number(m[1]));
      let params = [];
      let finalSql = normalizeSqlForMariaDB(sqlText);
      if (matches.length > 0) {
        // use appearance order to match positional ? placeholders
        params = matches.map((n) => Object.prototype.hasOwnProperty.call(inputs, `p${n}`) ? inputs[`p${n}`] : (inputs[n] ?? null));
        // replace @pN with ? (after normalization in case normalization touched text)
        finalSql = finalSql.replace(/@p(\d+)/g, '?');
      } else if (Object.keys(inputs).length > 0 && /\?/.test(finalSql)) {
        // fallback: inputs bound as p0..pN for ?-style SQL
        const max = Math.max(...Object.keys(inputs).map(k => parseInt(String(k).replace(/^p/,''),10)).filter(n=>!Number.isNaN(n)));
        for (let i = 0; i <= max; i++) {
          params.push(Object.prototype.hasOwnProperty.call(inputs, `p${i}`) ? inputs[`p${i}`] : (inputs[i] ?? null));
        }
      }

      const [rows] = await poolInstance.query(finalSql, params);
      // mysql2 returns [rows, fields] for SELECT, OkPacket for INSERT/UPDATE/DELETE
      if (Array.isArray(rows)) {
        return { recordset: rows, rowsAffected: [rows.length], rows };
      }
      const ok = rows || {};
      const insertId = ok.insertId ?? null;
      return {
        recordset: insertId ? [{ insertId, id: insertId }] : [],
        rowsAffected: [ok.affectedRows ?? 0],
        insertId,
        ...ok,
      };
    }
  };
}

// Wrap pool to provide request() like mssql pool
function getCompatPool() {
  const p = getPool();
  if (!p.request) {
    p.request = () => createRequest(p);
  }
  // emulate mssql pool.connect() returning pool
  if (!p.connect) {
    p.connect = async () => p;
  }
  return p;
}

function normalizeSqlForMariaDB(queryText) {
  let sqlText = String(queryText);

  // Remove MSSQL bracket identifiers [name] -> `name`
  sqlText = sqlText.replace(/\[([^\]]+)\]/g, '`$1`');

  // Common function translations
  sqlText = sqlText.replace(/\bGETDATE\s*\(\s*\)/gi, 'NOW()');
  sqlText = sqlText.replace(/\bISNULL\s*\(/gi, 'IFNULL(');
  sqlText = sqlText.replace(/\bSCOPE_IDENTITY\s*\(\s*\)/gi, 'LAST_INSERT_ID()');
  sqlText = sqlText.replace(/\bNEWID\s*\(\s*\)/gi, 'UUID()');

  // TOP n (basic) -> LIMIT n (handles "SELECT TOP 1 ..." / "SELECT TOP (1) ...")
  sqlText = sqlText.replace(/^(\s*select)\s+top\s*\(?\s*(\d+)\s*\)?\s+/i, '$1 ');
  const topMatch = String(queryText).match(/^\s*select\s+top\s*\(?\s*(\d+)\s*\)?\s+/i);
  if (topMatch && !/\blimit\s+\d+/i.test(sqlText)) {
    const n = topMatch[1];
    // append LIMIT if not already present
    if (!/;\s*$/.test(sqlText)) sqlText += ` LIMIT ${n}`;
    else sqlText = sqlText.replace(/;\s*$/, ` LIMIT ${n};`);
  }

  // DATEADD(day, n, expr) -> DATE_ADD(expr, INTERVAL n DAY) (simple case)
  sqlText = sqlText.replace(/DATEADD\s*\(\s*day\s*,\s*([+-]?\d+)\s*,\s*([^)]+)\)/gi, 'DATE_ADD($2, INTERVAL $1 DAY)');
  sqlText = sqlText.replace(/DATEADD\s*\(\s*month\s*,\s*([+-]?\d+)\s*,\s*([^)]+)\)/gi, 'DATE_ADD($2, INTERVAL $1 MONTH)');
  sqlText = sqlText.replace(/DATEADD\s*\(\s*year\s*,\s*([+-]?\d+)\s*,\s*([^)]+)\)/gi, 'DATE_ADD($2, INTERVAL $1 YEAR)');

  // DATEDIFF(SECOND, a, b) SQL Server -> TIMESTAMPDIFF(SECOND, a, b) in MySQL/MariaDB (arg order same)
  sqlText = sqlText.replace(/\bDATEDIFF\s*\(\s*SECOND\s*,/gi, 'TIMESTAMPDIFF(SECOND,');
  sqlText = sqlText.replace(/\bDATEDIFF\s*\(\s*DAY\s*,/gi, 'TIMESTAMPDIFF(DAY,');

  // CAST/CONVERT type tweaks for MariaDB
  sqlText = sqlText.replace(/\bCAST\s*\(([^)]+?)\s+AS\s+NVARCHAR\s*\(\s*MAX\s*\)\s*\)/gi, 'CAST($1 AS CHAR)');
  sqlText = sqlText.replace(/\bCAST\s*\(([^)]+?)\s+AS\s+VARCHAR\s*\(\s*MAX\s*\)\s*\)/gi, 'CAST($1 AS CHAR)');
  sqlText = sqlText.replace(/\bCAST\s*\(([^)]+?)\s+AS\s+NVARCHAR\s*\(\s*(\d+)\s*\)\s*\)/gi, 'CAST($1 AS CHAR($2))');
  sqlText = sqlText.replace(/\bCAST\s*\(([^)]+?)\s+AS\s+VARCHAR\s*\(\s*(\d+)\s*\)\s*\)/gi, 'CAST($1 AS CHAR($2))');
  sqlText = sqlText.replace(/\bCAST\s*\(([^)]+?)\s+AS\s+BIGINT\s*\)/gi, 'CAST($1 AS SIGNED)');
  sqlText = sqlText.replace(/\bCAST\s*\(([^)]+?)\s+AS\s+INT\s*\)/gi, 'CAST($1 AS SIGNED)');
  sqlText = sqlText.replace(/\bCONVERT\s*\(\s*VARCHAR\s*\(\s*\d+\s*\)\s*,\s*([^,()]+?)\s*,\s*23\s*\)/gi, "DATE_FORMAT($1, '%Y-%m-%d')");
  sqlText = sqlText.replace(/\bCONVERT\s*\(\s*VARCHAR\s*\(\s*\d+\s*\)\s*,\s*([^,()]+?)\s*,\s*108\s*\)/gi, "DATE_FORMAT($1, '%H:%i:%s')");
  sqlText = sqlText.replace(/\bCONVERT\s*\(\s*VARCHAR\s*\(\s*\d+\s*\)\s*,\s*([^,()]+?)\s*\)/gi, 'CAST($1 AS CHAR)');

  // DATENAME(WEEKDAY, expr) -> DAYNAME(expr) (English names; existing CASE mapping still works)
  sqlText = sqlText.replace(/\bDATENAME\s*\(\s*WEEKDAY\s*,\s*/gi, 'DAYNAME(');

  // FORMAT(expr,'dd MMM yyyy','id-ID') / FORMAT(expr,'dd MMM yyyy') -> DATE_FORMAT(expr,'%d %b %Y')
  sqlText = sqlText.replace(/\bFORMAT\s*\(\s*([^,]+?)\s*,\s*'dd MMM yyyy HH:mm:ss'\s*(?:,\s*'[^']*'\s*)?\)/gi, "DATE_FORMAT($1, '%d %b %Y %H:%i:%s')");
  sqlText = sqlText.replace(/\bFORMAT\s*\(\s*([^,]+?)\s*,\s*'dd MMM yyyy'\s*(?:,\s*'[^']*'\s*)?\)/gi, "DATE_FORMAT($1, '%d %b %Y')");
  sqlText = sqlText.replace(/\bFORMAT\s*\(\s*([^,]+?)\s*,\s*'yyyy-MM-dd'\s*(?:,\s*'[^']*'\s*)?\)/gi, "DATE_FORMAT($1, '%Y-%m-%d')");

  sqlText = sqlText.replace(/\s+OUTPUT\s+INSERTED\.[^\s]+\s+AS\s+\w+/gi, '');
  sqlText = sqlText.replace(/\s+OUTPUT\s+INSERTED\.[^\s]+/gi, '');

  return sqlText;
}

/**
 * MySQL/MariaDB query wrapper (compatible with existing code usage)
 * - supports db.query(sql, params)
 * - supports ? placeholders (mysql2 native)
 * - returns rows for SELECT, {insertId, affectedRows} for INSERT, {affectedRows} for UPDATE/DELETE
 */
async function query(queryText, params = [], callback) {
  try {
    if (typeof params === 'function') {
      callback = params;
      params = [];
    }

    const p = getPool();
    const finalSql = normalizeSqlForMariaDB(queryText);
    const [rows] = await p.query(finalSql, params);

    const queryType = String(queryText).trim().match(/^\w+/)?.[0]?.toLowerCase();
    let response;

    if (Array.isArray(rows)) {
      // SELECT
      response = rows;
    } else {
      const ok = rows || {};
      switch (queryType) {
        case 'insert':
          response = { insertId: ok.insertId ?? null, affectedRows: ok.affectedRows ?? 0 };
          break;
        case 'update':
        case 'delete':
          response = { affectedRows: ok.affectedRows ?? 0 };
          break;
        default:
          response = ok;
      }
    }

    if (callback) return callback(null, response);
    return response;
  } catch (err) {
    console.error('❌ MariaDB Query Error:', err.message);
    console.error('SQL:', String(queryText).slice(0, 300));
    if (callback) return callback(err, null);
    throw err;
  }
}

// Minimal sql type markers for legacy code that references db.sql / detectSqlType
const sql = {
  NVarChar: () => 'NVARCHAR',
  Int: 'INT',
  BigInt: 'BIGINT',
  Decimal: () => 'DECIMAL',
  Bit: 'BIT',
  DateTime2: 'DATETIME2',
  MAX: 'MAX',
};

function detectSqlType() {
  return null; // not used by MariaDB path
}

module.exports = {
  sql,
  getPool: getCompatPool,
  query,
  detectSqlType,
  // expose raw mysql2 pool for advanced use
  getRawPool: getPool,
};


