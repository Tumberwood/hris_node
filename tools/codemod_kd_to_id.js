/**
 * Codemod: ubah identifier kd_* di app.js, models/, views/ menjadi id / id_<tabel>
 * berdasarkan tools/kd_to_id_mapping.json (hasil migrasi DB).
 *
 * Usage: node tools/codemod_kd_to_id.js [--dry]
 */
const fs = require('fs');
const path = require('path');
const mapping = require('./kd_to_id_mapping.json');

const ROOT = path.resolve(__dirname, '..');
const DRY = process.argv.includes('--dry');
const { masters, columns } = mapping;

const GLOBAL = {};
for (const c of columns) if (!c.isPk) GLOBAL[c.old] = c.new;
const MASTER_OF_PK = {};
for (const [t, pk] of Object.entries(masters)) MASTER_OF_PK[pk] = t;

function walk(dir, filter) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (['node_modules', '.git', 'tools', 'public'].includes(e.name)) continue;
      out.push(...walk(p, filter));
    } else if (filter(p)) out.push(p);
  }
  return out;
}

function targetFiles() {
  const files = [path.join(ROOT, 'app.js')];
  files.push(...walk(path.join(ROOT, 'models'), p => p.endsWith('.js')));
  files.push(...walk(path.join(ROOT, 'views'), p => p.endsWith('.hbs')));
  files.push(...walk(path.join(ROOT, 'utils'), p => p.endsWith('.js') && !p.includes('db_2026')));
  return files.filter(f => /kd_/.test(fs.readFileSync(f, 'utf8')));
}

function primaryTableOf(file) {
  const rel = path.relative(ROOT, file).replace(/\\/g, '/');
  if (rel.startsWith('views/') || rel.startsWith('models/')) {
    const base = path.basename(file).replace(/\.(js|hbs)$/, '');
    const candidates = [base, base.replace(/_(header|1|2|3)$/, '')];
    for (const c of candidates) if (masters[c]) return c;
  }
  return null;
}

const SQL_KEYWORDS = new Set(['where', 'set', 'on', 'values', 'left', 'right', 'inner', 'outer', 'join', 'order', 'group', 'limit', 'and', 'or', 'as', 'using', 'having', 'union']);

function fixSql(sql, primaryTable) {
  const refs = [];
  const re = /\b(from|join|into|update)\s+`?([a-z_][a-z0-9_]*)`?(?:\s+(?:as\s+)?`?([a-z_][a-z0-9_]*)`?)?/gi;
  let m;
  while ((m = re.exec(sql))) {
    const table = m[2].toLowerCase();
    let alias = m[3] ? m[3].toLowerCase() : table;
    if (SQL_KEYWORDS.has(alias)) alias = table;
    if (!masters[table] && !masters[alias]) continue;
    const t = masters[table] ? table : alias;
    refs.push({ table: t, alias, pk: masters[t] });
  }
  let out = sql;
  // Kualifikasi alias.<oldPk> -> alias.id bila alias terikat ke master tabel
  for (const r of refs) {
    const rx = new RegExp(`\\b${r.alias}\\.${r.pk}\\b`, 'gi');
    out = out.replace(rx, `${r.alias}.id`);
  }
  // Pernyataan satu tabel master: kd_pk tanpa kualifikasi -> id
  const uniqueTables = [...new Set(refs.map(r => r.table))];
  if (uniqueTables.length === 1 && masters[uniqueTables[0]]) {
    const pk = masters[uniqueTables[0]];
    const rx = new RegExp(`(?<![\\w.])${pk}\\b`, 'gi');
    out = out.replace(rx, 'id');
  }
  return out;
}

function transform(file) {
  let src = fs.readFileSync(file, 'utf8');
  const orig = src;
  const primaryTable = primaryTableOf(file);
  const ownPk = primaryTable ? masters[primaryTable] : null;
  const isUpload = /upload_/.test(file);

  // 1. Hapus blok pembangkitan id lama: SELECT CAST(MAX(CAST(kd_... AS BIGINT)) + 1 ...) AS c_id; const id_increment = ...
  if (!isUpload) {
    src = src.replace(
      /\s*(?:\/\/[^\n]*\n\s*)?const\s+(\w+)\s*=\s*await\s+queryAsync\s*\(\s*`(?:[^`])*?MAX\s*\(\s*CAST\s*\([^)]*\)(?:[^)]*)\)(?:[^`])*?`\s*\);?\s*(?:\/\/[^\n]*\n\s*)?const\s+id_increment\s*=\s*\1\[0\]\.c_id(?:\s*\|\|\s*['"]1['"])?;?/g,
      ''
    );
    src = src.replace(/^\s*console\.log\('id_increment:[^']*'\);?\r?\n/gm, '');
    // Objek insert: hilangkan <ownPk>: id_increment,
    if (ownPk) {
      src = src.replace(new RegExp(`^\\s*${ownPk}:\\s*id_increment,?\\r?\\n`, 'gm'), '');
      // Insert posisional: INSERT INTO t (kd_pk, ...) VALUES (?,...) dengan param id_increment
      src = src.replace(
        new RegExp(`(INSERT INTO\\s*[\\x60]?${primaryTable}[\\x60]?\\s*\\()${ownPk}\\s*,\\s*([^)]*)\\)\\s*VALUES\\s*\\(\\s*\\?\\s*,\\s*([^)]*)\\)`, 'gi'),
        (all, head, cols, vals) => {
          const n = (vals.match(/\?/g) || []).length + 1;
          return `${head}${cols}) VALUES (${Array(n).fill('?').join(',')})`;
        }
      );
      src = src.replace(/\[\s*id_increment\s*,\s*/, '[');
    }
  }

  // 2. Perbaiki SQL per string literal / template literal
  src = src.replace(/(`[^`]*`|'(?:\\.|[^'])*'|\"(?:\\.|[^\"])*\")/g, (lit) => {
    if (!/\b(select|insert|update|delete|from|join)\b/i.test(lit)) return lit;
    if (!/kd_/.test(lit)) return lit;
    return fixSql(lit, primaryTable);
  });

  // 3. Ganti sisa token kd_* memakai peta global / primary key tabel sendiri
  src = src.replace(/\bkd_[a-z0-9_]+\b/g, (tok) => {
    if (GLOBAL[tok]) return GLOBAL[tok];
    if (ownPk === tok) return 'id';
    if (MASTER_OF_PK[tok]) return `id_${MASTER_OF_PK[tok]}`;
    return tok;
  });

  return { src, changed: src !== orig };
}

let count = 0;
for (const file of targetFiles()) {
  const { src, changed } = transform(file);
  if (changed) {
    count++;
    if (!DRY) fs.writeFileSync(file, src);
    console.log((DRY ? '[DRY] ' : '') + path.relative(ROOT, file));
  }
}
console.log(`Updated ${count} files`);
