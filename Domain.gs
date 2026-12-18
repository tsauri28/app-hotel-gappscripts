/**
 * ============================================================
 *  LOGIKA DOMAIN — Sistem Hotel / Penginapan
 *  - HANDLER_DOMAIN : aksi API tambahan (dashboard, reservasi, pembayaran, laporan)
 *  - HOOK           : kait CRUD generik (status kamar dihitung dari reservasi)
 *  - isiContoh()    : data contoh untuk wizard
 *  Semua handler menerima (p, s): p = parameter dari UI, s = sesi {u, n, r}.
 *  Tandai tulis:1 untuk aksi yang mengubah data (dikunci LockService).
 *
 *  PRINSIP: status kamar, sisa tagihan, okupansi, dan pendapatan SELALU dihitung
 *  dari sheet reservasi/bayar — tidak pernah disimpan, jadi tidak mungkin "selip".
 * ============================================================
 */

var HANDLER_DOMAIN = {
  dashboard:        { fn: aksiDashboard_ },
  reservasi_list:   { fn: aksiReservasiList_ },
  reservasi_baru:   { fn: aksiReservasiBaru_, tulis: 1 },
  reservasi_status: { fn: aksiReservasiStatus_, tulis: 1 },
  reservasi_bayar:  { fn: aksiReservasiBayar_, tulis: 1 },
  laporan:          { fn: aksiLaporan_ }
};

var HOOK = {
  /** Status kamar: perawatan > terisi (ada tamu check-in) > kosong. */
  kamar: {
    daftar: function (rows) {
      var terisi = {};
      all_('reservasi').forEach(function (r) {
        if (String(r.status) === 'checkin') terisi[String(r.id_kamar)] = 1;
      });
      rows.forEach(function (r) {
        r.status = String(r.perawatan) === 'ya' ? 'perawatan' : (terisi[String(r.id_kamar)] ? 'terisi' : 'kosong');
      });
      return rows;
    }
  }
};

var ALUR_RESERVASI = { pesan: ['checkin', 'batal'], checkin: ['selesai'], selesai: [], batal: [] };
var LABEL_STATUS = { pesan: 'Dipesan', checkin: 'Check-in', selesai: 'Check-out', batal: 'Batal' };
var LABEL_BAYAR = { belum: 'Belum bayar', dp: 'DP', lunas: 'Lunas' };
var KANAL = { 'walk-in': 'Walk-in', telepon: 'Telepon', website: 'Website', aplikasi: 'Aplikasi / OTA', teman: 'Referensi tamu' };
var METODE_BAYAR = ['tunai', 'transfer', 'qris', 'kartu'];

/* ============================================================
 *  Util domain
 * ============================================================ */
function petaTamu_() {
  var o = {};
  all_('tamu').forEach(function (r) { o[String(r.id_tamu)] = r; });
  return o;
}
function petaKamar_() {
  var o = {};
  all_('kamar').forEach(function (r) { o[String(r.id_kamar)] = r; });
  return o;
}
function statusBayar_(total, dibayar) {
  total = num_(total); dibayar = num_(dibayar);
  return dibayar <= 0 ? 'belum' : dibayar < total ? 'dp' : 'lunas';
}

/** Peta status kamar (id_kamar → kosong/terisi/perawatan) — dipakai dashboard & laporan. */
function petaStatusKamar_() {
  var out = {}, terisi = {};
  all_('reservasi').forEach(function (r) { if (String(r.status) === 'checkin') terisi[String(r.id_kamar)] = 1; });
  all_('kamar').forEach(function (k) {
    out[String(k.id_kamar)] = String(k.perawatan) === 'ya' ? 'perawatan' : (terisi[String(k.id_kamar)] ? 'terisi' : 'kosong');
  });
  return out;
}

