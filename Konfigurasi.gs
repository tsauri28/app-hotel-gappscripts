/**
 * ============================================================
 *  KONFIGURASI APLIKASI — SISTEM HOTEL / PENGINAPAN
 *  (reservasi · check-in/out · kamar · pembayaran · laporan okupansi)
 *
 *  ATURAN PENTING (Apps Script memuat file satu per satu):
 *  - Isi file ini HANYA literal (objek/array/string/angka).
 *  - Jangan memanggil fungsi dari file lain di tingkat atas file.
 * ============================================================
 */

var APP = {
  kode: 'penginapan',          // huruf kecil + angka saja. Penanda database & backup di Drive.
  nama: 'Hotel & Penginapan',  // nama bawaan (bisa diganti di wizard / Pengaturan)
  tagline: 'Reservasi, Kamar & Laporan Okupansi',
  versi: '1.0.0',
  ikon: 'bed',                 // ikon bawaan bila logo belum diunggah (lihat ICON di JsInti)
  tema: { primer: '#2f7fb0', latar: '#cddfea', mode: 'terang' },
  hero: {
    judul: 'Kamar penuh, catatan rapi',
    lead: 'Reservasi tamu, check-in dan check-out, pembayaran DP, ketersediaan kamar per tanggal, sampai laporan okupansi — semuanya tercatat rapi di spreadsheet Anda.'
  },
  // Kartu ringkasan di langkah pertama wizard
  fitur: [
    ['Reservasi & kamar', 'Pesan kamar tanpa bentrok, status kamar terisi/kosong otomatis.'],
    ['Check-in / check-out', 'Alur status jelas, kamar terisi hari ini langsung terlihat.'],
    ['Bayar DP / lunas', 'Pembayaran bertahap tercatat, sisa tagihan selalu akurat.'],
    ['Siap pakai', 'Opsional: isi data contoh untuk mencoba.']
  ],
  contoh: 'Isi dengan data contoh (8 kamar, 6 tamu, 14 reservasi)'
};

/**
 * MODUL = tabel master yang otomatis punya halaman daftar + formulir (CRUD).
 * Tipe field: teks, paragraf, angka, uang, tanggal, pilihan, ref, gambar, email, telepon, ya_tidak
 * Opsi field: wajib, unik, maks, min, max, awal, opsi, ref, kunci (hanya diisi saat tambah),
 *             baca (tidak pernah diisi dari formulir), ket (petunjuk), penuh (lebar penuh)
 */
var MODUL = {
  kamar: {
    label: 'Kamar', tunggal: 'Kamar',
    idKolom: 'id_kamar', idPrefix: 'KMR', idPad: 3,
    judul: 'nomor', sub: 'tipe', gambar: 'foto',
    tampilan: 'kartu',
    field: [
      { k: 'foto', l: 'Foto kamar', t: 'gambar', penuh: 1, ket: 'Opsional. Tampil di kartu dan beranda.' },
      { k: 'nomor', l: 'Nomor kamar', t: 'teks', wajib: 1, unik: 1, maks: 20, ket: 'mis. 101, A-2, VIP 1.' },
      { k: 'tipe', l: 'Tipe kamar', t: 'pilihan', opsi: [['standar', 'Standar'], ['deluxe', 'Deluxe'], ['suite', 'Suite'], ['vip', 'VIP']], awal: 'standar' },
      { k: 'lantai', l: 'Lantai', t: 'angka', awal: 1, min: 0, max: 60 },
      { k: 'harga', l: 'Harga per malam', t: 'uang', wajib: 1, min: 0, ket: 'Dipakai menghitung total saat reservasi dibuat.' },
      { k: 'fasilitas', l: 'Fasilitas', t: 'paragraf', penuh: 1, ket: 'AC, WiFi, TV, air panas, dsb.' },
      { k: 'perawatan', l: 'Dalam perawatan', t: 'ya_tidak', awal: 'tidak', ket: 'Ya = kamar tidak bisa dipilih saat reservasi baru.' },
      { k: 'status', l: 'Status', t: 'pilihan', opsi: [['kosong', 'Kosong'], ['terisi', 'Terisi'], ['perawatan', 'Perawatan']], awal: 'kosong', baca: 1, ket: 'Dihitung otomatis dari reservasi yang sedang berjalan.' }
    ],
    kolomDaftar: ['nomor', 'tipe', 'lantai', 'harga', 'status'],
    cari: ['nomor', 'fasilitas'],
    filter: ['tipe', 'status'],
    dipakai: [{ tabel: 'reservasi', kolom: 'id_kamar', pesan: 'Kamar ini sudah punya riwayat reservasi, jadi tidak bisa dihapus — riwayat menginapnya harus tetap utuh. Ubah statusnya jadi perawatan bila kamar tidak dipakai lagi.' }]
  },

  tamu: {
    label: 'Tamu', tunggal: 'Tamu',
    idKolom: 'id_tamu', idPrefix: 'TMU', idPad: 4,
    judul: 'nama', tampilan: 'tabel',
    field: [
      { k: 'nama', l: 'Nama tamu', t: 'teks', wajib: 1, maks: 100 },
      { k: 'telepon', l: 'No. HP / WA', t: 'telepon', wajib: 1, maks: 20 },
      { k: 'no_identitas', l: 'No. KTP / SIM', t: 'teks', unik: 1, maks: 30, ket: 'Opsional. Wajib diisi saat check-in sesuai aturan penginapan.' },
      { k: 'asal', l: 'Asal / kota', t: 'teks', maks: 80 },
      { k: 'email', l: 'Email', t: 'email', maks: 100 },
      { k: 'catatan', l: 'Catatan', t: 'paragraf', penuh: 1 }
    ],
    kolomDaftar: ['nama', 'telepon', 'no_identitas', 'asal'],
    cari: ['nama', 'telepon', 'no_identitas', 'asal'],
    dipakai: [{ tabel: 'reservasi', kolom: 'id_tamu', pesan: 'Tamu ini sudah punya riwayat reservasi, jadi tidak bisa dihapus — riwayat menginapnya harus tetap utuh.' }]
  }
};

