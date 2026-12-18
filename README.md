# Hotel & Penginapan — Sistem Reservasi Kamar

Aplikasi web untuk mengelola **reservasi kamar**, **check-in/check-out**, **pembayaran DP/lunas**,
**ketersediaan kamar**, serta **laporan okupansi & pendapatan**. Berjalan di **Google Apps Script**,
datanya disimpan di **Google Spreadsheet** milik Anda sendiri. Tidak perlu server atau hosting, dan tidak ada biaya.

---

## 1. Gambaran aplikasi

| Menu | Fungsi |
|---|---|
| **Beranda** | Kamar terisi, check-in & check-out hari ini, okupansi (bar kemajuan), pendapatan bulan ini, reservasi aktif, tagihan belum lunas, grafik check-in vs check-out 14 hari, carousel kamar, dan reservasi terbaru. |
| **Reservasi** | Dua tab: **Daftar** (filter status, rentang tanggal, pencarian, modal detail + bayar/check-in/check-out/batal) dan **Kalender Kamar** (okupansi 14 hari ke depan, satu baris per kamar, klik baris → daftar reservasi kamar itu). |
| **Kamar** | Kartu bergambar: foto, nomor, tipe (Standar/Deluxe/Suite/VIP), lantai, harga per malam, fasilitas, penanda perawatan. Status **Kosong/Terisi/Perawatan dihitung otomatis** dari reservasi yang sedang berjalan. |
| **Tamu** | Data tamu: nama, no. HP/WA, no. KTP/SIM, asal, email, catatan. |
| **Laporan** | Periode tanggal: reservasi, malam terisi vs kapasitas, **okupansi %**, pendapatan, grafik pendapatan harian, rekap per kamar & per tipe, daftar belum lunas. Bisa **unduh CSV** atau **Cetak**. |

**Menu akun** (klik avatar inisial di pojok kanan atas):

| Item | Fungsi |
|---|---|
| **Profil saya** | Mengubah nama tampilan sendiri. |
| **Ganti kata sandi** | Mengganti sandi sendiri (minimal 8 karakter). |
| **Mode gelap / terang** | Tampilan gelap atau terang **khusus di perangkat ini**. |
| **Pengguna** *(admin)* | Akun admin dan petugas: tambah, ubah, nonaktifkan, atur ulang sandi. |
| **Pengaturan** *(admin)* | **Umum** (jam check-in/out, batas pemesanan, aturan lunas, awalan mata uang), **Tampilan** (warna tema, mode gelap, logo, sampul), **Data & Backup**, dan **Log aktivitas**. |
| **Keluar** | Mengakhiri sesi di perangkat ini. |

**Di HP**: menu atas diringkas menjadi tombol **☰** (hamburger), tab digeser, kalender kamar digeser ke samping,
dan tabel tampil sebagai kartu per baris.

### Alur reservasi

```
Dipesan ──▶ Check-in ──▶ Check-out
   │
   └──────▶ Batal              (Check-out & Batal tidak bisa diubah lagi)
```

- **Bentrok dicek otomatis**: satu kamar tidak bisa dipesan dua kali pada tanggal yang beririsan.
- **Check-in** hanya bisa dilakukan pada tanggal tiba atau sesudahnya; kamar langsung ditandai **Terisi**.
- **Check-out** mengembalikan kamar ke **Kosong**. Bila *Wajib lunas sebelum check-out* = Ya (bawaan),
  sisa tagihan harus dilunasi dulu.
- **Pembayaran** bisa DP lalu pelunasan; sisa tagihan selalu dihitung, tidak pernah disimpan.
- Harga per malam & jumlah malam di-**snapshot** saat reservasi dibuat, jadi riwayat tidak berubah
  walau tarif kamar diubah.

### Tabel di spreadsheet (dibuat otomatis)

| Sheet | Isi |
|---|---|
| `kamar` | Data kamar: nomor, tipe, lantai, harga/malam, fasilitas, perawatan, status |
| `tamu` | Data tamu (nama, HP, no. identitas, asal) |
| `reservasi` | Kepala reservasi: kode, tanggal check-in/out, tamu, kamar, tarif, total, dibayar, status |
| `bayar` | Riwayat pembayaran (DP / pelunasan) per reservasi |
| `pengguna` | Akun. Sandi disimpan sebagai hash + salt, tidak pernah teks asli. |
| `pengaturan` | Nama, aturan, tema warna, dan id logo |
| `media` | Gambar (logo, foto kamar, sampul) dalam bentuk **base64**, dipotong per 45.000 karakter |
| `log` | Catatan aktivitas pengguna |