/** Gabungkan reservasi + tamu + kamar. Mengembalikan objek polos (tanpa Date). */
function gabungReservasi_(filter) {
  var T = petaTamu_(), K = petaKamar_(), B = {};
  all_('bayar').forEach(function (b) { (B[String(b.id_reservasi)] = B[String(b.id_reservasi)] || []).push(b); });

  return all_('reservasi').filter(filter || function () { return true; }).map(function (r) {
    var t = T[String(r.id_tamu)] || {}, k = K[String(r.id_kamar)] || {};
    var out = {
      id_reservasi: String(r.id_reservasi || ''),
      kode: String(r.kode || ''),
      tgl_checkin: String(r.tgl_checkin || ''),
      tgl_checkout: String(r.tgl_checkout || ''),
      checkout_pada: String(r.checkout_pada || ''),
      id_tamu: String(r.id_tamu || ''),
      nama_tamu: r.nama_tamu || t.nama || '(tamu dihapus)',
      telepon: t.telepon || '',
      id_kamar: String(r.id_kamar || ''),
      nomor_kamar: r.nomor_kamar || k.nomor || '(kamar dihapus)',
      tipe_kamar: r.tipe_kamar || k.tipe || '',
      harga_malam: num_(r.harga_malam),
      jumlah_malam: num_(r.jumlah_malam),
      total: num_(r.total),
      dibayar: num_(r.dibayar),
      status: String(r.status || 'pesan'),
      status_bayar: String(r.status_bayar || 'belum'),
      kanal: String(r.kanal || ''),
      label_kanal: KANAL[String(r.kanal)] || String(r.kanal || '—'),
      catatan: String(r.catatan || ''),
      petugas: String(r.petugas || ''),
      pembayaran: (B[String(r.id_reservasi)] || []).map(function (b) {
        return {
          id_bayar: String(b.id_bayar || ''), tanggal: String(b.tanggal || ''), jumlah: num_(b.jumlah),
          metode: String(b.metode || ''), jenis: String(b.jenis || ''), petugas: String(b.petugas || '')
        };
      }).sort(function (a, b) { return a.id_bayar < b.id_bayar ? -1 : 1; })
    };
    out.sisa = out.total - out.dibayar;
    out.label_status = LABEL_STATUS[out.status] || out.status;
    out.label_bayar = LABEL_BAYAR[out.status_bayar] || out.status_bayar;
    return out;
  });
}

function urutReservasi_(rows) {
  return rows.sort(function (a, b) {
    if (a.tgl_checkin !== b.tgl_checkin) return a.tgl_checkin < b.tgl_checkin ? 1 : -1;
    return a.kode < b.kode ? 1 : -1;
  });
}

/* ============================================================
 *  Daftar reservasi
 * ============================================================ */
function aksiReservasiList_(p, s) {
  var dari = String(p.dari || ''), sampai = String(p.sampai || '');
  var rows = gabungReservasi_(function (r) {
    if (dari && r.tgl_checkout <= dari) return false;      // selesai sebelum periode
    if (sampai && r.tgl_checkin > sampai) return false;    // mulai sesudah periode
    if (p.status && r.status !== p.status) return false;
    if (p.id_kamar && r.id_kamar !== String(p.id_kamar)) return false;
    if (p.id_tamu && r.id_tamu !== String(p.id_tamu)) return false;
    return true;
  });
  return urutReservasi_(rows).slice(0, 500);
}

/* ============================================================
 *  Reservasi baru (validasi bentrok kamar)
 * ============================================================ */
