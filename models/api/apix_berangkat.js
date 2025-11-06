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

exports.sendApi = async ({
  username,
  nosj,
  nopol,
  tahapan,
  status,
  timestamp,
  keterangan,
  latilongi,
  alamat,
  diterimaoleh
}) => {
  try {
    
    // Cek SJ
    var cek_sj = await queryAsync(`
      SELECT 
        a.id AS id_apix_jadwalmuat,
        b.nopol
      FROM apix_jadwalmuat a
      LEFT JOIN apix_m_kendaraan b on b.id = a.id_apix_m_kendaraan
      WHERE a.nosj = ? AND a.is_active = 1
    `, [nosj]);

    if (!cek_sj || cek_sj.length === 0) {
      return 'No SJ tidak ditemukan!';
    } else {
      var id_apix_jadwalmuat = cek_sj[0].id_apix_jadwalmuat;
      var nopol_header = cek_sj[0].nopol;

      //cek apakah nosjcaption sudah ada, kalau ada 
      var track = await queryAsync(`
        SELECT 
          count(id) c_id
        FROM apix_jadwalmuat_tracker 
        WHERE id_apix_jadwalmuat = ? AND is_active = 1 AND tahapan = ?
        `, [id_apix_jadwalmuat, tahapan]
      );
      var c_id = track[0].c_id;
  
      if (c_id > 0) {
        return 'Gagal Berangkat, No SJ sudah pernah diberangkatkan!';
      } else {
        //Cek Nopol harus sama dengan nopol header SJ
        if (nopol == nopol_header) {
          
          var track = await queryAsync(`
            SELECT 
              id as id_users
            FROM users 
            WHERE username = ? AND is_active = 1
            `, [username]
          );
          var id_users = track[0].id_users;

          const insert_data = {
            id_apix_jadwalmuat,
            dilakukanoleh: username,
            nosjcaption: nosj,
            tahapan,
            status,
            start_at: timestamp,
            tgljamtahapan: timestamp,
            created_by: id_users,
            keterangan,
            latilongi,
            alamat,
            diterimaoleh
          };

          const result = await queryAsync(`INSERT INTO apix_jadwalmuat_tracker SET ?`, [insert_data]);
          
          // Ambil ID hasil insert
          const insertedId = result.insertId;

          // Buat ActivityLogger dengan username
          const logger = new ActivityLogger('apix_jadwalmuat_tracker', { id_users, userName: username });
          await logger.log('CREATE', insertedId, 'SCAN BERANGKAT APPS: ');

          return 'Data berhasil disimpan';

        } else {
          return 'Nopol Tidak sesuai!';
        }
        
      }
    }

  } catch (err) {
    console.error('sendApi error:', err);
    return err.message;
  }
};
