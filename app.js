const express = require('express');
const session = require('express-session');
const dotenv = require('dotenv');
const hbs = require('hbs');
const path = require('path');
const fs = require('fs');
const db = require('./utils/db');
const ActivityLogger = require('./utils/activityLogger');
const cookieParser = require('cookie-parser');
const { asyncLocalStorage } = require('./utils/asyncContext');

dotenv.config();
const app = express();
const multer = require('multer');

// pakai memoryStorage agar file bisa diakses di req.files
const upload = multer({ storage: multer.memoryStorage() });
//const upload = multer({ dest: path.join(__dirname, 'uploads/') });


// Middleware parsing
app.use(cookieParser());
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

// PENTING: Tambahkan baris ini untuk mempercayai proxy
// Ini diperlukan di VPS yang menggunakan reverse proxy seperti CyberPanel
app.set('trust proxy', 1); 

// Session setup
app.use(session({
    secret: process.env.SESSION_SECRET || 'secret_key_anda',
    resave: false,
    saveUninitialized: true,
    // PENTING: Tambahkan properti 'cookie' ini
    // 'secure: true' harus diatur saat menggunakan HTTPS
    cookie: {
      secure: process.env.NODE_ENV === 'production', // hanya secure di https
      httpOnly: true,   // keamanan extra
      sameSite: 'lax'
  }
  
}));

// Setup partials untuk hbs
hbs.registerPartials(path.join(__dirname, 'views/layouts'));

// Helper untuk debug JSON di template hbs
hbs.registerHelper('json', (context) => JSON.stringify(context, null, 2));

// Fungsi ubah array flat menu jadi tree berdasarkan parent-child relationship

// Fungsi bikin tree (urutkan berdasarkan urutan juga)
function buildMenuTree(hris_menus) {
  const map = {};
  const roots = [];

  hris_menus.forEach(menu => {
    map[menu.id] = { ...menu, children: [] };
  });

  hris_menus.forEach(menu => {
    if (menu.parent === 0) {
      roots.push(map[menu.id]);
    } else if (map[menu.parent]) {
      map[menu.parent].children.push(map[menu.id]);
    }
  });

  // Urutkan children berdasarkan urutan
  function sortTree(nodes) {
    nodes.sort((a, b) => a.urutan - b.urutan);
    nodes.forEach(n => {
      if (n.children.length) sortTree(n.children);
    });
  }

  sortTree(roots);

  return roots;
}

// Tandai menu aktif berdasarkan current path
function markActiveHris_menus(hris_menus, currentPath) {
  return hris_menus.map(menu => {
    const isActive = menu.link === currentPath;

    const children = (menu.children || []).map(child => ({
      ...child,
      active: child.link === currentPath,
    }));

    const parentActive = children.some(child => child.active);

    return {
      ...menu,
      active: isActive || parentActive,
      children,
    };
  });
}

// Fungsi load model dengan hapus cache agar reload setiap kali dipanggil
function loadModel(modelPath) {
  delete require.cache[require.resolve(modelPath)];
  return require(modelPath);
}

// Load model dari core atau custom
function loadDynamicModel(page) {
  const coreModelPath = path.join(__dirname, 'models', 'core', `${page}.js`);
  const customModelPath = path.join(__dirname, 'models', 'custom', `${page}.js`);

  if (fs.existsSync(coreModelPath)) return loadModel(coreModelPath);
  if (fs.existsSync(customModelPath)) return loadModel(customModelPath);
  return null;
}

// Set view engine
app.set('views', path.join(__dirname, 'views')); // <-- penting
app.set('view engine', 'hbs');