function aksiReservasiBaru_(p, s) {
  var cfg = cfg_(), today = hariIni_();
  var ci = String(p.tgl_checkin || ''), co = String(p.tgl_checkout || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ci) || !/^\d{4}-\d{2}-\d{2}$/.test(co)) throw new Error('Tanggal check-in/check-out tidak valid.');
  if (co <= ci) throw new Error('Tanggal check-out harus setelah tanggal check-in.');
  var lama = selisih_(ci, co);
  if (!(lama > 0)) throw new Error('Lama menginap minimal 1 malam.');
  if (ci > tambahHari_(today, num_(cfg.maks_hari_ke_depan))) {
    throw new Error('Pemesanan maksimal ' + num_(cfg.maks_hari_ke_depan) + ' hari ke depan.');
  }

  var tamu = all_('tamu').filter(function (r) { return String(r.id_tamu) === String(p.id_tamu); })[0];
  if (!tamu) throw new Error('Tamu belum dipilih. Tambahkan dulu lewat menu Tamu.');
  var kamar = all_('kamar').filter(function (r) { return String(r.id_kamar) === String(p.id_kamar); })[0];
  if (!kamar) throw new Error('Kamar belum dipilih.');
  if (String(kamar.perawatan) === 'ya') throw new Error('Kamar ' + kamar.nomor + ' sedang dalam perawatan.');

  // bentrok: reservasi lain (tidak batal) yang kamarnya sama dan tanggalnya beririsan
  var bentrok = all_('reservasi').filter(function (r) {
    if (String(r.id_kamar) !== String(p.id_kamar)) return false;
    if (String(r.status) === 'batal') return false;
    if (String(r.id_reservasi) === String(p.id_reservasi || '')) return false;
    return ci < String(r.tgl_checkout) && String(r.tgl_checkin) < co;
  })[0];
  if (bentrok) {
    throw new Error('Kamar ' + kamar.nomor + ' sudah terpesan ' + bentrok.kode +
      ' (' + bentrok.tgl_checkin + ' s.d. ' + bentrok.tgl_checkout + '). Pilih tanggal atau kamar lain.');
  }

  var harga = Math.round(num_(kamar.harga));
  if (!(harga > 0)) throw new Error('Harga kamar ' + kamar.nomor + ' belum diatur.');
  var total = harga * lama;

  // kode reservasi harian: RSV-YYYYMMDD-001
  var ada = {};
  all_('reservasi').forEach(function (r) { ada[String(r.kode)] = 1; });
  var urut = all_('reservasi').filter(function (r) { return r.tgl_checkin === ci; }).length + 1, kode;
  do { kode = 'RSV-' + ci.replace(/-/g, '') + '-' + ('000' + urut).slice(-3); urut++; } while (ada[kode]);

  var id = nextId_('reservasi', 'id_reservasi', 'RSV', 6).make(1);
  insert_('reservasi', {
    id_reservasi: id, kode: kode, tgl_checkin: ci, tgl_checkout: co,
    id_tamu: String(p.id_tamu), id_kamar: String(p.id_kamar),
    nama_tamu: String(tamu.nama), nomor_kamar: String(kamar.nomor), tipe_kamar: String(kamar.tipe || ''),
    harga_malam: harga, jumlah_malam: lama, total: total, dibayar: 0, status_bayar: 'belum',
    status: 'pesan', kanal: String(p.kanal || 'walk-in'), catatan: String(p.catatan || '').trim().slice(0, 300),
    petugas: s.u, checkout_pada: '', dibuat_pada: sekarang_()
  });
  log_(s.u, 'reservasi_baru', kode + ' · ' + tamu.nama + ' · kamar ' + kamar.nomor);
  return { id_reservasi: id, kode: kode, total: total, dibayar: 0, jumlah_malam: lama, status: 'pesan' };
}

/* ============================================================
 *  Ubah status: check-in → check-out / batal
 * ============================================================ */
function aksiReservasiStatus_(p, s) {
  var r = all_('reservasi').filter(function (x) { return String(x.id_reservasi) === String(p.id_reservasi); })[0];
  if (!r) throw new Error('Reservasi tidak ditemukan.');
  var ke = String(p.ke || ''), boleh = ALUR_RESERVASI[String(r.status)] || [];
  if (boleh.indexOf(ke) < 0) {
    throw new Error('Status "' + (LABEL_STATUS[r.status] || r.status) + '" tidak bisa berubah menjadi "' + (LABEL_STATUS[ke] || ke) + '".');
  }
  var today = hariIni_();

  if (ke === 'checkin') {
    if (String(r.tgl_checkin) > today) throw new Error('Check-in baru bisa dilakukan pada ' + r.tgl_checkin + ' — tamu belum tiba.');
    update_('reservasi', 'id_reservasi', String(r.id_reservasi), { status: 'checkin' });
    log_(s.u, 'reservasi_checkin', String(r.kode));
    return { id_reservasi: String(r.id_reservasi), status: 'checkin' };
  }
  if (ke === 'selesai') {
    if (cfg_().wajib_lunas_checkout === 'ya' && num_(r.total) > num_(r.dibayar)) {
      throw new Error('Sisa tagihan ' + (num_(r.total) - num_(r.dibayar)) + ' belum lunas. Catat pembayaran dulu sebelum check-out.');
    }
    var tglKeluar = String(p.tanggal || today);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(tglKeluar)) throw new Error('Tanggal check-out tidak valid.');
    if (tglKeluar > today) throw new Error('Tanggal check-out tidak boleh di masa depan.');
    if (tglKeluar < String(r.tgl_checkin)) throw new Error('Tanggal check-out tidak boleh sebelum tanggal check-in.');
    update_('reservasi', 'id_reservasi', String(r.id_reservasi), { status: 'selesai', checkout_pada: tglKeluar });
    log_(s.u, 'reservasi_checkout', String(r.kode) + ' · keluar ' + tglKeluar);
    return { id_reservasi: String(r.id_reservasi), status: 'selesai', checkout_pada: tglKeluar };
  }
  // batal
  update_('reservasi', 'id_reservasi', String(r.id_reservasi), { status: 'batal' });
  log_(s.u, 'reservasi_batal', String(r.kode));
  return { id_reservasi: String(r.id_reservasi), status: 'batal' };
}