/**
 * Tabel tambahan TANPA halaman CRUD otomatis (transaksi, detail, rekap).
 * Tanda '*' = kolom teks (ID, tanggal, kode) agar tidak diubah format oleh Sheets.
 * Harga & total disimpan sebagai salinan (snapshot) agar riwayat tidak berubah saat master diedit.
 */
var SKEMA_EXTRA = {
  reservasi: ['id_reservasi*', 'kode*', 'tgl_checkin*', 'tgl_checkout*', 'id_tamu*', 'id_kamar*', 'nama_tamu', 'nomor_kamar', 'tipe_kamar', 'harga_malam', 'jumlah_malam', 'total', 'dibayar', 'status_bayar', 'status', 'kanal', 'catatan', 'petugas', 'checkout_pada*', 'dibuat_pada*'],
  bayar: ['id_bayar*', 'id_reservasi*', 'tanggal*', 'jumlah', 'metode', 'jenis', 'petugas']
};

/**
 * Pengaturan khusus aplikasi. Tampil di wizard (langkah "Aturan") dan menu Pengaturan > Umum.
 * Tipe: teks, angka, uang, pilihan, ya_tidak
 */
var PENGATURAN_APP = [
  { k: 'jam_checkin', l: 'Jam check-in', t: 'teks', awal: '14:00', maks: 5, ket: 'Format HH:MM — tampil sebagai informasi di reservasi.' },
  { k: 'jam_checkout', l: 'Jam check-out', t: 'teks', awal: '12:00', maks: 5, ket: 'Format HH:MM.' },
  { k: 'maks_hari_ke_depan', l: 'Batas pemesanan (hari ke depan)', t: 'angka', awal: '180', min: 1, max: 730, ket: 'Reservasi tidak boleh melewati jumlah hari ini dari hari ini.' },
  { k: 'wajib_lunas_checkout', l: 'Wajib lunas sebelum check-out', t: 'pilihan', awal: 'ya', opsi: [['ya', 'Ya — sisa tagihan harus dilunasi dulu'], ['tidak', 'Tidak — boleh check-out meski belum lunas']] },
  { k: 'satuan_uang', l: 'Awalan mata uang', t: 'teks', awal: 'Rp', maks: 6 }
];

/**
 * Menu atas. [kunci, label, ikon, 'admin' (opsional)]
 * kunci = nama MODUL (halaman CRUD otomatis) atau nama halaman kustom di JsHalaman (App.halaman.<kunci>).
 * 'pengguna' dan 'pengaturan' sudah disediakan inti.
 */
var MENU = [
  ['beranda', 'Beranda', 'home'],
  ['reservasi', 'Reservasi', 'calendar'],
  ['kamar', 'Kamar', 'bed'],
  ['tamu', 'Tamu', 'users'],
  ['laporan', 'Laporan', 'chart']
];

/**
 * Menu akun: dropdown saat avatar di pojok kanan atas diklik. [kunci, label, ikon, 'admin' (opsional)]
 * Halaman yang jarang dibuka (pengguna, pengaturan) ditaruh di sini agar menu atas tetap lega.
 */
var MENU_AKUN = [
  ['profil', 'Profil saya', 'user'],
  ['sandi', 'Ganti kata sandi', 'key'],
  ['mode', 'Mode gelap', 'moon'],
  ['-'],
  ['pengguna', 'Pengguna', 'users', 'admin'],
  ['pengaturan', 'Pengaturan', 'gear', 'admin'],
  ['-'],
  ['keluar', 'Keluar', 'out']
];