// ===== Block akses folder yang tidak boleh diakses langsung =====
app.use((req, res, next) => {
  const blockedPatterns = [
    "/public/files",
    "/public/uploads",
    "/public/profile",
    "/public/print",
    "/public/user"
  ];

  // === Path yang diizinkan meskipun berada di folder blocked ===
  const allowedExceptions = [
    "/public/files/logo"
  ];

  // Jika URL cocok whitelist → izinkan tanpa cek session
  if (allowedExceptions.some(path => req.url.startsWith(path))) {
    return next();
  }

  // Cek apakah folder termasuk yang diblok
  const isBlocked = blockedPatterns.some(pattern => req.url.startsWith(pattern));

  // Kalau bukan path yang diblok → lanjut
  if (!isBlocked) return next();

  // Kalau blok tapi user BELUM login → kasih 404
  if (!req.session || !req.session.userId) {
    return res.status(404).send("File Not Found, Mohon ketik url dengan benar!");
  }

  // Kalau user login → izinkan akses file
  next();
});

// Static folder
app.use('/public', express.static(path.join(__dirname, 'public')));

// Middleware cek remember_token dari cookie dan set session jika belum login
app.use((req, res, next) => {
  if (req.session.loggedin) return next();

  const token = req.cookies?.remember_token;
  if (!token) return next();

  db.query('SELECT * FROM users WHERE remember_token = ?', [token], (err, results) => {
    if (err || results.length === 0) return next();

    const user = results[0];
    req.session.loggedin = true;
    req.session.userId = user.id;
    req.session.this_user_fullname = user.username;
    req.session.userName = user.username;
    req.session.this_user_email = user.email;
    req.session.this_user_photo = user.web_path;
    req.session.id_m_karyawan = user.id_m_karyawan ?? "0";

    console.log('Session after set:', req.session); // Debug
    next();
  });
});

// Pasang AsyncLocalStorage middleware, supaya setiap request punya context terpisah
app.use((req, res, next) => {
  asyncLocalStorage.run(new Map(), () => {
    asyncLocalStorage.getStore().set('userId', req.session.userId || null);
    next();
  });
  
});

// Middleware assign userName dan userId ke res.locals supaya bisa diakses di template
app.use((req, res, next) => {
  if (req.session.loggedin) {
    res.locals.userName = req.session.userName;
    res.locals.userId = req.session.userId;
    res.locals.this_user_fullname = req.session.this_user_fullname;
    res.locals.this_user_email = req.session.this_user_email;
    res.locals.this_user_photo = req.session.this_user_photo;
    res.locals.id_m_karyawan = req.session.id_m_karyawan;
  } else {
    res.locals.userName = null;
    res.locals.userId = null;
  }
  next();
});

// app.use(async (req, res, next) => {

//   try {

//     if (!req.session.loggedin) {
//       res.locals.hris_menus = [];
//       res.locals.customize = null;
//       return next();
//     }

//     const userId = req.session.userId || 0;

//     // 🔥 PARALLEL (bukan await satu2)
//     const hris_menusModel = require('./models/core/hris_menus');
//     const profileModel = require('./models/core/profile');

//     const [menus, profile] = await Promise.all([
//       new Promise((resolve) => {
//         hris_menusModel.getHris_menus((err, data) => {
//           resolve(err ? [] : data);
//         });
//       }),
//       profileModel.getCustom({ userId })
//     ]);

//     // MENU
//     const tree = buildMenuTree(menus);
//     res.locals.hris_menus = markActiveHris_menus(tree, req.path);

//     const currentMenu = menus.find(m => m.link === req.path);

//     res.locals.id_hris_menus_pages = currentMenu?.id || '';
//     res.locals.title_pages = currentMenu?.title || '';
//     res.locals.info_pages = currentMenu?.keterangan || '';
//     res.locals.currentPath = req.path;

//     // PROFILE
//     res.locals.customize = profile?.user_custom || null;

//     next();

//   } catch (err) {
//     next(err);
//   }
// });