/* ============================================================
 *  Pembayaran (DP / pelunasan)
 * ============================================================ */
function aksiReservasiBayar_(p, s) {
  var r = all_('reservasi').filter(function (x) { return String(x.id_reservasi) === String(p.id_reservasi); })[0];
  if (!r) throw new Error('Reservasi tidak ditemukan.');
  if (String(r.status) === 'batal') throw new Error('Reservasi yang dibatalkan tidak bisa dibayar.');
  var id = String(r.id_reservasi);
  var sudah = sum_(all_('bayar').filter(function (b) { return String(b.id_reservasi) === id; }), function (b) { return num_(b.jumlah); });
  var total = num_(r.total), sisa = total - sudah;
  var j = Math.round(num_(p.jumlah));
  if (!(j > 0)) throw new Error('Jumlah pembayaran tidak valid.');
  if (j > sisa) throw new Error('Jumlah melebihi sisa tagihan (' + sisa + ').');
  var metode = METODE_BAYAR.indexOf(String(p.metode)) >= 0 ? String(p.metode) : 'tunai';

  insert_('bayar', {
    id_bayar: nextId_('bayar', 'id_bayar', 'BYR', 6).make(1), id_reservasi: id, tanggal: hariIni_(),
    jumlah: j, metode: metode, jenis: sudah ? 'pelunasan' : 'dp', petugas: s.u
  });
  var baru = sudah + j, sb = statusBayar_(total, baru);
  update_('reservasi', 'id_reservasi', id, { dibayar: baru, status_bayar: sb });
  log_(s.u, 'reservasi_bayar', String(r.kode) + ' · ' + j + ' (' + sb + ')');
  return { id_reservasi: id, dibayar: baru, sisa: total - baru, status_bayar: sb };
}

/* ============================================================
 *  Dashboard beranda
 * ============================================================ */
