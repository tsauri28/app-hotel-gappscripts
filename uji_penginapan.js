/**
 * Uji domain — Sistem Hotel / Penginapan.
 *   node uji_app.js <folder-aplikasi> uji_penginapan.js
 *
 * Mencakup: data contoh & status kamar terhitung, reservasi baru (kode, total, malam),
 * penolakan aturan (tanggal, tamu, kamar, perawatan, bentrok, batas pemesanan),
 * alur check-in → check-out termasuk aturan lunas, pembayaran DP/pelunasan,
 * pembatalan, dashboard, laporan okupansi/pendapatan, dan proteksi hapus master.
 */
module.exports = async ({ api, tok, assert, langkah, ok, tolak }) => {
  const kamar = () => ok(api('data_list', tok, { modul: 'kamar' })).rows;
  const tamu = () => ok(api('data_list', tok, { modul: 'tamu' })).rows;
  const res = (p) => ok(api('reservasi_list', tok, p || { dari: '', sampai: '' }));
  const detail = id => res().find(r => r.id_reservasi === id);
  const PERIOD = { dari: '2000-01-01', sampai: '2999-12-31' };
  const dulu = n => { const d = new Date(); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

  const kmBebas = () => kamar().find(k => k.nomor === '302');
  const kmRawan = () => kamar().find(k => String(k.perawatan) === 'ya');
  const tmu = () => tamu()[0];

  await langkah('data contoh: kamar, tamu, reservasi & status kamar terhitung', () => {
    const K = kamar();
    assert(K.length >= 6, 'kamar contoh kurang');
    assert(tamu().length >= 5, 'tamu contoh kurang');
    const R = res();
    assert(R.length >= 10, 'reservasi contoh kurang');
    ['pesan', 'checkin', 'selesai', 'batal'].forEach(s => assert(R.some(r => r.status === s), 'status ' + s + ' tidak ada di contoh'));
    K.forEach(k => assert(['kosong', 'terisi', 'perawatan'].includes(k.status), 'status kamar ' + k.nomor + ' tidak valid'));
    assert(K.some(k => k.status === 'terisi'), 'harus ada kamar terisi');
    assert(K.filter(k => k.status === 'perawatan').length >= 1, 'harus ada kamar perawatan');
    assert(R.every(r => r.sisa === r.total - r.dibayar), 'sisa tagihan tidak konsisten');
    assert(R.every(r => r.nama_tamu && r.nomor_kamar), 'nama tamu/kamar tidak tergabung');
  });

  /* ---------- reservasi baru ---------- */
  let baru, masaDepan;
  await langkah('reservasi baru: kode harian, total = harga × malam, status Dipesan', () => {
    const r = ok(api('reservasi_baru', tok, {
      tgl_checkin: dulu(0), tgl_checkout: dulu(2), id_kamar: kmBebas().id_kamar,
      id_tamu: tmu().id_tamu, kanal: 'website', catatan: 'Uji reservasi'
    }));
    baru = r;
    assert(/^RSV-\d{8}-\d{3}$/.test(r.kode), 'format kode: ' + r.kode);
    assert.strictEqual(r.status, 'pesan');
    assert.strictEqual(r.dibayar, 0);
    assert.strictEqual(r.jumlah_malam, 2, 'jumlah malam salah');
    const d = detail(r.id_reservasi);
    assert.strictEqual(d.total, Number(kmBebas().harga) * 2, 'total salah');
    assert.strictEqual(d.sisa, d.total, 'sisa salah');
    assert.strictEqual(d.status_bayar, 'belum');
    assert.strictEqual(d.label_kanal, 'Website');
  });

  await langkah('check-out ≤ check-in, tamu/kamar tidak ada ditolak', () => {
    tolak(api('reservasi_baru', tok, { tgl_checkin: dulu(1), tgl_checkout: dulu(1), id_kamar: kmBebas().id_kamar, id_tamu: tmu().id_tamu }), /setelah/);
    tolak(api('reservasi_baru', tok, { tgl_checkin: dulu(1), tgl_checkout: dulu(2), id_kamar: kmBebas().id_kamar, id_tamu: 'TMU9999' }), /Tamu/);
    tolak(api('reservasi_baru', tok, { tgl_checkin: dulu(1), tgl_checkout: dulu(2), id_kamar: 'KMR999', id_tamu: tmu().id_tamu }), /Kamar/);
  });

  await langkah('kamar perawatan & pemesanan terlalu jauh ditolak', () => {
    tolak(api('reservasi_baru', tok, { tgl_checkin: dulu(1), tgl_checkout: dulu(2), id_kamar: kmRawan().id_kamar, id_tamu: tmu().id_tamu }), /perawatan/);
    tolak(api('reservasi_baru', tok, { tgl_checkin: dulu(999), tgl_checkout: dulu(1001), id_kamar: kmBebas().id_kamar, id_tamu: tmu().id_tamu }), /maksimal/);
  });

  await langkah('kamar yang sama pada tanggal beririsan ditolak (bentrok)', () => {
    // irisan dengan reservasi [dulu(0), dulu(2)) yang baru dibuat
    tolak(api('reservasi_baru', tok, { tgl_checkin: dulu(1), tgl_checkout: dulu(3), id_kamar: kmBebas().id_kamar, id_tamu: tmu().id_tamu }), /sudah terpesan/);
    // di luar irisan masih boleh
    ok(api('reservasi_baru', tok, { tgl_checkin: dulu(3), tgl_checkout: dulu(5), id_kamar: kmBebas().id_kamar, id_tamu: tmu().id_tamu }));
  });

  await langkah('check-in sebelum tanggal tiba ditolak', () => {
    const r = res().find(x => x.tgl_checkin === dulu(3) && x.id_kamar === kmBebas().id_kamar);
    assert(r, 'reservasi mendatang tidak ada');
    masaDepan = r.id_reservasi;
    tolak(api('reservasi_status', tok, { id_reservasi: masaDepan, ke: 'checkin' }), /belum tiba/);
  });

  await langkah('check-in sukses → kamar ditandai terisi', () => {
    ok(api('reservasi_status', tok, { id_reservasi: baru.id_reservasi, ke: 'checkin' }));
    assert.strictEqual(detail(baru.id_reservasi).status, 'checkin');
    assert.strictEqual(kamar().find(k => k.id_kamar === kmBebas().id_kamar).status, 'terisi', 'kamar belum terisi');
  });

  /* ---------- pembayaran ---------- */
  await langkah('bayar: nol & melebihi sisa ditolak, DP mengubah status bayar', () => {
    tolak(api('reservasi_bayar', tok, { id_reservasi: baru.id_reservasi, jumlah: 0 }), /tidak valid/);
    tolak(api('reservasi_bayar', tok, { id_reservasi: baru.id_reservasi, jumlah: 999999999 }), /melebihi sisa/);
    const dp = Math.round(detail(baru.id_reservasi).total / 2);
    const r = ok(api('reservasi_bayar', tok, { id_reservasi: baru.id_reservasi, jumlah: dp, metode: 'transfer' }));
    assert.strictEqual(r.status_bayar, 'dp');
    assert.strictEqual(r.sisa, detail(baru.id_reservasi).total - dp);
    assert.strictEqual(detail(baru.id_reservasi).pembayaran.length, 1);
    assert.strictEqual(detail(baru.id_reservasi).pembayaran[0].jenis, 'dp');
  });

  await langkah('check-out ditolak selama tagihan belum lunas', () =>
    tolak(api('reservasi_status', tok, { id_reservasi: baru.id_reservasi, ke: 'selesai' }), /belum lunas/));

  await langkah('pelunasan → lunas, lalu check-out berhasil & kamar kosong kembali', () => {
    const sisa = detail(baru.id_reservasi).sisa;
    const r = ok(api('reservasi_bayar', tok, { id_reservasi: baru.id_reservasi, jumlah: sisa, metode: 'tunai' }));
    assert.strictEqual(r.status_bayar, 'lunas');
    assert.strictEqual(r.sisa, 0);
    assert.strictEqual(detail(baru.id_reservasi).pembayaran.length, 2);
    // check-out bertanggal masa depan ditolak
    tolak(api('reservasi_status', tok, { id_reservasi: baru.id_reservasi, ke: 'selesai', tanggal: dulu(3) }), /masa depan/);
    const c = ok(api('reservasi_status', tok, { id_reservasi: baru.id_reservasi, ke: 'selesai' }));
    assert(/^\d{4}-\d{2}-\d{2}$/.test(c.checkout_pada), 'checkout_pada tidak terisi');
    assert.strictEqual(detail(baru.id_reservasi).status, 'selesai');
    assert.strictEqual(kamar().find(k => k.id_kamar === kmBebas().id_kamar).status, 'kosong', 'kamar belum kembali kosong');
  });

  /* ---------- pembatalan ---------- */
  await langkah('batal reservasi: tidak bisa diubah lagi & tidak bisa dibayar', () => {
    ok(api('reservasi_status', tok, { id_reservasi: masaDepan, ke: 'batal' }));
    assert.strictEqual(detail(masaDepan).status, 'batal');
    tolak(api('reservasi_status', tok, { id_reservasi: masaDepan, ke: 'checkin' }), /tidak bisa berubah/);
    tolak(api('reservasi_bayar', tok, { id_reservasi: masaDepan, jumlah: 1000 }), /dibatalkan/);
    tolak(api('reservasi_status', tok, { id_reservasi: 'RSV999999', ke: 'batal' }), /tidak ditemukan/);
  });

  /* ---------- dashboard & laporan ---------- */
  await langkah('dashboard: okupansi, check-in/out hari ini, tren 14 hari, belum lunas', () => {
    const d = ok(api('dashboard', tok, {}));
    const K = kamar();
    assert.strictEqual(d.stats.kamar_total, K.length, 'jumlah kamar salah');
    assert.strictEqual(d.stats.kamar_terisi + d.stats.kamar_kosong + d.stats.kamar_perawatan, K.length, 'rincian status kamar tidak menjumlah');
    assert.strictEqual(d.stats.okupansi, Math.round(d.stats.kamar_terisi / K.length * 100), 'okupansi salah');
    assert.strictEqual(d.tren.length, 14, 'tren harus 14 hari');
    assert(d.stats.checkin_hari >= 0 && d.stats.reservasi_aktif >= 1, 'statistik harian tidak terisi');
    assert(d.stats.pendapatan_bulan > 0 && d.stats.pendapatan_hari > 0, 'pendapatan tidak terhitung');
    assert(Array.isArray(d.belum_lunas) && d.belum_lunas.every(r => r.sisa > 0), 'daftar belum lunas salah');
    assert(d.terbaru.length >= 1 && d.terbaru[0].kode, 'reservasi terbaru kosong');
    assert(d.kamar_terisi.every(r => r.nomor_kamar), 'kamar terisi tidak lengkap');
  });

  await langkah('laporan: okupansi, pendapatan, rekap kamar & tipe, validasi periode', () => {
    const l = ok(api('laporan', tok, PERIOD));
    const R = res().filter(r => r.status !== 'batal');
    const bayarSemua = R.reduce((n, r) => n + r.pembayaran.reduce((x, b) => x + b.jumlah, 0), 0);
    assert.strictEqual(l.kpi.reservasi, R.length, 'jumlah reservasi salah');
    assert.strictEqual(l.kpi.nilai, R.reduce((n, r) => n + r.total, 0), 'nilai reservasi salah');
    assert.strictEqual(l.kpi.pendapatan, bayarSemua, 'pendapatan ≠ total pembayaran');
    assert(l.kpi.malam > 0 && l.kpi.okupansi >= 0 && l.kpi.okupansi <= 100, 'okupansi tidak wajar: ' + l.kpi.okupansi);
    assert.strictEqual(l.kamar.reduce((n, k) => n + k.reservasi, 0), l.kpi.reservasi, 'rekap kamar ≠ total reservasi');
    assert.strictEqual(l.tipe.reduce((n, t) => n + t.reservasi, 0), l.kpi.reservasi, 'rekap tipe ≠ total reservasi');
    assert(l.harian.length >= 1 && l.harian.every(h => h.pendapatan >= 0), 'grafik harian tidak valid');
    tolak(api('laporan', tok, { dari: '2026-12-31', sampai: '2026-01-01' }), /harus sebelum/);
  });

  await langkah('kamar & tamu dengan riwayat reservasi tidak bisa dihapus', () => {
    const dipakai = res()[0];
    tolak(api('data_hapus', tok, { modul: 'kamar', id: dipakai.id_kamar }), /riwayat/);
    tolak(api('data_hapus', tok, { modul: 'tamu', id: dipakai.id_tamu }), /riwayat/);
  });
};
