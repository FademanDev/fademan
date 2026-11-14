# FADEMAN: Alur dan Fitur dalam Bahasa Sederhana

Disusun 2026-11-09 untuk pemilik produk. Dokumen ini menjelaskan apa yang dilakukan FADEMAN dari sudut pandang pengguna, tanpa istilah teknis. Rincian teknis ada di dokumen lain di repo.

---

## 1. FADEMAN itu apa

FADEMAN adalah arena tebak harga 24 jam di jaringan Robinhood Chain. Pemegang token $FADE menebak apakah sebuah token akan **naik (UP)** atau **turun (DOWN)** dalam 24 jam ke depan. Yang menang hadiah bukan yang paling sering benar, melainkan **10 orang yang paling sering salah** setiap hari. Mereka berbagi airdrop $FADE.

Lelucon utamanya: kalau seseorang hampir selalu salah, orang lain tinggal melakukan kebalikannya ("fade"). Karena itu papan peringkatnya bernama **Hall of Wrong**.

Semua angka (harga, saldo, hasil) diambil dan dihitung oleh server, bukan dikirim oleh pengguna. Pengguna tidak bisa memanipulasi hasilnya.

---

## 2. Connect wallet vs sign in

Dua langkah yang sering tertukar. Keduanya dibutuhkan sebelum bisa menebak.

| | Connect wallet | Sign in |
|---|---|---|
| Apa yang terjadi | Browser minta izin ke wallet (MetaMask, Phantom, Robinhood Wallet) untuk membaca **alamat** pengguna | Pengguna **menandatangani pesan** dari FADEMAN untuk membuktikan dia pemilik alamat itu |
| Melibatkan server FADEMAN | Tidak | Ya |
| Biaya / gas | Tidak ada | Tidak ada. Hanya tanda tangan pesan, bukan transaksi, tidak ada approval token |
| Yang didapat | Situs tahu alamat wallet dan jaringan yang aktif, lalu menampilkannya di tombol | Pengguna mendapat sesi login selama 7 hari dan bisa memakai Call Desk |
| Analogi | Menunjukkan nomor rekening | Menunjukkan KTP dan tanda tangan |

Kenapa harus dua langkah: alamat yang dilaporkan browser bisa dipalsukan siapa saja. Tanda tangan tidak bisa dipalsukan tanpa kunci wallet. Jadi semua aksi yang penting (mencatat tebakan, hitung skor, terima airdrop) hanya diterima setelah sign in.

Pesan yang ditandatangani berbunyi kurang lebih:

```
FADEMAN wants you to sign in with your Robinhood Chain account:
0x98Bc…8991

Sign in to FADEMAN. No transaction, no approval.

URI: https://fademan-one.vercel.app
Chain ID: 4663
Nonce: <kode sekali pakai, berlaku 10 menit>
Issued at: <waktu>
```

---

## 3. Siapa saja penggunanya

| Peran | Bisa apa | Perlu sign in |
|---|---|---|
| Pengunjung | Melihat Hall of Wrong, Fade Feed, aturan, daftar token, daftar newsletter | Tidak |
| Pemain | Semua di atas, plus mencatat call di Call Desk dan melihat Wrong Score sendiri | Ya, dan memegang minimal 10.000 $FADE |
| Tim (kita) | Mengatur daftar token yang boleh ditebak, memantau settle dan payout, mengisi pool airdrop | Lewat database dan konfigurasi server, tanpa halaman admin |

---

## 4. Alur pemain dari awal sampai dapat airdrop

1. **Buka situs.** Hero menampilkan maskot, ticker, dan tombol Connect.
2. **Connect wallet.** Pilih MetaMask, Phantom, atau Robinhood Wallet. Kalau wallet masih di jaringan lain, situs minta pindah ke Robinhood Chain.
3. **Sign in.** Tanda tangani pesan di atas. Tidak ada gas.
4. **Cek saldo.** Server membaca saldo $FADE di wallet. Di bawah 10.000, Call Desk tertutup dengan pesan saldo kurang.
5. **Catat call di Call Desk.** Pilih token dari daftar yang diizinkan, pilih UP atau DOWN, atur confidence 50 sampai 100 persen, tulis thesis singkat maksimal 80 karakter (opsional). Server mencatat market cap token saat itu.
6. **Tunggu 24 jam.** Call tampil sebagai OPEN di daftar dan di Fade Feed, dengan hitung mundur.
7. **Settle otomatis.** Paling lambat 5 menit setelah 24 jam, server membandingkan market cap baru dengan yang lama dan memberi hasil: RIGHT, WRONG, VOID, atau lainnya (lihat bagian 6).
8. **Wrong Score diperbarui.** Kartu skor pemain menampilkan persentase salah, skor 0 sampai 100, verdict, dan tombol Share ke X.
9. **Masuk Hall of Wrong.** Setiap hari (waktu UTC), 10 wallet dengan persentase salah tertinggi tampil di papan peringkat.
10. **Airdrop.** Pukul 00:05 UTC server membekukan top 10 hari kemarin dan mengirim $FADE langsung ke wallet mereka. Tidak perlu klaim, tidak bayar gas.

---

## 5. Fitur per bagian halaman

Urutan sesuai halaman, dari atas ke bawah.