app.use(async (req, res, next) => {

  // ==================================================
  // ✅ JALANKAN HANYA SAAT RENDER HALAMAN (HBS)
  // ==================================================
  const isPageRequest =
    req.method === 'GET' &&
    req.headers.accept &&
    req.headers.accept.includes('text/html');

  if (!isPageRequest) {
    return next();
  }

  try {

    if (!req.session.loggedin) {
      res.locals.hris_menus = [];
      res.locals.customize = null;
      return next();
    }

    const fs = require('fs');
    const path = require('path');

    const userId = req.session.userId || 0;

    const hris_menusModel = require('./models/core/hris_menus');
    const profileModel = require('./models/core/profile');

    // 🔥 AUTO SCAN models/custom untuk file select2_
    const select2Dir = path.join(__dirname, 'models/custom');

    let select2Fns = [];

    if (fs.existsSync(select2Dir)) {
      fs.readdirSync(select2Dir)
        .filter(file => /^select2_.*\.js$/i.test(file))
        .forEach(file => {

          const mod = require(path.join(select2Dir, file));

          Object.keys(mod).forEach(fn => {
            if (fn.startsWith('select2_') && typeof mod[fn] === 'function') {
              select2Fns.push(mod[fn]);
            }
          });

        });
    }

    const select2Promises = select2Fns.map(fn =>
      fn({ page: 1, search: '' }).catch(() => ({}))
    );

    const [menus, profile, ...select2Results] = await Promise.all([
      new Promise((resolve) => {
        hris_menusModel.getHris_menus((err, data) => {
          resolve(err ? [] : data);
        });
      }),
      profileModel.getCustom({ userId }),
      ...select2Promises
    ]);

    // MENU
    const tree = buildMenuTree(menus);
    res.locals.hris_menus = markActiveHris_menus(tree, req.path);

    const currentMenu = menus.find(m => m.link === req.path);

    res.locals.id_hris_menus_pages = currentMenu?.id || '';
    res.locals.title_pages = currentMenu?.title || '';
    res.locals.info_pages = currentMenu?.keterangan || '';
    res.locals.currentPath = req.path;

    // PROFILE
    res.locals.customize = profile?.user_custom || null;

    // 🔥 inject semua select2 ke HBS
    select2Results.forEach(obj => {
      if (obj && typeof obj === 'object') {
        Object.assign(res.locals, obj);
      }
    });

    next();

  } catch (err) {
    console.error("SELECT2 AUTO LOAD ERROR:", err); // biar keliatan error asli
    next(err);
  }
});


// hbs.registerHelper('renderMenu', function(hris_menus, options) {
hbs.registerHelper('renderMenu', function(hris_menus = [], options) {
  const level = options.hash.level || 0;
  const ulClass = level === 0 ? 'nav nav-pills nav-sidebar flex-column' : 'nav nav-treeview';

  let out = `<ul class="${ulClass}"${level === 0 ? ' data-widget="treeview" role="menu" data-accordion="false"' : ''}>`;

  hris_menus.forEach(menu => {
    const hasChildren = menu.children && menu.children.length > 0;
    const activeClass = menu.active ? 'active menu-open' : '';
    const link = hasChildren ? '#' : (menu.link || '#');
    const icon = menu.icon || 'far fa-circle';

    // indent dasar untuk icon (ubah angka kalau mau lebih/kurang)
    const baseIndent = 10; // px dari kiri untuk root
    const indent = baseIndent + level * 15; // level deeper -> geser icon lebih kanan

    out += `<li class="nav-item ${hasChildren ? 'has-treeview' : ''} ${activeClass}">`;
    // gunakan flex agar icon + teks sejajar, dan teks wrap di dalam span
    out += `<a href="${link}" class="nav-link ${menu.active ? 'active' : ''}" style="display:flex; align-items:flex-start;">`;
    out += `<i class="nav-icon ${icon}" style="margin-left:${indent}px; min-width:20px;"></i>`;
    out += `<p class="nav-text" style="display:block; margin-left:8px; line-height:1.2;">${menu.title}</p>`;
    if (hasChildren) {
      out += `<i class="right fas fa-angle-left" style="margin-left:auto;"></i>`;
    }

    out += `</a>`;

    if (hasChildren) {
      out += hbs.handlebars.helpers.renderMenu(menu.children, { hash: { level: level + 1 } });
    }

    out += '</li>';
  });

  out += '</ul>';
  return new hbs.handlebars.SafeString(out);
});

