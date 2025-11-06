const db = require('../../utils/db');
const { getUserId } = require('../../utils/asyncContext');  // ambil id_users
const CodeGenerator = require('../../utils/generateCode');   // pastikan path benar
const ActivityLogger = require('../../utils/activityLogger'); // sesuaikan path

// Helper Promise wrapper
async function queryAsync(sql, params = []) {
  const pool = await db.getPool();
  const request = pool.request();

  // Bind params seperti MySQL
  params.forEach((p, i) => {
    request.input(`p${i}`, p);
  });

  let paramIndex = 0;
  let sqlFixed = sql.replace(/\?/g, () => `@p${paramIndex++}`);

  // Jika query INSERT dan belum ada OUTPUT INSERTED, tambahkan otomatis
  if (/^\s*insert/i.test(sql) && !/OUTPUT\s+INSERTED/i.test(sql)) {
    // Sisipkan OUTPUT INSERTED.id AS insertId sebelum VALUES
    sqlFixed = sqlFixed.replace(/values/i, 'OUTPUT INSERTED.id AS insertId VALUES');
  }

  const result = await request.query(sqlFixed);

  const queryType = sql.trim().split(' ')[0].toLowerCase();

  if (queryType === 'select') {
    return result.recordset; // Array langsung
  } else if (queryType === 'insert') {
    // Assign insertId otomatis jika ada OUTPUT INSERTED.id
    const insertId = result.recordset?.[0]?.insertId ?? null;
    return {
      insertId,
      affectedRows: result.rowsAffected[0] || 0
    };
  } else if (queryType === 'update' || queryType === 'delete') {
    return { affectedRows: result.rowsAffected[0] || 0 };
  } else {
    return result;
  }
}

// cek apakah pernah update tahapan
exports.sendApi = async ({
  username,
  kodekoli,
  tahapan,
  timestamp,
}) => {
  try {
    
    // Cek SJ
    var cek_koli = await queryAsync(`
      SELECT 
        a.id id_apix_jadwalmuat_koli,
        a.id_apix_packinglist,
        a.id_apix_jadwalmuat
      FROM apix_jadwalmuat_koli a
      LEFT JOIN apix_packinglist b on b.id = a.id_apix_packinglist
      WHERE b.kode = ? AND a.is_active = 1 AND b.is_active = 1
    `, [kodekoli]);

    if (!cek_koli || cek_koli.length === 0) {
      return 'Kode Koli tidak ditemukan!';
    } else {
      var id_apix_jadwalmuat_koli = cek_koli[0].id_apix_jadwalmuat_koli;

      //cek apakah nosjcaption sudah ada, kalau ada 
      var track = await queryAsync(`
        SELECT 
          a.id,
          b.kode,
          tglmuat,
          tglkirim
        FROM apix_jadwalmuat_koli a
        LEFT JOIN apix_packinglist b ON b.id = a.id_apix_packinglist
        WHERE a.id = ? AND a.is_active = 1
        `, [id_apix_jadwalmuat_koli]
      );

      var tglmuat = track[0].tglmuat;
      var tglkirim = track[0].tglkirim;
      
      //Definisi tahapan
      if (tahapan == "Muat") {
        //Muat
        if (tglmuat != null) {
          return 'Update Koli Gagal, Kode Koli sudah pernah dimuat!';
        } else {
          var track = await queryAsync(`
            SELECT 
              id as id_users
            FROM users 
            WHERE username = ? AND is_active = 1
            `, [username]
          );
          var id_users = track[0].id_users;

          const update_data = {
            start_at: timestamp,
            kodekoli: kodekoli,
            id_users_muat: id_users,
            dimuatoleh: username,
            tglmuat: timestamp,
          };

          // Jalankan query update dengan prepared statement SET ?
          const sql = `UPDATE apix_jadwalmuat_koli SET ? WHERE id = ?`;
          await queryAsync(sql, [update_data, id_apix_jadwalmuat_koli]);

          // Buat ActivityLogger dengan username
          const logger = new ActivityLogger('apix_jadwalmuat_koli', { id_users, userName: username });
          await logger.log('EDIT', id_apix_jadwalmuat_koli, 'SCAN Muat Koli APPS: ');

          return 'Data berhasil disimpan';
        }
      } else {

        //Kirim
        if (tglkirim != null) {
          return 'Update Koli Gagal, Kode Koli sudah pernah dikirim!';
        } else {
          var track = await queryAsync(`
            SELECT 
              id as id_users
            FROM users 
            WHERE username = ? AND is_active = 1
            `, [username]
          );
          var id_users = track[0].id_users;

          const update_data = {
            start_at: timestamp,
            kodekoli: kodekoli,
            id_users_kirim: id_users,
            dikirimoleh: username,
            tglkirim: timestamp,
          };

          // Jalankan query update dengan prepared statement SET ?
          const sql = `UPDATE apix_jadwalmuat_koli SET ? WHERE id = ?`;
          await queryAsync(sql, [update_data, id_apix_jadwalmuat_koli]);

          // Buat ActivityLogger dengan username
          const logger = new ActivityLogger('apix_jadwalmuat_koli', { id_users, userName: username });
          await logger.log('EDIT', id_apix_jadwalmuat_koli, 'SCAN Kirim Koli APPS: ');

          return 'Data berhasil disimpan';
        }
      }
    }

  } catch (err) {
    console.error('sendApi error:', err);
    return err.message;
  }
};