| Bagian | Fungsi |
|---|---|
| **Hero** | Maskot, tagline, tombol Connect / Sign in, ticker hasil terbaru, kotak alamat kontrak $FADE (saat ini "Contract address to be announced at launch") |
| **How it works** | Tiga langkah: hold $FADE, call UP/DOWN, yang paling salah dibayar |
| **Call Desk** | Tempat mencatat call. Terkunci sebelum sign in, dan saat ini terkunci dengan "The desk opens at launch." sampai alamat kontrak dipasang |
| **Your Wrong Score** | Skor pribadi pemain, verdict, streak, estimasi airdrop, tombol Share, daftar call sendiri beserta hasilnya |
| **Hall of Wrong** | Peringkat 10 besar untuk Today, This Week, All Time; hitung mundur ke distribusi berikutnya; info payout terakhir |
| **Fade Feed** | Aliran call terbaru dari semua pemain secara langsung, plus "crowd accuracy" 24 jam (berapa persen tebakan kerumunan yang benar) dan token yang paling sering salah ditebak |
| **House rules** | Aturan main dalam bahasa pengguna |
| **The Desk** | Galeri maskot dan karakter |
| **The Daily Fade** | Formulir email newsletter harian berisi top 10 kemarin dan statistik |
| **Footer** | Jaringan, Chain ID, link explorer, alamat kontrak, link X, disclaimer |

Fitur pendukung yang tidak terlihat langsung:

- **Settle otomatis** tiap 5 menit, **distribusi** tiap 00:05 UTC (ulang 00:35 bila ada yang gagal), **newsletter** 00:30 UTC.
- **Pembaruan langsung**: Fade Feed, daftar call, dan skor berubah tanpa refresh saat ada call baru atau call yang settle.
- **Maskot**: 10 pose gambar yang bereaksi pada konteks (menunggu, menang, kalah, verdict). Versi 3D menyusul bila aset 3D tersedia; situs sudah berjalan penuh tanpa itu.

---

## 6. Hasil yang mungkin untuk satu call

| Hasil | Artinya | Dihitung ke skor |
|---|---|---|
| **RIGHT** | Arah tebakan benar dan harga bergerak lebih dari 0,5% | Ya |
| **WRONG** | Arah tebakan salah dan harga bergerak lebih dari 0,5% | Ya |
| **VOID** | Harga hampir tidak bergerak (di bawah 0,5% ke arah mana pun) | Tidak |
| **EXCLUDED** | Saat call dibuat, likuiditas token di bawah 15.000 USD | Tidak |
| **DISQUALIFIED** | Saat settle, saldo $FADE pemain sudah di bawah 10.000 | Tidak |

Kasus khusus: kalau token mati (tidak ada harga lagi saat settle), tebakan UP dianggap WRONG dan DOWN dianggap RIGHT.

---

## 7. Aturan main dan angka saat ini

Semua angka berikut masih **usulan** dari brief dan bisa diubah sebelum launch. Mengubahnya cukup di satu tempat di kode.

| Aturan | Nilai |
|---|---|
| Saldo minimum untuk main | 10.000 $FADE, dicek saat call dan saat settle |
| Call per wallet per hari | Maksimal 5 |
| Token yang sama | Boleh ditebak lagi setelah 24 jam |
| Jendela call | 24 jam |
| Likuiditas minimum token | 15.000 USD |
| Ambang void | Pergerakan di bawah 0,5% |
| Pool airdrop harian | 5.000.000 $FADE |
| Pembagian top 10 | 25, 18, 13, 10, 8, 7, 6, 5, 4, 4 persen |
| Syarat masuk peringkat | Minimal 5 call settle (Today), 25 (This Week), 100 (All Time) |

Anti-curang yang sudah ada: saldo dicek dua kali (saat call dan saat settle), satu wallet hanya satu baris payout per hari, token yang boleh ditebak hanya dari daftar yang kita setujui, dan daftar itu bisa diblokir kapan saja.

---

## 8. Status hari ini (2026-11-09) dan yang tersisa

Situs sudah tayang di `https://fademan-one.vercel.app` pada **mainnet Robinhood Chain** dalam **mode pra-peluncuran**:

- Sign in sudah berfungsi, data harga dari DexScreener sudah terhubung.
- Call Desk sengaja terkunci ("The desk opens at launch.") karena alamat kontrak $FADE belum ada.
- Airdrop dalam mode **dry run**: peringkat dihitung, tidak ada token yang dikirim.

Yang dibutuhkan dari tim untuk launch penuh:

1. **Alamat kontrak $FADE** di mainnet. Setelah dipasang di konfigurasi server dan deploy ulang sekali, Call Desk otomatis terbuka dan kotak CA terisi.
2. **Wallet pembayar (dispenser)** baru untuk mainnet, diisi $FADE untuk pool dan sedikit ETH untuk gas.
3. **Daftar token** yang boleh ditebak. Catatan: saat ini hanya sedikit token di Robinhood Chain yang likuiditasnya di atas 15.000 USD, jadi daftarnya akan pendek atau ambangnya perlu diturunkan.
4. **Keputusan angka** di bagian 7 bila ingin diubah.
5. **Domain resmi**, bila tidak memakai alamat vercel.app.

Urutan launch yang disarankan: pasang CA, buka desk, jalankan 1 sampai 2 hari dengan airdrop masih dry run untuk memastikan hasil settle masuk akal, lalu nyalakan payout dengan pool kecil dulu, cek transaksi pertama di explorer, baru naikkan pool.

---

## 9. Catatan penting

- Tidak pernah ada janji nilai atau saran trading. Disclaimer wajib di footer: *$FADE is a meme token with no promise of value. Nothing on this page is trading advice, including the calls on the leaderboard.*
- Pengguna tidak pernah mengirim harga, saldo, atau hasil. Semua dihitung server.
- Sign in tidak pernah meminta approval token atau transaksi. Kalau ada wallet yang menampilkan permintaan transaksi saat sign in, itu bukan dari FADEMAN.