function aksiDashboard_(p, s) {
  var today = hariIni_(), bulan = today.slice(0, 7);
  var statusKamar = petaStatusKamar_();
  var kamar = all_('kamar');
  var terisi = 0, kosong = 0, perawatan = 0;
  kamar.forEach(function (k) {
    var st = statusKamar[String(k.id_kamar)];
    if (st === 'terisi') terisi++; else if (st === 'perawatan') perawatan++; else kosong++;
  });

  var semua = gabungReservasi_(function (r) { return r.status !== 'batal'; });
  var checkinHari = semua.filter(function (r) { return r.tgl_checkin === today && r.status !== 'selesai'; });
  var checkoutHari = semua.filter(function (r) { return r.status === 'checkin' && r.tgl_checkout <= today; })
    .sort(function (a, b) { return a.tgl_checkout < b.tgl_checkout ? -1 : 1; });
  var aktif = semua.filter(function (r) { return r.status === 'pesan' || r.status === 'checkin'; });
  var belumLunas = semua.filter(function (r) { return r.sisa > 0; });

  // pemasukan bulan ini & hari ini (dari sheet bayar)
  var pendapatanBulan = 0, pendapatanHari = 0;
  all_('bayar').forEach(function (b) {
    var t = String(b.tanggal);
    if (t === today) pendapatanHari += num_(b.jumlah);
    if (t.slice(0, 7) === bulan) pendapatanBulan += num_(b.jumlah);
  });

  // tren 14 hari: check-in vs check-out
  var tren = [], peta = {};
  for (var i = 13; i >= 0; i--) { var d = tambahHari_(today, -i); peta[d] = { tgl: d, checkin: 0, checkout: 0 }; tren.push(peta[d]); }
  semua.forEach(function (r) {
    if (peta[r.tgl_checkin]) peta[r.tgl_checkin].checkin++;
    if (r.checkout_pada && peta[r.checkout_pada]) peta[r.checkout_pada].checkout++;
  });

  return {
    stats: {
      kamar_total: kamar.length, kamar_terisi: terisi, kamar_kosong: kosong, kamar_perawatan: perawatan,
      okupansi: kamar.length ? Math.round(terisi / kamar.length * 100) : 0,
      checkin_hari: checkinHari.length, checkout_hari: checkoutHari.length,
      reservasi_aktif: aktif.length,
      belum_lunas: belumLunas.length,
      belum_lunas_nilai: sum_(belumLunas, function (r) { return r.sisa; }),
      pendapatan_bulan: pendapatanBulan, pendapatan_hari: pendapatanHari
    },
    tren: tren,
    checkin_hari: checkinHari.slice(0, 5).map(ringkasPerhatian_),
    checkout_hari: checkoutHari.slice(0, 5).map(ringkasPerhatian_),
    belum_lunas: belumLunas.sort(function (a, b) { return b.sisa - a.sisa; }).slice(0, 6).map(ringkasPerhatian_),
    terbaru: urutReservasi_(gabungReservasi_(function () { return true; })).slice(0, 6),
    kamar_terisi: semua.filter(function (r) { return r.status === 'checkin'; })
      .map(function (r) { return { id_reservasi: r.id_reservasi, kode: r.kode, nomor_kamar: r.nomor_kamar, nama_tamu: r.nama_tamu, tgl_checkout: r.tgl_checkout, sisa: r.sisa }; })
  };
}

function ringkasPerhatian_(r) {
  return {
    id_reservasi: r.id_reservasi, kode: r.kode, nama_tamu: r.nama_tamu, nomor_kamar: r.nomor_kamar,
    tgl_checkin: r.tgl_checkin, tgl_checkout: r.tgl_checkout, status: r.status, label_status: r.label_status,
    total: r.total, sisa: r.sisa, jumlah_malam: r.jumlah_malam
  };
}

/* ============================================================
 *  Laporan periode
 * ============================================================ */