/**
 * Contoh Filter HBS
 * {{#each select2_jabatan_m}} 
    {{#if (eq this.id 1)}}
      <option value="{{this.id}}">{{this.nama}}</option>
    {{/if}}
  {{/each}}
*/
hbs.registerHelper('eq', function (a, b) {
  return a == b;
});

// Middleware untuk appName
app.use((req, res, next) => {
  db.query('SELECT nama, web_path, login_foto FROM settings WHERE id = 1', (err, results) => {
    res.locals.appName = err ? 'AdminLTE' : results[0]?.nama || 'AdminLTE';
    res.locals.appFavicon = err 
      ? '../public/dist/img/user2-160x160.jpg' 
      : results[0]?.web_path 
          ? `..${results[0].web_path.replace(/^(\.\.\/)?/, '')}` 
          : '../public/dist/img/user2-160x160.jpg';
    res.locals.appLoginFoto = err 
      ? '../public/dist/img/user2-160x160.jpg' 
      : results[0]?.login_foto 
          ? `..${results[0].login_foto.replace(/^(\.\.\/)?/, '')}` 
          : '../public/dist/img/user2-160x160.jpg';

    next(); // lanjut ke middleware/route berikutnya
  });
});


// Middleware cek login
function isLoggedIn(req, res, next) {
  if (req.session.loggedin) return next();
  res.redirect('/login');
}

// Middleware redirect jika sudah login
function redirectIfLoggedIn(req, res, next) {
  if (req.session.loggedin) return res.redirect('/dashboard');
  next();
}

// Routes halaman utama dan autentikasi
app.get('/', redirectIfLoggedIn, (req, res) => res.render('core/login'));
app.get('/register', redirectIfLoggedIn, (req, res) => res.render('core/register'));
app.get('/login', redirectIfLoggedIn, (req, res) => res.render('core/login'));

app.get('/dashboard', isLoggedIn, (req, res) => {
  res.render('core/dashboard');
});

app.get('/logout', (req, res) => {
  const userId = req.session.userId;

  db.query('UPDATE users SET remember_token = NULL WHERE id = ?', [userId], () => {
    res.clearCookie('remember_token');
    req.session.destroy(() => res.redirect('/login'));
  });
});

// Import handler register dan login dari model (fixed)
const handleRegister = require('./models/core/register');
const handleLogin = require('./models/core/login');
const { getCipherInfo } = require('crypto');

// Routes proses register dan login
app.post('/auth/register', handleRegister);
app.post('/auth/login', handleLogin);

// Route update customize setting user
app.post('/update-customize', isLoggedIn, (req, res) => {
  const userId = req.session.userId;
  const { key, value } = req.body;

  const allowedKeys = [
    'dark_mode', 'layout_navbar_fixed', 'dropdown_legacy', 'no_border', 'sidebar_collapse',
    'layout_fixed', 'sidebar_mini', 'sidebar_mini_md', 'sidebar_mini_xs',
    'nav_flat', 'nav_legacy', 'nav_compact', 'nav_child_indent', 'nav_collapse_hide_child',
    'sidebar_no_expand', 'layout_footer_fixed'
  ];

  if (!allowedKeys.includes(key)) {
    return res.status(400).send('Invalid key');
  }

  const sql = `UPDATE user_customize SET ${key} = ? WHERE id_users = ?`;
  db.query(sql, [value, userId], (err) => {
    if (err) {
      console.error(err);
      return res.status(500).send('Update failed');
    }
    res.send('OK');
  });
});

const forgotPasswordModel = loadModel(path.join(__dirname, 'models/core/forgot_password'));

// Render halaman forgot password
app.get('/forgot-password', redirectIfLoggedIn, (req, res) => {
  res.render('core/forgot_password', { message: req.query.message, error: req.query.error });
});

// Handle submit email untuk request reset password
app.post('/forgot-password/send', async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) {
      return res.redirect('/forgot-password?error=' + encodeURIComponent('Email wajib diisi'));
    }

    const result = await forgotPasswordModel.sendResetEmail(email);

    if (result.success) {
      return res.redirect('/forgot-password?message=' + encodeURIComponent('Link reset password telah dikirim ke email Anda'));
    } else {
      return res.redirect('/forgot-password?error=' + encodeURIComponent(result.message));
    }
  } catch (err) {
    console.error(err);
    res.redirect('/forgot-password?error=' + encodeURIComponent('Terjadi kesalahan server'));
  }
});