> Kelola data **lewat aplikasi**, jangan mengedit spreadsheet langsung. Jangan mengganti nama sheet
> atau judul kolom. Membuka spreadsheet hanya untuk melihat data tetap aman.

---

## 2. Instalasi di Google Apps Script (±5 menit)

### Langkah 1: Buat proyek
1. Buka **https://script.google.com** lalu klik **Proyek baru**.
2. Klik judul "Proyek tanpa judul" dan beri nama, misalnya `Hotel Penginapan`.

### Langkah 2: Salin file kode
Di panel **File** sebelah kiri, buat file-file berikut lalu tempel isinya (hapus dulu isi bawaannya):

| File di folder ini | Cara membuat di editor | Nama di editor |
|---|---|---|
| `Konfigurasi.gs` | Ganti nama `Code.gs` bawaan, atau klik **＋ › Skrip** | `Konfigurasi` |
| `Inti.gs` | **＋ › Skrip** | `Inti` |
| `Domain.gs` | **＋ › Skrip** | `Domain` |
| `Index.html` | **＋ › HTML** | `Index` |
| `Style.html` | **＋ › HTML** | `Style` |
| `JsInti.html` | **＋ › HTML** | `JsInti` |
| `JsHalaman.html` | **＋ › HTML** | `JsHalaman` |

> Saat membuat file, ketik namanya **tanpa ekstensi**. Editor menambahkan `.gs` / `.html` sendiri.
> Huruf besar-kecil harus sama persis.

### Langkah 3: Manifes (izin akses)
1. Klik ⚙️ **Setelan proyek**, lalu centang **"Tampilkan file manifes 'appsscript.json' di editor"**.
2. Kembali ke **Editor**, buka `appsscript.json`, lalu ganti seluruh isinya dengan file `appsscript.json` dari folder ini.
3. Klik 💾 **Simpan** (Ctrl+S).

Izin yang diminta aplikasi:
- **Spreadsheet**: membuat dan membaca database.
- **Drive**: backup (menyalin spreadsheet), mencari, dan mengganti database.
- **Pemicu skrip**: backup otomatis terjadwal.

### Langkah 4: Deploy sebagai aplikasi web
1. Klik **Terapkan › Deployment baru**.
2. Di ikon ⚙️ pilih jenis **Aplikasi web**.
3. Isi kolomnya:
   - **Jalankan sebagai:** *Saya (email Anda)*
   - **Yang memiliki akses:** *Siapa saja* (pengguna tetap harus login dengan akun aplikasi), atau *Siapa saja yang memiliki Akun Google*.
4. Klik **Terapkan**, lalu **Izinkan akses** dan pilih akun Google Anda.
   - Jika muncul *"Google belum memverifikasi aplikasi ini"*, klik **Lanjutan › Buka Hotel & Penginapan (tidak aman)**. Ini normal untuk skrip buatan sendiri.
5. Salin **URL aplikasi web** (berakhiran `/exec`).

### Langkah 5: Wizard pemasangan
Buka URL `/exec` tadi. Wizard akan memandu Anda:
1. **Identitas**: nama penginapan/hotel, lalu pilih *buat spreadsheet baru* (disarankan) atau *pakai spreadsheet kosong*.
2. **Tampilan**: pilih warna tema dan unggah logo (opsional).
3. **Akun admin**: nama, username, dan kata sandi (minimal 8 karakter).
4. **Aturan**: jam check-in & check-out, batas pemesanan (hari ke depan), aturan wajib lunas saat check-out, awalan mata uang.
5. **Pasang**: centang *data contoh* bila ingin mencoba dulu (8 kamar, 6 tamu, 14 reservasi).

> ⚠️ **Selesaikan wizard segera setelah deploy** agar tidak didahului orang lain. Setelah selesai,
> wizard terkunci otomatis.

---

## 3. Penggunaan sehari-hari

- **Daftarkan kamar dulu**: menu Kamar › *Tambah Kamar* › isi nomor, tipe, harga per malam, fasilitas.
  Tandai **Dalam perawatan** bila kamar sedang diperbaiki (tidak bisa dipilih saat reservasi).
- **Reservasi baru**: menu Reservasi › *Reservasi Baru* › pilih tamu & kamar › isi tanggal check-in/check-out ›
  Simpan. Perhitungan malam × tarif tampil langsung; bentrok tanggal otomatis ditolak.
