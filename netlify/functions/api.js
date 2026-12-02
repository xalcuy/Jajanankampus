const mysql = require('mysql2/promise');
let pool;
const db = () => pool || (pool = mysql.createPool({
  host: process.env.DB_HOST || '127.0.0.1', port: +process.env.DB_PORT || 3306,
  user: process.env.DB_USER || 'root', password: process.env.DB_PASS || '',
  database: process.env.DB_NAME || 'db_jajanan_mahasiswa', connectionLimit: 3, dateStrings: true,
  ssl: process.env.DB_SSL ? { minVersion: 'TLSv1.2', rejectUnauthorized: false } : undefined }));
const out = (d, s = 200) => ({ statusCode: s, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d) });
const q = async (sql, a = []) => (await db().query(sql, a))[0];

exports.handler = async (e) => {
  const m = e.httpMethod, [p, id] = e.path.split('/api/').pop().replace(/\/$/, '').split('/');
  const qs = e.queryStringParameters || {};
  const b = e.body ? JSON.parse(e.body) : {};
  const admin = () => { if (e.headers['x-admin-key'] !== (process.env.ADMIN_KEY || 'admin123')) throw Error('Kunci admin salah'); };
  try {
    if (m === 'GET' && p === 'meta') return out({
      kategori: await q('SELECT * FROM kategori'), penjual: await q('SELECT id_penjual,nama_penjual,jenis_penjual,fakultas FROM penjual') });

    // p.* sudah ikut membawa kolom gambar
    if (m === 'GET' && p === 'produk') return out(await q(
      `SELECT p.*,k.nama_kategori,s.nama_penjual,s.jenis_penjual,s.fakultas,s.no_wa wa_penjual FROM produk p
       JOIN kategori k USING(id_kategori) JOIN penjual s USING(id_penjual) ORDER BY p.id_produk`));

    if (m === 'POST' && p === 'produk') { admin();
      await q('INSERT INTO produk(nama_produk,deskripsi_produk,harga,stok,status_produk,id_penjual,id_kategori,gambar)VALUES(?,?,?,?,?,?,?,?)',
        [b.nama_produk, b.deskripsi_produk || '-', b.harga, b.stok, b.status_produk, b.id_penjual, b.id_kategori, b.gambar || null]);
      return out({ ok: 1 }, 201); }

    if (m === 'PUT' && p === 'produk') { admin();
      await q('UPDATE produk SET harga=?,stok=?,status_produk=?,gambar=? WHERE id_produk=?', [b.harga, b.stok, b.status_produk, b.gambar || null, id]);
      return out({ ok: 1 }); }

    if (m === 'GET' && p === 'pesanan') {
      if (!qs.wa) admin();
      return out(await q(
        `SELECT ps.id_pesanan id,ps.tgl_pesanan tgl,ps.status_pesanan status,ps.metode_bayar metode,ps.lokasi_ambil lokasi,
         pb.nama_pembeli nama,SUM(d.subtotal) total,GROUP_CONCAT(CONCAT(d.jumlah,'x ',pr.nama_produk) SEPARATOR ', ') item
         FROM pesanan ps JOIN pembeli pb USING(id_pembeli) JOIN detail_pesanan d USING(id_pesanan) JOIN produk pr USING(id_produk)
         ${qs.wa ? 'WHERE pb.no_wa=?' : ''} GROUP BY ps.id_pesanan,pb.nama_pembeli ORDER BY ps.id_pesanan DESC LIMIT 50`, qs.wa ? [qs.wa] : [])); }

    if (m === 'PUT' && p === 'pesanan') { admin();
      await q('UPDATE pesanan SET status_pesanan=? WHERE id_pesanan=?', [b.status, id]); return out({ ok: 1 }); }

    if (m === 'POST' && p === 'pesanan') {
      if (!b.nama || !/^\d{9,15}$/.test(b.no_wa || '') || !b.items?.length) throw Error('Nama, nomor WhatsApp (angka), dan isi keranjang wajib diisi');
      const c = await db().getConnection();
      try {
        await c.beginTransaction();
        let [r] = await c.query('SELECT id_pembeli FROM pembeli WHERE no_wa=?', [b.no_wa]);
        let idb = r[0]?.id_pembeli;
        if (!idb) [r] = await c.query('INSERT INTO pembeli(nama_pembeli,fakultas,no_wa)VALUES(?,?,?)', [b.nama, b.fakultas || '-', b.no_wa]), idb = r.insertId;
        [r] = await c.query('INSERT INTO pesanan(tgl_pesanan,metode_bayar,lokasi_ambil,status_pesanan,id_pembeli)VALUES(CURDATE(),?,?,?,?)', [b.metode, b.lokasi, 'Menunggu', idb]);
        const po = r.insertId;
        for (const it of b.items) {
          const [[x]] = await c.query('SELECT harga,stok,nama_produk FROM produk WHERE id_produk=? FOR UPDATE', [it.id]);
          if (!x || it.qty < 1 || x.stok < it.qty) throw Error(`Stok ${x ? x.nama_produk : 'produk'} tidak cukup`);
          await c.query('INSERT INTO detail_pesanan(jumlah,harga_satuan,subtotal,id_produk,id_pesanan)VALUES(?,?,?,?,?)', [it.qty, x.harga, x.harga * it.qty, it.id, po]);
          await c.query("UPDATE produk SET stok=stok-?,status_produk=IF(stok=0,'Habis',status_produk) WHERE id_produk=?", [it.qty, it.id]);
        }
        await c.commit(); return out({ id: po }, 201);
      } catch (err) { await c.rollback(); throw err; } finally { c.release(); } }

    if (m === 'GET' && p === 'rekap') { admin();
      const ok = "ps.status_pesanan<>'Batal'", J = `FROM detail_pesanan d JOIN produk p USING(id_produk) JOIN penjual s USING(id_penjual) JOIN pesanan ps USING(id_pesanan) WHERE ${ok}`;
      return out({
        penjual: await q(`SELECT s.nama_penjual n,s.jenis_penjual j,SUM(d.subtotal) v ${J} GROUP BY s.nama_penjual,s.jenis_penjual ORDER BY v DESC`),
        jenis: await q(`SELECT s.jenis_penjual n,SUM(d.subtotal) v ${J} GROUP BY s.jenis_penjual`),
        terlaris: await q(`SELECT p.nama_produk n,SUM(d.jumlah) v ${J} GROUP BY p.nama_produk ORDER BY v DESC LIMIT 5`),
        status: await q('SELECT status_pesanan n,COUNT(*) v FROM pesanan GROUP BY status_pesanan'),
        menipis: await q("SELECT nama_produk n,stok v FROM produk WHERE stok<30 ORDER BY stok"),
        belumLaku: await q('SELECT nama_produk n FROM produk WHERE id_produk NOT IN(SELECT id_produk FROM detail_pesanan)'),
        langganan: (await q('SELECT COUNT(*) v FROM(SELECT id_pembeli FROM pesanan GROUP BY id_pembeli HAVING COUNT(*)>1)t'))[0].v }); }

    return out({ error: 'Rute tidak ditemukan' }, 404);
  } catch (err) { return out({ error: err.message }, 400); }
};