// Render halaman reset password dengan token validasi
app.get('/forgot-password/reset/:token', redirectIfLoggedIn, async (req, res) => {
  const { token } = req.params;
  try {
    const isValid = await forgotPasswordModel.verifyToken(token);
    if (!isValid) {
      return res.redirect('/login?error=' + encodeURIComponent('Token reset password tidak valid atau sudah kadaluarsa'));
    }
    res.render('core/reset_password', { token });
  } catch (err) {
    console.error(err);
    res.redirect('/login?error=' + encodeURIComponent('Terjadi kesalahan server'));
  }
});

// Handle submit password baru dengan token
app.post('/forgot-password/reset', async (req, res) => {
  const { token, password, passwordConfirm } = req.body;

  if (!password || !passwordConfirm) {
    return res.redirect('/forgot-password/reset/' + token + '?error=' + encodeURIComponent('Password dan konfirmasi wajib diisi'));
  }
  if (password !== passwordConfirm) {
    return res.redirect('/forgot-password/reset/' + token + '?error=' + encodeURIComponent('Password dan konfirmasi tidak sama'));
  }

  try {
    const result = await forgotPasswordModel.resetPassword(token, password);
    if (result.success) {
      res.redirect('/login?message=' + encodeURIComponent('Password berhasil diubah, silakan login'));
    } else {
      res.redirect('/forgot-password/reset/' + token + '?error=' + encodeURIComponent(result.message));
    }
  } catch (err) {
    console.error(err);
    res.redirect('/forgot-password/reset/' + token + '?error=' + encodeURIComponent('Terjadi kesalahan server'));
  }
});

//HAK AKSES USER SESUAI MENU DAN PERMISSION
function getAccessibleHris_menusLinks(userId, callback) {
  const sql = `
    SELECT a.link
    FROM hris_menus a
    WHERE a.is_active = 1 AND a.link <> '#'
      AND a.id IN (
        SELECT DISTINCT c.id_hris_menus
        FROM users e
        JOIN users_permissions a ON a.id_users = e.id
        JOIN permissions b ON b.id = a.id_permissions
        JOIN hris_menus_permissions c ON c.id_permissions = b.id
        JOIN hris_menus d ON d.id = c.id_hris_menus
        WHERE e.id = ?

        UNION ALL

        SELECT
          hris_menus.id
        FROM hris_menus
        where id = 1
      )
    ORDER BY a.urutan ASC
  `;

  db.query(sql, [userId], (err, results) => {
    if (err) return callback(err);

    const links = results.map(r => r.link);
    callback(null, links);
  });
}

app.get('/:page', (req, res, next) => {
  const page = req.params.page;
  if (page === 'favicon.ico') return res.status(204).end();

  // 🔹 Cek apakah view ada di folder views/public/
  const publicView = path.join(__dirname, 'views', 'public', `${page}.hbs`);
  if (fs.existsSync(publicView)) {
    // Kalau ada di public/, render langsung tanpa login
    const viewRelativePath = path
      .relative(path.join(__dirname, 'views'), publicView)
      .replace(/\\/g, '/')
      .replace(/\.hbs$/, '');
    return res.render(viewRelativePath);
  }

  // 🔒 Kalau bukan public, wajib login
  if (!req.session || !req.session.userId) {
    return res.redirect('/login');
  }

  const userId = req.session.userId;

  getAccessibleHris_menusLinks(userId, (err, allowedLinks) => {
    if (err) return next(err);

    if (!allowedLinks.includes('/' + page)) {
      res.status(403);
      return res.render('core/error_404');
    }

    // 🔍 Cek view di core/ atau custom/
    const coreView = path.join(__dirname, 'views', 'core', `${page}.hbs`);
    const customView = path.join(__dirname, 'views', 'custom', `${page}.hbs`);
    const viewFile = fs.existsSync(coreView)
      ? coreView
      : fs.existsSync(customView)
      ? customView
      : null;

    if (!viewFile) return res.status(404).send('Page not found');

    const model = loadDynamicModel(page);
    if (!model) return res.status(404).send('Model not found');

    let data = {};
    if (typeof model.getData === 'function') {
      model.getData()
        .then((result) => {
          data = result || {};
          const viewRelativePath = path
            .relative(path.join(__dirname, 'views'), viewFile)
            .replace(/\\/g, '/')
            .replace(/\.hbs$/, '');

          res.render(viewRelativePath, { ...data });
        })
        .catch(next);
    } else {
      const viewRelativePath = path
        .relative(path.join(__dirname, 'views'), viewFile)
        .replace(/\\/g, '/')
        .replace(/\.hbs$/, '');

      res.render(viewRelativePath, { ...data });
    }
  });
});