- **Tamu baru**: klik **+** di sebelah pilih tamu (atau lewat menu Tamu).
- **Check-in**: buka detail reservasi › **Check-in** (hanya bisa pada tanggal tiba). Kamar langsung jadi *Terisi*.
- **Pembayaran**: detail reservasi › **Bayar** › isi jumlah (DP atau pelunasan) + metode. Sisa tagihan berubah otomatis.
- **Check-out**: detail reservasi › **Check-out** (wajib lunas bila aturan aktif). Kamar kembali *Kosong*.
- **Melihat kamar terisi**: menu Reservasi › tab **Kalender Kamar** (14 hari, klik baris kamar untuk menyaring daftar).
- **Laporan akhir bulan**: menu Laporan › atur tanggal › *Tampilkan* › **CSV** untuk Excel/Google Sheets
  atau **Cetak** untuk arsip (termasuk okupansi dan rekap per kamar/tipe).

## 4. Tampilan: warna, mode gelap, logo

Buka **Pengaturan › Tampilan**:
- Pilih salah satu dari 8 tema siap pakai (Kopi, Laut, Hutan, Senja, Anggur, Grafit, Mawar, Emas), atau atur **warna utama** dan **warna latar** sendiri.
- **Mode tampilan**: Terang, Gelap, atau Ikuti perangkat.
- **Logo**: PNG/SVG transparan paling bagus. Tampil di menu atas dan halaman login.
- **Gambar sampul beranda**: menggantikan ilustrasi bawaan. **Judul** dan **teks sampul** juga bisa diganti.
  Cara cepat: buka **Beranda** sebagai admin, lalu klik **Ubah sampul** di pojok gambar.
- **Foto kamar**: diunggah lewat menu *Kamar* (field "Foto kamar"), tampil di kartu dan carousel beranda.

## 5. Backup & ganti spreadsheet

Buka **Pengaturan › Data & Backup**:

| Fitur | Penjelasan |
|---|---|
| **Backup sekarang** | Menyalin utuh spreadsheet database (semua tabel, akun, logo, foto kamar) ke folder **"<Nama> — Backup"** di Google Drive Anda. |
| **Backup otomatis** | Harian (±01.00) atau setiap Senin. Backup otomatis lama yang melewati batas *simpan N terakhir* dipindah ke Sampah. |
| **Ganti / pulihkan database** | Daftar database dan backup di Drive. Anda juga bisa mencari spreadsheet berdasarkan nama atau menempel tautannya. Klik **Gunakan** untuk memakai file itu sebagai database aktif. Struktur dicek lebih dulu, sheet atau kolom yang kurang bisa dilengkapi otomatis, dan akun Anda bisa ikut disalin. |
| **Buat database baru** | Spreadsheet kosong baru, misalnya untuk tahun buku baru. Akun dan tampilan ikut disalin, dan data lama tetap aman di file lama. |

Catatan:
- Spreadsheet lama **tidak pernah dihapus** saat Anda mengganti database.
- Setelah database diganti, **semua pengguna lain diminta masuk ulang**.
- Untuk memulihkan dari backup, pilih file backup › *Gunakan*. Centang *Backup database aktif terlebih dahulu* supaya kondisi sekarang tersimpan.

### Darurat: spreadsheet database terhapus
1. Buka editor Apps Script, lalu file `Inti`.
2. Cari baris `var DARURAT_URL = '';` dan isi dengan URL spreadsheet backup.
3. Pilih fungsi **`daruratGantiDatabase`** di toolbar, lalu klik **Jalankan**.
4. Kosongkan lagi `DARURAT_URL`, lalu simpan.

## 6. Memperbarui kode tanpa kehilangan data

1. Tempel kode baru di editor, lalu simpan.
2. Klik **Terapkan › Kelola deployment › ✏️ Edit › Versi: Versi baru › Terapkan**.
3. URL tetap sama dan data aman. Bila versi baru menambah tabel atau kolom, sheet dan kolom yang kurang **ditambahkan otomatis** saat aplikasi dipakai pertama kali setelah update. Data lama tidak diubah.
4. Sebelum update besar, buat **Backup sekarang** dulu.

## 7. Batasan & tips