function aksiLaporan_(p, s) {
  var dari = String(p.dari || hariIni_().slice(0, 8) + '01'), sampai = String(p.sampai || hariIni_());
  if (dari > sampai) throw new Error('Tanggal awal harus sebelum tanggal akhir.');

  var kamar = all_('kamar'), hari = selisih_(dari, sampai) + 1;
  var reservasi = gabungReservasi_(function (r) {
    return r.status !== 'batal' && r.tgl_checkout > dari && r.tgl_checkin <= sampai;
  });

  // malam terisi dalam periode vs kapasitas
  var malamTerisi = 0;
  reservasi.forEach(function (r) {
    var a = r.tgl_checkin > dari ? r.tgl_checkin : dari;
    var b = r.tgl_checkout < tambahHari_(sampai, 1) ? r.tgl_checkout : tambahHari_(sampai, 1);
    if (b > a) malamTerisi += selisih_(a, b);
  });
  var kapasitas = kamar.length * hari;
  var okupansi = kapasitas ? Math.round(malamTerisi / kapasitas * 100) : 0;

  // rekap per kamar & per tipe
  var perKamar = {}, perTipe = {};
  kamar.forEach(function (k) {
    perKamar[String(k.id_kamar)] = {
      id_kamar: String(k.id_kamar), nomor: k.nomor, tipe: String(k.tipe || ''), harga: num_(k.harga),
      reservasi: 0, malam: 0, pendapatan: 0
    };
  });
  reservasi.forEach(function (r) {
    var k = perKamar[r.id_kamar] || (perKamar[r.id_kamar] = { id_kamar: r.id_kamar, nomor: r.nomor_kamar, tipe: r.tipe_kamar, harga: r.harga_malam, reservasi: 0, malam: 0, pendapatan: 0 });
    k.reservasi++; k.malam += r.jumlah_malam; k.pendapatan += r.total;
    var t = perTipe[r.tipe_kamar] || (perTipe[r.tipe_kamar] = { tipe: r.tipe_kamar, reservasi: 0, malam: 0, pendapatan: 0 });
    t.reservasi++; t.malam += r.jumlah_malam; t.pendapatan += r.total;
  });

  // harian: pemasukan (dari sheet bayar) + check-in
  var harian = {}, har = function (t) { return harian[t] = harian[t] || { tanggal: t, pendapatan: 0, checkin: 0 }; };
  var idPeriode = {};
  reservasi.forEach(function (r) { idPeriode[r.id_reservasi] = 1; if (r.tgl_checkin >= dari) har(r.tgl_checkin).checkin++; });
  var pendapatan = 0;
  all_('bayar').forEach(function (b) {
    var t = String(b.tanggal);
    if (t < dari || t > sampai || !idPeriode[String(b.id_reservasi)]) return;
    var j = num_(b.jumlah); har(t).pendapatan += j; pendapatan += j;
  });

  var belumLunas = reservasi.filter(function (r) { return r.sisa > 0; })
    .sort(function (a, b) { return b.sisa - a.sisa; }).map(ringkasPerhatian_);

  return {
    dari: dari, sampai: sampai,
    kpi: {
      reservasi: reservasi.length, malam: malamTerisi, okupansi: okupansi, kapasitas: kapasitas,
      pendapatan: pendapatan, nilai: sum_(reservasi, function (r) { return r.total; }),
      belum_lunas: belumLunas.length, belum_lunas_nilai: sum_(belumLunas, function (r) { return r.sisa; })
    },
    harian: Object.keys(harian).sort().map(function (k) { return harian[k]; }),
    kamar: Object.keys(perKamar).map(function (k) { return perKamar[k]; })
      .sort(function (a, b) { return b.pendapatan - a.pendapatan || (a.nomor < b.nomor ? -1 : 1); }),
    tipe: Object.keys(perTipe).map(function (k) { return perTipe[k]; }).sort(function (a, b) { return b.pendapatan - a.pendapatan; }),
    belum_lunas: belumLunas
  };
}

/* ============================================================
 *  Data contoh (dipanggil wizard bila dicentang)
 * ============================================================
 *  Tanggal dihitung relatif hari ini agar grafik & okupansi langsung terisi.
 */