// Universal POST untuk insert/update (dengan file support)
app.post('/:page', isLoggedIn, upload.any(), async (req, res) => {
  const page = req.params.page;
  console.log(req.path);

  const model = loadDynamicModel(page);
  if (!model) return res.status(404).send('Model not found');

  try {
    const payload = { ...req.body };

    // Tambahkan semua file dari req.files ke payload
    if (req.files && req.files.length > 0) {
      req.files.forEach(file => {
        // fieldname sesuai input di form
        payload[file.fieldname] = file; // kirim object file ke model
        // optional: payload['web_path_' + file.fieldname] = `/uploads/${file.filename}`;
      });
    }

    // Normalisasi checkbox
    for (const key in payload) {
      if (payload[key] === 'on') payload[key] = 1;
      else if (payload[key] === undefined) payload[key] = 0;
    }

    const { id, ...data } = payload;

    let insertedOrUpdatedId = id;
    let actionType = '';
    let resultObj = null;

    if (id && typeof model.updateData === 'function') {
      resultObj = await model.updateData(id, data, res.locals.userId);
      insertedOrUpdatedId = id;
      actionType = 'EDIT';
    } else if (typeof model.insertData === 'function') {
      resultObj = await model.insertData(data, res.locals.userId);
      insertedOrUpdatedId = resultObj?.id || insertedOrUpdatedId;
      actionType = 'CREATE';
    } else {
      return res.status(400).send('Fungsi insert/update tidak ditemukan di model');
    }

    // Logging aktivitas, skip untuk page "profile"
    if (page !== 'profile') {
      const tableName = resultObj?.table || page; // pakai table dari model jika ada, kalau nggak pakai page
      const logger = new ActivityLogger(tableName, res.locals);
      await logger.log(actionType, insertedOrUpdatedId, '');
    }

    // =====================================
    //  ⬇ RESPON FINAL + OPTIONAL DEBUG ⬇
    // =====================================
    res.json({
      success: true,
      id: insertedOrUpdatedId,
      action: actionType,
      debug: resultObj?.debug || null // <-- kalo model ada debug, ikut kirim
    });

  } catch (err) {
    console.error(`POST error on /${page}:`, err);
    res.status(500).json({
      success: false,
      message: err.message,
      code: err.code
    });
  }
});

// Universal POST untuk delete
app.post('/:page/delete/:id', isLoggedIn, async (req, res) => {
  const page = req.params.page;
  const id = req.params.id;

  const model = loadDynamicModel(page);
  if (!model) return res.status(404).send('Model not found');

  try {
    if (typeof model.deleteData === 'function') {

      const resultObj = await model.deleteData(id); 
      // resultObj diusahakan { id, table } biar seragam kayak nonaktifData

      // Logging aktivitas
      const tableName = resultObj?.table || page;
      const logger = new ActivityLogger(tableName, res.locals);
      await logger.log('DELETE', resultObj?.id || id, '');

      res.json({
        success: true,
        id: resultObj?.id || id,
        action: 'DELETE'
      });

    } else {
      res.status(400).send('deleteData function not found in model');
    }
  } catch (err) {
    console.error(`DELETE error on /${page}/delete/${id}:`, err);
    res.status(500).send('Gagal menghapus data.');
  }
});