- Cocok untuk penginapan, losmen, villa, atau guest house kecil-menengah: ratusan kamar dan ribuan reservasi tetap ringan.
- Satu reservasi = satu baris; status kamar, sisa tagihan, dan okupansi selalu dihitung ulang dari data.
- Batas Google: 10 juta sel per spreadsheet, 50.000 karakter per sel, waktu eksekusi 6 menit per permintaan.
- Setiap aksi tulis dikunci (`LockService`) agar dua petugas tidak saling menimpa.
- Sesi login berlaku 6 jam. Setelah 5 kali gagal login, akun dikunci selama 5 menit.
- Reservasi **tidak pernah dihapus** — batalkan saja agar riwayat tetap utuh.
- Check-out lebih awal dari rencana tetap memakai tanggal rencana pada kalender (paling aman agar kamar tidak
  dipesan dua kali); tanggal keluar aktual dicatat di kolom `checkout_pada`.

## 8. Pemecahan masalah

| Gejala | Solusi |
|---|---|
| Halaman putih / "Gagal memuat" | Pastikan semua file HTML ada dan namanya persis `Index`, `Style`, `JsInti`, `JsHalaman`. |
| "Sheet … tidak ditemukan" | Sheet di spreadsheet terhapus atau berganti nama. Pakai *Ganti database* dengan opsi *Lengkapi struktur* pada file yang sama, atau pulihkan dari backup. |
| "Tidak bisa login setelah ganti database" | Akun yang berlaku adalah akun di spreadsheet baru. Gunakan opsi *Salin akun saya* saat mengganti database. |
| "Kamar sudah terpesan (tanggal …)" | Kamar itu sudah dibooking pada rentang tanggal yang beririsan. Ubah tanggal, pilih kamar lain, atau batalkan reservasi lama. |
| "Check-in baru bisa dilakukan pada …" | Tamu belum tiba. Check-in baru bisa pada tanggal check-in atau sesudahnya. |
| "Sisa tagihan belum lunas" saat check-out | Aturan *Wajib lunas sebelum check-out* aktif. Catat pembayaran dulu, atau nonaktifkan aturan di Pengaturan › Umum. |
| Kamar tidak bisa dipilih saat reservasi | Kamar berstatus **Perawatan** — matikan penanda perawatan di menu Kamar. |
| Status kamar tidak berubah | Status dihitung otomatis dari reservasi ber-status *Check-in*. Muat ulang halaman bila tampilan tertinggal. |
| Reservasi tidak muncul di daftar | Periksa rentang tanggal (default −30 s.d. +30 hari) dan chip status; atau lihat tab **Kalender Kamar**. |
| Backup otomatis tidak jalan | Simpan ulang jadwal di Pengaturan › Data & Backup, lalu cek menu **Pemicu** (⏰) di editor. |
| "Izin ditolak" ketika backup | Deploy ulang dengan manifes terbaru, lalu buka URL dan izinkan akses Drive. |
| **Izin / permission bermasalah** (galat `access_blocked`, `unauthorized_client`, 403, "Google hasn't verified this app", atau aplikasi berhenti meminta izin) | Lihat langkah **Hapus akses & pasang ulang** di bawah tabel ini. |

### Izin / permission bermasalah — hapus & pasang ulang

Gejala: galat `access_blocked`, `unauthorized_client`, kode **403**, "Google hasn't verified this app", backup/ganti database ditolak, atau aplikasi berhenti meminta izin sama sekali. Biasanya terjadi setelah izin dicabut dari halaman Google, akun berganti, atau deployment lama.

1. Buka **https://myaccount.google.com/connections** dan login dengan **akun Google yang sama** saat deploy.
2. Cari aplikasi/skrip ini (nama project Apps Script Anda) di daftar, lalu klik **Hapus akses** (*Remove access*).
3. Buka lagi URL `/exec` aplikasi dan login. Wizard/deploy akan **meminta izin baru dari awal** (Spreadsheet, Drive, Pemicu skrip) — klik **Izinkan akses** dan pilih akun Anda.
4. Bila muncul halaman "Google belum memverifikasi aplikasi ini", klik **Lanjutan › Buka \<nama aplikasi\> (tidak aman)** — ini normal untuk skrip buatan sendiri.
5. Masih gagal? **Terapkan › Kelola deployment › ✏️ Edit › Versi: Versi baru › Terapkan**, lalu ulangi langkah 3.

> Menghapus akses di myaccount.google.com **tidak menghapus data**: database tetap di Google Spreadsheet Anda. Yang hilang hanya izin skrip, dan izinnya dipasang kembali pada langkah 3.
