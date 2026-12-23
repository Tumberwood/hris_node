/**
 * Finalisasi refaktor kd_ -> id / id_<tabel> setelah tools/codemod_kd_to_id.js.
 * Menangani pola yang tidak bisa di-codemod secara seragam:
 *  - pembangkitan id manual (MAX(CAST(...)) + 1 / COUNT + 1) -> AUTO_INCREMENT
 *  - penggunaan id_increment sebagai FK child -> result.insertId
 *  - blok T-SQL BEGIN TRY / END CATCH pada activity log
 *  - kolom tersembunyi PK di views -> 'id'
 *  - kualifikasi alias pada `id as id` di query dengan JOIN
 * Aman dijalankan ulang (idempoten).
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
const write = (p, s) => fs.writeFileSync(path.join(ROOT, p), s);

function walk(dir, ext = '.js') {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (!['node_modules', '.git', 'public'].includes(e.name)) out.push(...walk(p, ext));
    } else if (p.endsWith(ext)) out.push(p);
  }
  return out;
}

// 1. Hapus sisa id_increment / lastRow / MAX+1 / COUNT+1 pada model
for (const f of walk(path.join(ROOT, 'models'))) {
  const p = path.relative(ROOT, f);
  let s = read(p);
  const orig = s;
  s = s.replace(
    /\s*const (?:row|lastRow) = await (?:queryAsync|db\.query)\(`\s*SELECT\s*(?:COUNT\(a\.id\) \+ 1 c_id|CAST\(MAX\(CAST\([^)]*\) AS BIGINT\)\) \+ 1 AS VARCHAR\(50\)\) AS c_id)[\s\S]*?`\s*\);\s*\n\s*(?:const|var) (?:id_increment|result\.insertId|id_m_karyawan) = (?:row|lastRow|last_id)\[0\](?:\.c_id|\?\.c_id[^;]*);?\s*\n/g,
    '\n'
  );
  s = s.replace(/^\s*id_m_karyawan(?:_[a-z_]+)?: (?:id_increment|result\.insertId|id_m_karyawan),?\r?\n/gm, '');
  s = s.replace(/\bid_increment\b/g, 'result.insertId');
  if (s !== orig) write(p, s);
}

// 2. Upload Excel: capture insertId untuk log, hapus T-SQL TRY/CATCH, sesuaikan filter id_
for (const p of [
  'models/custom/upload_kandidat.js',
  'models/custom/upload_kandidat_ktp.js',
  'models/custom/upload_karyawan_update.js',
]) {
  let s = read(p);
  const insertLine = /var sql = `INSERT INTO m_karyawan \(\$\{columns\}\) VALUES \(\$\{placeholders\}\)`;\r?\n\s*await queryAsync\(sql, values\);/;
  if (insertLine.test(s)) {
    s = s.replace(insertLine, m => m.replace('await queryAsync(sql, values);', 'const hasil_insert = await queryAsync(sql, values);'));
  }
  s = s.replace(/id_m_karyawan,(\s*\/\/ id_transaksi)/, 'hasil_insert.insertId,$1');
  s = s.replace(
    /const sql_log = `\s*BEGIN TRY\s*\n([\s\S]*?)\n\s*END TRY\s*\n\s*BEGIN CATCH\s*\n[\s\S]*?\n\s*END CATCH\s*\n\s*`;/,
    (all, body) => 'const sql_log = `' + body + '\n      `;'
  );
  s = s.replace(
    'await queryAsync(sql_log, params_log);',
    'try {\n        await queryAsync(sql_log, params_log);\n      } catch (logErr) {\n        // DIABAIKAN: log tidak boleh menggagalkan import\n      }'
  );
  s = s.replace("key.startsWith('kd_')", "key.startsWith('id_')");
  write(p, s);
}

// 3. Views: kolom tersembunyi PK adalah 'id' (bukan id_<tabel>)
for (const f of walk(path.join(ROOT, 'views'), '.hbs')) {
  const p = path.relative(ROOT, f);
  const s = read(p);
  const out = s.replace(/\{ data: 'id_[a-z0-9_]+', visible: false \}/g, "{ data: 'id', visible: false }");
  if (out !== s) write(p, out);
}

// 4. Kualifikasi `id as id` pada query dengan JOIN agar tidak ambigu
for (const f of [path.join(ROOT, 'app.js'), ...walk(path.join(ROOT, 'models'))]) {
  const p = path.relative(ROOT, f);
  const s = read(p);
  const out = s.replace(/(`[^`]*`|'(?:\\.|[^'\\])*')/g, lit => {
    if (!/\bjoin\b/i.test(lit) || !/(?<![\w.])id as id\b/i.test(lit)) return lit;
    const fm = lit.match(/\bfrom\s+`?([a-z_][a-z0-9_]*)`?(?:\s+(?:as\s+)?`?([a-z_][a-z0-9_]*)`?)?/i);
    if (!fm) return lit;
    const alias = fm[2] && !/^(where|left|right|inner|join|on|order|group|limit|and|or)$/i.test(fm[2]) ? fm[2] : fm[1];
    return lit.replace(/(?<![\w.])id as id\b/gi, `${alias}.id as id`);
  });
  if (out !== s) write(p, out);
}

console.log('Finalisasi selesai.');