// Universal POST untuk nonaktif
app.post('/:page/nonaktif/:id', isLoggedIn, async (req, res) => {
  const page = req.params.page;
  const id = req.params.id;

  const model = loadDynamicModel(page);
  if (!model) return res.status(404).send('Model not found');

  try {
    if (typeof model.nonaktifData === 'function') {

      const resultObj = await model.nonaktifData(id); // pastikan model return { id, table } jika memungkinkan

      // Logging aktivitas
      const tableName = resultObj?.table || page; // pakai table dari model jika ada
      const logger = new ActivityLogger(tableName, res.locals);
      await logger.log('NONAKTIF', resultObj?.id || id, '');

      res.json({
        success: true,
        id: resultObj?.id || id,
        action: 'NONAKTIF'
      });

    } else {
      res.status(400).send('nonaktifData function not found in model');
    }
  } catch (err) {
    console.error(`NONAKTIF error on /${page}/nonaktif/${id}:`, err);
    res.status(500).send('Gagal menonaktifkan data.');
  }
});

// Universal POST untuk aktifkan
app.post('/:page/aktifkan/:id', isLoggedIn, async (req, res) => {
  const page = req.params.page;
  const id = req.params.id;

  const model = loadDynamicModel(page);
  if (!model) return res.status(404).send('Model not found');

  try {
    if (typeof model.aktifkanData === 'function') {

      const resultObj = await model.aktifkanData(id); // pastikan model return { id, table } jika memungkinkan

      // Logging aktivitas
      const tableName = resultObj?.table || page; // pakai table dari model jika ada
      const logger = new ActivityLogger(tableName, res.locals);
      await logger.log('ACTIVATE', resultObj?.id || id, '');

      res.json({
        success: true,
        id: resultObj?.id || id,
        action: 'ACTIVATE'
      });

    } else {
      res.status(400).send('aktifkanData function not found in model');
    }
  } catch (err) {
    console.error(`aktifkan error on /${page}/aktifkan/${id}:`, err);
    res.status(500).send('Gagal meaktifkan data.');
  }
});

app.post('/api/data/:modelName', async (req, res) => {
  const { modelName } = req.params;
  const { method = 'getData', ...params } = req.body;

  // Tambahkan userId dari session ke params agar model dapat akses userId
  if (req.session && req.session.userId) {
    params.userId = req.session.userId;
  }

  // Cari model
  let modelPath = path.resolve(__dirname, 'models/custom', modelName + '.js');
  if (!fs.existsSync(modelPath)) {
    modelPath = path.resolve(__dirname, 'models/core', modelName + '.js');
    if (!fs.existsSync(modelPath)) {
      return res.status(404).json({ error: 'Model tidak ditemukan' });
    }
  }

  try {
    const Model = require(modelPath);

    if (typeof Model[method] !== 'function') {
      return res.status(400).json({ error: `Model tidak support method ${method}` });
    }

    // Panggil method dengan params yang sudah ada userId
    const data = await Model[method](params);
    res.json({ data });

  } catch (err) {
    console.error(err);
    res.status(500).json({
      success: false,
      message: err.message,
      code: err.code
    });
  }
});

app.use((req, res, next) => {
  console.log('REQ:', req.method, req.path, 'Cookies:', req.cookies);
  next();
});

app.use((err, req, res, next) => {
  console.error('Unhandled error:', err); // log di server console
  res.status(500).json({ 
    error: err.message, 
    stack: process.env.NODE_ENV !== 'production' ? err.stack : undefined 
  });
});