function isiContoh() {
  var t = sekarang_(), today = hariIni_(), s = { u: 'sistem', n: 'Data contoh', r: 'admin' };
  var D = function (n) { return tambahHari_(today, n); };

  var kamar = [
    ['101', 'standar', 1, 350000, 'AC, WiFi, TV, kamar mandi dalam', 'tidak'],
    ['102', 'standar', 1, 350000, 'AC, WiFi, kamar mandi dalam', 'tidak'],
    ['103', 'deluxe', 1, 550000, 'AC, WiFi, TV LED, air panas, balkon', 'tidak'],
    ['201', 'deluxe', 2, 550000, 'AC, WiFi, TV LED, air panas', 'tidak'],
    ['202', 'suite', 2, 850000, 'Ruang tamu, WiFi, bathtub, mini bar', 'tidak'],
    ['301', 'vip', 3, 1200000, 'Pemandangan kota, bathtub, sarapan 2 orang', 'tidak'],
    ['302', 'standar', 3, 350000, 'AC, WiFi, kamar mandi dalam', 'tidak'],
    ['401', 'deluxe', 4, 550000, 'AC, WiFi — sedang renovasi', 'ya']
  ];
  var gk = nextId_('kamar', 'id_kamar', 'KMR', 3);
  insertMany_('kamar', kamar.map(function (d, i) {
    return {
      id_kamar: gk.make(i + 1), foto: '', nomor: d[0], tipe: d[1], lantai: d[2], harga: d[3],
      fasilitas: d[4], perawatan: d[5], status: '', dibuat_pada: t, diubah_pada: ''
    };
  }));

  var tamu = [
    ['Andi Prasetyo', '081234567890', '3271011205800004', 'Bogor', 'andi@mail.com', 'Tamu langganan'],
    ['Siti Rahmawati', '081298765431', '3271015505850002', 'Jakarta', '', ''],
    ['Bambang Setiawan', '081312345678', '3271011003750001', 'Bandung', 'bambang@mail.com', 'Sering check-in malam'],
    ['Lestari Dewi', '081398761234', '3271014507900003', 'Cirebon', '', ''],
    ['Rudi Kurniawan', '085711223344', '3271010809880005', 'Tangerang', '', ''],
    ['Maya Anggraini', '085755667788', '3271016001950006', 'Bekasi', 'maya@mail.com', 'Pesan via website']
  ];
  var gt = nextId_('tamu', 'id_tamu', 'TMU', 4);
  insertMany_('tamu', tamu.map(function (d, i) {
    return {
      id_tamu: gt.make(i + 1), nama: d[0], telepon: d[1], no_identitas: d[2], asal: d[3],
      email: d[4], catatan: d[5], dibuat_pada: t, diubah_pada: ''
    };
  }));

  function pesan(ci, co, k, tm, kanal, catatan) {
    return aksiReservasiBaru_({
      tgl_checkin: D(ci), tgl_checkout: D(co), id_kamar: gk.make(k), id_tamu: gt.make(tm),
      kanal: kanal, catatan: catatan || ''
    }, s).id_reservasi;
  }
  function bayar(id, jumlah, metode) { aksiReservasiBayar_({ id_reservasi: id, jumlah: jumlah, metode: metode }, s); }
  function status(id, ke, tanggal) { aksiReservasiStatus_({ id_reservasi: id, ke: ke, tanggal: tanggal }, s); }

  // 1-6) menginap lampau (bayar dulu, baru check-out — sesuai aturan wajib lunas)
  var o1 = pesan(-12, -9, 1, 1, 'website', ''); status(o1, 'checkin'); bayar(o1, 1050000, 'transfer'); status(o1, 'selesai', D(-9));
  var o2 = pesan(-11, -8, 3, 2, 'telepon', ''); status(o2, 'checkin'); bayar(o2, 1650000, 'kartu'); status(o2, 'selesai', D(-8));
  var o3 = pesan(-9, -7, 5, 3, 'walk-in', ''); status(o3, 'checkin'); bayar(o3, 1700000, 'tunai'); status(o3, 'selesai', D(-7));
  var o4 = pesan(-7, -5, 6, 4, 'aplikasi', ''); status(o4, 'checkin'); bayar(o4, 2400000, 'transfer'); status(o4, 'selesai', D(-5));
  var o5 = pesan(-6, -4, 2, 5, 'walk-in', ''); status(o5, 'checkin'); bayar(o5, 700000, 'tunai'); status(o5, 'selesai', D(-4));
  var o6 = pesan(-5, -3, 4, 6, 'website', ''); status(o6, 'checkin'); bayar(o6, 1100000, 'qris'); status(o6, 'selesai', D(-3));

  // 7-10) sedang menginap
  var o7 = pesan(-2, 1, 1, 2, 'telepon', 'Minta kamar jauh dari lift'); status(o7, 'checkin'); bayar(o7, 350000, 'tunai');   // DP
  var o8 = pesan(-1, 2, 5, 1, 'website', ''); status(o8, 'checkin'); bayar(o8, 1700000, 'transfer');                          // DP
  var o9 = pesan(-4, 0, 3, 5, 'walk-in', 'Check-out hari ini'); status(o9, 'checkin'); bayar(o9, 2200000, 'tunai');
  var o10 = pesan(-4, -1, 6, 3, 'aplikasi', 'Perpanjang menginap'); status(o10, 'checkin');                                    // terlambat check-out

  // 11-13) pemesanan mendatang
  var o11 = pesan(2, 5, 5, 3, 'website', ''); bayar(o11, 850000, 'qris');                                                       // DP
  var o12 = pesan(1, 3, 2, 4, 'telepon', ''); 
  var o13 = pesan(3, 4, 1, 6, 'walk-in', '');

  // 14) pemesanan dibatalkan
  var o14 = pesan(5, 7, 4, 5, 'teman', 'Tamu batal mendadak'); status(o14, 'batal');
}