app.get('/pdf/:modelName/:pdfFunc?', async (req, res) => {
  const { modelName, pdfFunc } = req.params;
  const filter = req.query || {};

  // cari model di folder custom, kalau tidak ada coba core
  let modelPath = path.resolve(__dirname, 'models/custom', modelName + '.js');
  if (!fs.existsSync(modelPath)) {
    modelPath = path.resolve(__dirname, 'models/core', modelName + '.js');
    if (!fs.existsSync(modelPath)) {
      return res.status(404).send(`Model "${modelName}" tidak ditemukan`);
    }
  }

  try {
    const Model = require(modelPath);

    // ambil semua fungsi pdf yang tersedia
    const pdfFunctions = Object.keys(Model).filter(
      fn => typeof Model[fn] === 'function' && fn.toLowerCase().includes('pdf')
    );

    if (pdfFunctions.length === 0) {
      return res
        .status(404)
        .send(`Model "${modelName}" tidak punya fungsi PDF`);
    }

    // tentukan fungsi yang akan dipakai
    let chosenFunc;
    if (!pdfFunc) {
      // default kalau pdfFunc kosong
      chosenFunc = 'generatePDF';
    } else if (pdfFunctions.includes(pdfFunc)) {
      // kalau pdfFunc ada di daftar fungsi PDF
      chosenFunc = pdfFunc;
    } else {
      // kalau pdfFunc ada di URL tapi tidak ditemukan di model
      return res
        .status(404)
        .send(
          `Fungsi "${pdfFunc}" tidak ditemukan di model "${modelName}". Tersedia: ${pdfFunctions.join(', ')}`
        );
    }

    // cek lagi apakah fungsi benar-benar ada di model
    if (typeof Model[chosenFunc] !== 'function') {
      return res
        .status(404)
        .send(
          `Fungsi "${chosenFunc}" tidak tersedia di model "${modelName}"`
        );
    }

    // jalankan fungsi PDF
    await Model[chosenFunc](res, filter);

  } catch (err) {
    console.error('[PDF ERROR]', err);
    res
      .status(500)
      .send('Terjadi kesalahan saat generate PDF: ' + err.message);
  }
});

// Route universal untuk Codular & Postman
app.post('/api/:modelName', async (req, res) => {
  const { modelName } = req.params;
  const params = { ...req.body, ...req.query };

  if (req.session && req.session.userId) {
    params.userId = req.session.userId;
  }

  // Cek model di custom dulu, lalu core
  let modelPath = path.resolve(__dirname, 'models/api', modelName + '.js');
  if (!fs.existsSync(modelPath)) {
    return res.status(404).json({ success: false, error: 'Model tidak ditemukan' });
  }

  try {
    const Model = require(modelPath);

    if (typeof Model.sendApi !== 'function') {
      return res.status(400).json({ success: false, error: `Model ${modelName} tidak punya method sendApi` });
    }

    const result = await Model.sendApi(params);

    // Jika hasilnya object → kirim JSON
    // Jika hasilnya angka → kirim sebagai string agar Codular bisa baca
    if (typeof result === 'object') {
      res.json(result);
    } else {
      res.type('text/plain').send(String(result)); // <--- penting buat Codular
    }

  } catch (err) {
    console.error('API Error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});


// Tambahkan body parser limit besar agar file >1MB bisa masuk
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

app.post('/api/upload/:modelName', upload.single('file'), async (req, res) => {
  const { modelName } = req.params;
  const params = { ...req.body, ...req.query };

  if (req.session && req.session.userId) params.userId = req.session.userId;

  if (req.file) {
    params.file = req.file; // buffer, originalname, mimetype
  } else {
    return res.status(400).json({ success: false, message: 'File belum dipilih' });
  }

  const modelPath = path.resolve(__dirname, 'models/api', modelName + '.js');
  if (!fs.existsSync(modelPath)) {
    return res.status(404).json({ success: false, error: 'Model tidak ditemukan' });
  }

  try {
    const Model = require(modelPath);

    if (typeof Model.sendApi !== 'function') {
      return res.status(400).json({ success: false, error: `Model ${modelName} tidak punya method sendApi` });
    }

    const result = await Model.sendApi(params);
    res.json(result);

  } catch (err) {
    console.error('Upload API Error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// Jalankan server
app.listen(5010, () => {
  console.log('Server berjalan di http://localhost:5010');
});

// const PORT = process.env.PORT || 500; // Passenger akan set PORT
// app.listen(PORT, () => {
//   console.log(`Server berjalan di port ${PORT}`);
// });
