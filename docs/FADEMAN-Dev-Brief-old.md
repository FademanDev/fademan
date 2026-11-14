## Addendum 2026-11-14: kembali ke Robinhood Chain (edisi v2)

Keputusan pemilik project (2026-11-14): setelah edisi Solana 2026-11-09, FADEMAN pindah lagi ke **Robinhood Chain**. Addendum 2026-11-06 di bawah (chain, wallet, sign-in, alamat, token, saldo, payout, harga, env) **berlaku kembali**. Addendum 2026-11-09 (Axiom) **tidak berlaku**: Axiom menolak akses dari server dan kodenya tidak dibawa. Yang menggantikan bagian **Impor callout pump.fun** dan yang ditambahkan sejak 2026-11-09:

| Aspek | Brief asli / addendum lama | Berlaku sejak 2026-11-14 |
| --- | --- | --- |
| Sumber call otomatis | Callout pump.fun (asli); callout Axiom (2026-11-09) | **Transaksi beli wallet tertaut**, dibaca langsung dari RPC chain (`eth_getLogs` + receipt). Sebuah beli = saldo token naik sementara wallet membayar ETH, WETH, atau USDG. Tanpa pump.fun, tanpa Axiom |
| Penautan | `pumpfun_linked_at`, nonce `link_pumpfun` | `wallets.onchain_linked_at`, nonce `link_onchain`, pesan: `Count this wallet's buys on Robinhood Chain as UP calls on FADEMAN. Only buys after this signature count.` |
| Beli → call | – | Call UP, `source = 'onchain'`, `source_ref = txHash:token`, `mc_start` dari DexScreener saat impor, nilai beli ≥ `MIN_BUY_USD` ($5); beli > 60 menit saat impor dilewati **[ASUMSI]** |
| Aturan saat impor | Kolom "Dicek di" | Tidak berubah: hold, batas harian, 1 call/token/24 jam, likuiditas, blocklist, $FADE ditolak, tautan onward; `token_rules.allowed` tidak dicek |
| Daftar token Call Desk | Manual (T5 terbuka) | Otomatis harian dari pair DexScreener chain `robinhood` (likuiditas ≥ $15K, pair ≥ 24 jam) + aktivitas pemain; **saham tokenisasi diblokir manual** |
| Aturan uji cepat | – | `TEST_RULES=1` (hanya `dry_run`, dihapus sebelum launch) |
| Penjadwal cron | Vercel cron / GitHub Actions | Supabase `pg_cron` + `pg_net` |
| Database | Project baru per edisi | Project Supabase Robinhood lama (0001-0004) + `0005_robinhood_v2.sql` |
| Copy section "Fade your own callouts" | Teks template (pump.fun) | Ditulis ulang seputar beli wallet; disetujui pemilik, **[ASUMSI]** sampai dikonfirmasi Bimo |

Brief asli Bimo (Solana, tanpa addendum) tetap di `docs/FADEMAN-Dev-Brief.md` dan tidak diubah.

## Addendum 2026-11-09: impor callout Axiom (pengganti pump.fun)

Keputusan pemilik project (2026-11-09) setelah klien menilai scope meleset: callout yang dibuat di luar FADEMAN harus ikut dinilai. Addendum ini menggantikan bagian **Impor callout pump.fun**, milestone 6, dan baris `/api/callouts/*` serta `import-callouts` di bawah, yang di addendum 2026-11-06 dinyatakan dihapus. Rincian di `docs/PLAN-CALLOUT-IMPORT.md` (Plan A) dan `PRD.md` F6 v0.5.

| Aspek | Brief asli (pump.fun) | Berlaku sejak 2026-11-09 (Axiom) |
| --- | --- | --- |
| Sumber callout | Endpoint callouts pump.fun tidak resmi | Callout Axiom di Robinhood Chain; Axiom tanpa API publik, akses lewat sesi akun Axiom khusus FADEMAN tanpa dana, token terenkripsi di `integration_sessions` |
| Penautan | Tanda tangan + kalimat persetujuan, `pumpfun_linked_at` | Sama: nonce `link_axiom`, pesan template "pump.fun" → "Axiom", `wallets.axiom_linked_at` |
| Callout → call | Call UP, `source = 'pumpfun'`, `mc_start` dari sumber harga kita | Call UP, `source = 'axiom'`, `source_ref` = id callout, `mc_start` dari DexScreener saat impor; waktu posting di `source_created_at`; callout > 60 menit saat impor dilewati **[ASUMSI]** |
| Aturan saat impor | "Semua aturan tetap berlaku" + kolom "Dicek di" | Mengikuti kolom "Dicek di" (keputusan K2): hold, batas harian, 1 call/token/24 jam, likuiditas $15K (K1), blocklist, $FADE ditolak, tautan onward; `token_rules.allowed` tidak dicek |
| Fallback link manual | `POST /api/callouts/manual` | Tidak ada |
| Endpoint | `POST /api/callouts/link`, `POST /api/callouts/manual`, cron `import-callouts` 15 menit | `GET/POST/DELETE /api/callouts/link`, cron `import-callouts` 15 menit (GitHub Actions), saklar env `CALLOUT_SOURCES` |
| Gerbang | Monitoring endpoint | Adapter dibangun setelah rekaman DevTools pemilik; wajib lulus workflow `axiom-spike` dari server; tanpa bypass Cloudflare atau otomasi browser. Gagal → Plan B (Mobula, berbayar) |

Brief root `FADEMAN — Dev Brief.md` di repo tidak diubah.

## Addendum 2026-11-06: migrasi ke Robinhood Chain

Keputusan pemilik project (2026-11-06) memindahkan FADEMAN dari Solana ke **Robinhood Chain** (EVM, Arbitrum Orbit L2). Addendum ini mengesampingkan bagian asli berikut di bawah: **Ringkasan** (kalimat "Chain tetap Solana"), **Kondisi repo saat ini** (catatan bahwa `wagmi`/`viem` "tidak relevan"), **Peta perubahan codebase lama → FADEMAN** (wallet-adapter Solana, transfer SPL), **Auth wallet** (verifikasi ed25519), **Impor callout pump.fun** (fitur dihapus seluruhnya), **Distribusi airdrop harian** (SPL → ERC-20), **Variabel env**, **Milestone 6**, dan **Pertanyaan terbuka** "Sumber MC dan likuiditas" (T4, ditutup: DexScreener) serta "pump.fun" (T6, ditutup: fitur dihapus). Isi asli di bawah tidak diubah. Rincian keputusan ada di `PRD.md` v0.4 dan `docs/DEPLOY-CHECKLIST.md` v2.

| Aspek | Solana (brief asli) | Robinhood Chain (berlaku sejak 2026-11-06) |
| --- | --- | --- |
| Chain | Solana (devnet → mainnet) | Robinhood Chain, EVM (Arbitrum Orbit L2) |
| Library wallet | `@solana/wallet-adapter-*`, `@solana/web3.js`, `@solana/spl-token` | `wagmi` + `viem` (+ `@tanstack/react-query` sebagai peer wagmi); modal kustom tanpa RainbowKit; wallet uji: MetaMask, Phantom (mode EVM, EIP-6963), Robinhood Wallet (WalletConnect) |
| Sign-in | Tanda tangan ed25519 (`tweetnacl` + `bs58`) | EIP-191 secp256k1, diverifikasi `viem.verifyMessage` di server; pesan SIWE-like berawalan `FADEMAN wants you to sign in with your Robinhood Chain account:` dan memuat baris `Chain ID:` |
| Format alamat | base58 | `0x` + 40 hex, disimpan lowercase, ditampilkan EIP-55 (`0xd8dA…6045`) |
| Token | Mint SPL $FADE (`NEXT_PUBLIC_FADE_MINT`) | Kontrak ERC-20 $FADE (`NEXT_PUBLIC_FADE_TOKEN`); alamat kontrak dan siapa yang deploy masih [TERBUKA] T2 |
| Saldo (minimum hold) | Helius RPC | ERC-20 `balanceOf` + `decimals` lewat RPC (`CHAIN_RPC_URL`) |
| Payout | Transfer SPL + ATA dari wallet dispenser | Transfer ERC-20 dari EOA dispenser lewat viem; state machine terikat nonce (kolom `tx_nonce`, `tx_from`, `tx_raw`, `fail_kind`; migrasi 0004) |
| Sumber harga | Solana Tracker (`PRICE_API_KEY`) | DexScreener (tanpa key), `PRICE_PROVIDER=dexscreener` |
| Impor callout pump.fun | Fitur + milestone 6 | Dihapus (pump.fun hanya ada di Solana) |
| Nama env | `SOLANA_PROVIDER`, `HELIUS_RPC_URL`, `NEXT_PUBLIC_FADE_MINT`, `SOLANA_DISPENSER_PRIVATE_KEY`, `PRICE_API_KEY`, `PAYOUT_MODE=dry_run\|devnet\|mainnet` | `CHAIN_PROVIDER=mock\|rpc`, `CHAIN_ID`, `NEXT_PUBLIC_CHAIN_ID`, `CHAIN_RPC_URL`, `NEXT_PUBLIC_FADE_TOKEN`, `DISPENSER_PRIVATE_KEY`, `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID`, `PRICE_PROVIDER=mock\|dexscreener`, `PAYOUT_MODE=dry_run\|testnet\|mainnet` |
| Tahap jaringan | devnet → mainnet | Testnet (chain ID 46630) → mainnet (chain ID 4663). Fase 4 dibagi 4A (migrasi kode: mock + `dry_run`, tanpa jaringan) dan 4B (deploy testnet) |
| Explorer | Solscan / Solana Explorer | Blockscout: testnet `https://explorer.testnet.chain.robinhood.com`, mainnet `https://robinhoodchain.blockscout.com` |

Urutan prioritas sumber tidak berubah; addendum ini mengesampingkan isi asli yang bertentangan.

---

# FADEMAN — Dev Brief

Nov 3, 2026 · @bim

## Ringkasan

FADEMAN menggantikan codebase lama di repo ini. Mekaniknya berubah dari leaderboard kerugian menjadi arena prediksi 24 jam. Chain tetap Solana dan stack tetap Next.js + Supabase.

Cara kerjanya: holder mencatat call UP atau DOWN, atau mengimpor callout pump.fun miliknya sendiri. Backend menilai setiap call di T+24 jam berdasarkan market cap. 10 wallet dengan wrong rate tertinggi setiap hari berbagi airdrop $FADE.

**Scope Dev:**

- Bersihkan repo dari fitur lama dan perbaiki temuan keamanan.
- Bangun auth wallet, Call Desk, job settlement, Wrong Score, Hall of Wrong, impor callout pump.fun, distribusi harian, dan newsletter.
- Port landing page FADEMAN ke Next.js. Referensi visualnya adalah file `fademan.zip` (index.html + 10 maskot WebP) dan artifact landing page. Artifact itu privat, jadi harus di-share dulu ke Dev.

**Di luar scope:** memposting ke pump.fun atas nama pengguna, dan menilai call atau callout milik orang lain.

## Kondisi repo saat ini

Repo ini berisi aplikasi Next.js satu halaman dengan lima API route dan tabel Supabase `leaderboard`.

| Area | Isi saat ini | Catatan |
| --- | --- | --- |
| Stack | Next.js 16.2.10, React 19.2.4, Tailwind 4, Supabase, `@solana/web3.js`, `@solana/spl-token` | `wagmi`, `viem`, `@rainbow-me/rainbowkit` terpasang tetapi tidak dipakai (library EVM). `docs/02-architecture.md` masih menggambarkan EVM. |
| Wallet | Phantom lewat `window.solana` di `src/app/page.tsx` | Hanya Phantom. Tanda tangan dibuat di client tetapi tidak diverifikasi server. |
| `/api/solana` | Scan wallet lewat Helius DAS + PnL Solana Tracker, upsert ke `leaderboard`, batas 1 scan per hari | Inti fitur Loss Mining. |
| `/api/pnl` | Proxy PnL Solana Tracker | Hanya dipakai Loss Mining. |
| `/api/leaderboard` | Top N berdasarkan `loss`, fallback ke data mock | Mock berisi alamat format EVM (`0x…`). |
| `/api/airdrop` | Satu transfer SPL, transfer asli hanya dengan header `x-admin-secret` | Logika transfer bisa dipakai ulang. |
| `/api/airdrop/daily` | Top 10 berdasarkan `loss`, transfer SPL, GET + POST | Ada bug status (lihat di bawah). |
| Frontend | `page.tsx` 823 baris dalam satu file, `KnowledgeGraph` 3D, `VoxelParticles`, `hero-bg.mp4` | Perlu dipecah per section. |
| Lain-lain | Skrip Python di root (`convert_jsx.py`, `fix_style.py`, `extract_assets.py`, `search_html.py`), folder `scratch/` | Sisa kerja, bisa dihapus. |

### Temuan yang wajib diperbaiki sebelum lanjut

1. **API key Helius bocor.** `src/app/api/solana/route.ts` baris 90 memakai key Helius sebagai fallback hardcoded, dan repo-nya publik. Rotate key di dashboard Helius, hapus fallback, lalu wajibkan `HELIUS_RPC_URL` dari env.
2. **Tanda tangan tidak diverifikasi.** `page.tsx` (sekitar baris 366) meminta `signMessage`, tetapi server tidak pernah memverifikasinya. Siapa pun bisa mengirim alamat wallet apa pun ke API.
3. **Status airdrop palsu.** Di `/api/airdrop/daily`, transfer yang gagal atau tidak diotorisasi tetap mendapat `txHash` berawalan `simulated_`, tetapi status di database diset `airdropped`. Wallet tercatat sudah dibayar padahal belum.
4. **Endpoint daily bisa dipanggil siapa saja.** Cek `CRON_SECRET` hanya membatasi transfer. Update status ke Supabase tetap berjalan untuk request tanpa auth. Cek auth harus ada di awal handler.
5. **Desimal token hardcoded.** Jumlah dikali `1e6`. Ambil `decimals` dari mint on-chain.
6. **Satu baris per alamat.** Upsert ke `leaderboard` menimpa data lama. FADEMAN butuh satu baris per call (lihat Model data).

## Peta perubahan codebase lama → FADEMAN

Sebagian besar kode lama dibuang. Yang dipakai ulang adalah stack, pola koneksi Phantom, dan logika transfer SPL setelah diperbaiki.

| Aksi | Bagian | Pengganti atau alasan |
| --- | --- | --- |
| Buang | Loss Mining (`/api/solana`, `/api/pnl`), rate token per dolar kerugian | Mekanik baru tidak menghitung kerugian. |
| Buang | `KnowledgeGraph`, `VoxelParticles`, `hero-bg.mp4`, `react-force-graph-3d`, `three`, `d3` | Desain baru tidak memakai 3D. Bundle juga jadi lebih ringan. |
| Buang | `wagmi`, `viem`, `@rainbow-me/rainbowkit` | Library EVM, tidak relevan untuk Solana. |
| Buang | Copy "Backed by Fable 5", "Sentient Agent", klaim harga naik saat ada likuidasi | Klaim dukungan Anthropic dan janji harga dihapus. |
| Buang | Skrip Python di root, `scratch/`, landing page HTML lama di `docs/` | Sisa kerja. |
| Ganti | Tabel `leaderboard` (per alamat) | Tabel `calls`, `daily_results`, `wallets`, `auth_nonces`, `token_rules`. |
| Ganti | `/api/leaderboard` (urut `loss`) | Ranking berdasarkan wrong rate dengan periode `today`, `week`, `all`. |
| Ganti | `/api/airdrop/daily` | `/api/cron/distribute`, membaca `daily_results`, idempotent, status jujur. |
| Ganti | `window.solana` (Phantom saja) | `@solana/wallet-adapter-react`, supaya Phantom, Solflare, dan Backpack didukung. |
| Ganti | `page.tsx` satu file | Komponen per section mengikuti landing FADEMAN. |
| Ganti | Aset lama (logo, `mascot.png`, gambar footer) | 10 maskot WebP di `public/assets/mascot/`. |
| Pertahankan | Next.js App Router, Supabase, Tailwind 4 | Stack tidak berubah. |
| Pertahankan | Logika transfer SPL di `/api/airdrop` (ATA, `createTransferInstruction`) | Dipindah ke helper `lib/payout.ts` dan diperbaiki (desimal dari mint, status gagal yang benar). |
| Pertahankan | `CustomAlert` | Restyle dengan palet baru. |
| Tulis ulang | `docs/` (01–20, brief project lama) | Isinya masih versi lama dan EVM. Ganti dengan brief ini dan README baru. |

## Arsitektur target

Arsitekturnya tetap satu aplikasi Next.js di atas Supabase. Bedanya, penilaian dan pembayaran dipindah ke cron yang berjalan di server, jadi tidak ada aksi penting yang bisa dipicu dari client.

&#91;embedded content: arsitektur target FADEMAN · 4 komponen inti, 4 layanan luar\]

Browser hanya mengirim call yang sudah ditandatangani. Harga, saldo, dan hasil selalu diambil oleh server dari layanan luar.

## Spesifikasi fitur

Semua fitur bergantung pada satu hal: setiap call disimpan di server dengan market cap awal yang diambil server sendiri, lalu dinilai oleh job terjadwal. Client tidak pernah mengirim harga.

### Auth wallet

1. Client meminta nonce ke `POST /api/auth/nonce`.
2. Wallet menandatangani pesan berisi domain, alamat, nonce, dan waktu terbit.
3. Server memverifikasi tanda tangan ed25519 (`tweetnacl` + `bs58`), menandai nonce terpakai, lalu menerbitkan sesi di cookie httpOnly.
4. Nonce berlaku 10 menit dan hanya bisa dipakai sekali.

### Call Desk

- Input: token (dari daftar yang diizinkan), arah UP/DOWN, confidence 50–100, dan thesis maksimal 80 karakter.
- Syarat saat submit: sesi valid, wallet memegang minimal 10.000 $FADE (cek saldo lewat Helius), maksimal 5 call per wallet per hari UTC, dan satu call per token per 24 jam.
- Server mengambil MC dan likuiditas token saat submit, lalu menyimpannya sebagai `mc_start` dan `liq_start`.
- Call terkunci setelah disimpan, jadi tidak bisa diedit atau dihapus.
- Confidence hanya ditampilkan dan tidak memengaruhi skor.

### Settlement (T+24 jam)

- Job berjalan setiap 5 menit dan memproses call dengan `expires_at <= now()` dan `result = 'open'`.
- Server mengambil `mc_end`, lalu menghitung `change = (mc_end - mc_start) / mc_start`.
- Jika `|change| < 0,5%`, hasilnya `void`. Selain itu, UP dengan change positif atau DOWN dengan change negatif menjadi `right`, dan sisanya `wrong`.
- Saldo $FADE dicek ulang. Kalau di bawah minimum, hasilnya `disqualified` dan call itu tidak dihitung.
- Token yang mati atau likuiditasnya nol dinilai dengan MC terakhir yang tersedia. Call UP-nya jadi `wrong`.

### Wrong Score

- `wrong_rate = wrong / (wrong + right)`. Hasil `void`, `excluded`, dan `disqualified` tidak dihitung.
- `score = min(100, round(wrong_rate × 90 + min(settled, 50) / 5))`. Bobot sampel ini mencegah wallet dengan 1 call salah langsung mendapat skor 90.
- Verdict berdasarkan wrong rate: ≥80% *Certified Inverse Indicator*, 60–79% *Reliable Contrarian Signal*, 40–59% *Coin Flip in a Suit*, <40% *Dangerously Competent*. Setiap verdict punya gambar maskot sendiri, sama seperti di landing.
- Tombol Share membuka `https://x.com/intent/tweet` dengan teks skor dan verdict.

### Hall of Wrong

- Periode Today = hari UTC berjalan dengan minimal 5 call settled. This Week = Senin–Minggu UTC dengan minimal 25 call. All Time = sejak launch dengan minimal 100 call.
- Urutan: wrong rate menurun, lalu jumlah call settled menurun, lalu call pertama yang paling awal.
- Kolom Today: call, wrong rate, wrong streak, share pool, dan estimasi $FADE. Kolom This Week dan All Time: call, wrong rate, wrong streak, hari di top 10, dan $FADE yang sudah diterima.

### Impor callout pump.fun

- Holder menautkan profil dengan pesan tanda tangan yang sama seperti auth, ditambah kalimat persetujuan. Profil pump.fun terikat ke alamat wallet, jadi tidak perlu login ke pump.fun.
- Server menyimpan `pumpfun_linked_at`. Hanya callout yang dibuat setelah waktu itu yang diimpor.
- Sumber utama adalah endpoint callouts pump.fun yang tidak resmi. Path-nya dicek dari capture di repo [`BankkRoll/pumpfun-apis`](https://github.com/BankkRoll/pumpfun-apis) (capture 2026-06-17). Endpoint ini bisa berubah tanpa pemberitahuan, jadi akses dibungkus di satu modul dan dimonitor.
- Fallback: holder menempelkan link callout-nya, lalu server memverifikasi bahwa pemiliknya adalah wallet yang tertaut.
- Setiap callout menjadi call UP dengan `source = 'pumpfun'`. `mc_start` diambil dari sumber harga kita pada waktu callout, bukan dari angka yang tampil di pump.fun.
- Semua aturan di bagian Aturan permainan tetap berlaku.

### Distribusi airdrop harian

- Snapshot dijalankan pukul 00:00 UTC atas call yang settled pada hari UTC sebelumnya. Hasilnya ditulis ke `daily_results`.
- Top 10 menerima porsi 25/18/13/10/8/7/6/5/4/4 persen dari pool harian 5.000.000 $FADE.
- Pembayaran harus idempotent: kunci unik `(day, address)`, status `pending → sent → confirmed` atau `failed`, dan percobaan ulang hanya untuk yang `failed`.
- Ada mode dry-run, dan devnet dipakai sebelum mainnet. Private key dispenser hanya ada di env dan tidak pernah dicetak ke log.

### Feed dan crowd accuracy

- Fade Feed menampilkan call yang baru settled lewat Supabase Realtime pada tabel `calls`.
- Crowd accuracy = `right / (right + wrong)` dari semua call yang settled dalam 24 jam terakhir.
- Token yang di-blok tidak muncul di feed.

### Newsletter "The Daily Fade"

- `POST /api/newsletter` meneruskan email ke penyedia (Buttondown, Beehiiv, atau Mailchimp) dengan double opt-in.
- Pengiriman pukul 00:30 UTC berisi top 10 kemarin, token yang paling sering salah ditebak, dan crowd accuracy.

## Model data dan API

Tabel `calls` adalah sumber kebenaran tunggal. Leaderboard, Wrong Score, feed, dan distribusi semuanya dihitung dari tabel ini. Semua tabel memakai Row Level Security, dan penulisan hanya lewat service role di server.

### Tabel Supabase

| Tabel | Kolom utama | Catatan |
| --- | --- | --- |
| `wallets` | `address` (PK), `pumpfun_linked_at`, `created_at` | Dibuat saat auth pertama. |
| `auth_nonces` | `nonce` (PK), `address`, `purpose` (`login` / `link_pumpfun`), `expires_at`, `used_at` | Berlaku 10 menit, hanya sekali pakai. |
| `token_rules` | `mint` (PK), `symbol`, `allowed`, `blocked`, `block_reason` | Daftar token yang boleh di-call dan blocklist token tragedi. Dikelola admin. |
| `calls` | `id`, `address`, `mint`, `symbol`, `direction` (`up` / `down`), `confidence`, `thesis`, `source` (`desk` / `pumpfun`), `source_ref`, `created_at`, `expires_at`, `mc_start`, `liq_start`, `mc_end`, `change_pct`, `result`, `settled_at` | `result`: `open`, `right`, `wrong`, `void`, `excluded`, `disqualified`. Indeks pada `(result, expires_at)` dan `(address, created_at)`. Kunci unik `(source, source_ref)` untuk callout. |
| `daily_results` | `day`, `address`, `settled`, `wrong`, `right`, `wrong_rate`, `rank`, `share_pct`, `amount`, `payout_status`, `tx_hash`, `paid_at` | PK `(day, address)`. `payout_status`: `pending`, `sent`, `confirmed`, `failed`, `dry_run`. |

### Endpoint

| Method + path | Auth | Fungsi |
| --- | --- | --- |
| `POST /api/auth/nonce` | – | Membuat nonce untuk login atau penautan pump.fun. |
| `POST /api/auth/verify` | – | Memverifikasi tanda tangan dan menerbitkan sesi. |
| `POST /api/calls` | Sesi | Membuat call baru dengan validasi aturan. |
| `GET /api/calls?address=` | – | Daftar call satu wallet. |
| `GET /api/score?address=&period=` | – | Wrong Score, verdict, dan statistik. |
| `GET /api/leaderboard?period=today\|week\|all` | – | Hall of Wrong. |
| `GET /api/stats` | – | Pool, call settled hari ini, payout terakhir, crowd accuracy, countdown. |
| `POST /api/callouts/link` | Sesi + tanda tangan | Menautkan profil pump.fun dan mengisi `pumpfun_linked_at`. |
| `POST /api/callouts/manual` | Sesi | Impor satu callout dari link. |
| `POST /api/newsletter` | – | Signup ke penyedia email. Diberi rate limit per IP. |
| `POST /api/cron/settle` | `CRON_SECRET` | Setiap 5 menit. |
| `POST /api/cron/import-callouts` | `CRON_SECRET` | Setiap 15 menit. |
| `POST /api/cron/distribute` | `CRON_SECRET` | Setiap hari 00:05 UTC. Percobaan ulang pukul 00:35. |
| `POST /api/cron/newsletter` | `CRON_SECRET` | Setiap hari 00:30 UTC. |

Cron dijalankan dengan Vercel Cron, atau Supabase `pg_cron` kalau deploy tidak di Vercel. Semua route cron menolak request tanpa secret sebelum ada pekerjaan apa pun.

### Variabel env

`HELIUS_RPC_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_FADE_MINT`, `SOLANA_DISPENSER_PRIVATE_KEY`, `PRICE_API_KEY` (sumber MC/likuiditas), `CRON_SECRET`, `SESSION_SECRET`, `NEWSLETTER_API_KEY`, `PAYOUT_MODE` (`dry_run` / `devnet` / `mainnet`). Tidak ada nilai fallback hardcoded di kode.

## Aturan permainan dan anti-farming

Karena hadiahnya diberikan untuk prediksi yang salah, setiap celah untuk sengaja salah dengan murah akan dipakai orang. Semua aturan di bawah wajib dicek di server. Angka yang ditandai *(usulan)* belum diputuskan tim.

| Aturan | Nilai | Dicek di |
| --- | --- | --- |
| Minimum hold $FADE | 10.000 *(usulan)* | Submit call dan settlement |
| Batas call | 5 per wallet per hari UTC | Submit call |
| Satu call per token | 1 per token per 24 jam, termasuk callout impor | Submit call dan impor callout |
| Token yang boleh | Hanya `token_rules.allowed = true`. $FADE sendiri tidak boleh. | Submit call |
| Likuiditas minimum | $15K saat call *(usulan)*. Di bawah itu hasilnya `excluded`. | Submit call dan impor callout |
| Void | `\|change\| < 0,5%` *(usulan)* | Settlement |
| Minimum masuk ranking | 5 call (Today), 25 (Week), 100 (All Time) | Leaderboard dan distribusi |
| Callout dari tautan onward | Hanya `created_at >= pumpfun_linked_at` | Impor callout |
| Token tragedi | `token_rules.blocked = true`. Tidak dihitung dan tidak tampil di feed. | Submit, impor, feed |
| Sybil | Wallet yang didanai dari sumber yang sama dan call-nya selalu kompak dikeluarkan dari pool. Ditinjau manual sebelum payout pertama. | Distribusi |
| Hanya call milik sendiri | Tidak ada fitur untuk menilai call atau callout wallet lain. | Desain |

Blocklist token tragedi dikelola manual oleh tim, karena deteksi otomatis tidak bisa diandalkan.

## Frontend dan aset

Tampilan mengikuti landing FADEMAN di `fademan.zip`. Tugas Dev adalah memindahkan HTML statis itu ke komponen Next.js dan menyambungkannya ke API asli.

- **Section, sesuai urutan:** Hero, How it works, Call Desk, Fade your own callouts, Your Wrong Score, Hall of Wrong (dengan blok Next distribution), Fade Feed, House rules, The Desk (galeri maskot), The Daily Fade, Footer.
- **Palet:** felt `#0f2620`, panel `#132e26`, garis `#2b4a3f`, cream `#efe6d2`, muted `#a7b3a3`, brass `#c9a45c`, wrong `#e2604f`, right `#86d4a8`, ink `#10140f`. Simpan sebagai token Tailwind 4 di `globals.css`.
- **Font:** Gloock (judul), Hanken Grotesk (teks), dan JetBrains Mono (angka dan alamat), dimuat lewat `next/font/google`.
- **Maskot:** 10 file WebP (`classic`, `confident`, `analyst`, `crystal`, `hall`, `paper`, `waiting`, `rules`, `crab`, `rooster`) disimpan di `public/assets/mascot/` dan ditampilkan dengan `next/image`. Dua karakter belum ada gambarnya: Call Desk Fademan (headset) dan Lazy Broker.
- **Copy:** bahasa Inggris, persis seperti di landing. Tidak ada kata "Fable", "Anthropic", atau janji harga. Disclaimer di footer wajib tetap ada.
- **Data demo:** label `DEMO` / `EXAMPLE DATA` dihapus begitu section sudah membaca data asli. Section yang datanya belum ada menampilkan empty state, bukan data palsu.
- **Aksesibilitas:** fokus keyboard terlihat, `prefers-reduced-motion` dihormati (ticker, feed, kartu), dan alt text maskot dipertahankan.
- **Wallet:** tombol Connect memakai modal `@solana/wallet-adapter-react-ui`, distyle ulang dengan palet di atas.

## Milestone

Urutannya dimulai dari keamanan, lalu data, baru tampilan. Tanggal belum ditetapkan.

1. **Bersih-bersih dan keamanan.** Rotate key Helius, hapus semua fallback hardcoded, perbaiki auth dan status di route airdrop, hapus dependensi EVM dan 3D, serta hapus skrip dan `scratch/`.
2. **Auth dan model data.** Buat migrasi Supabase untuk lima tabel dengan RLS, endpoint nonce dan verify, sesi, dan wallet adapter.
3. **Call Desk dan settlement.** Buat `POST /api/calls` dengan semua validasi, integrasi sumber MC dan likuiditas, serta job settle.
4. **Skor dan ranking.** Buat `/api/score`, `/api/leaderboard` dengan tiga periode, `/api/stats`, dan feed realtime.
5. **Port frontend.** Pindahkan semua section dari `fademan.zip` ke komponen Next.js dan sambungkan ke API.
6. **Impor callout pump.fun.** Buat penautan profil, job impor, fallback link manual, dan monitoring endpoint.
7. **Distribusi.** Jalankan berurutan: `dry_run`, lalu devnet, lalu mainnet dengan jumlah kecil, baru jadwal penuh.
8. **Newsletter.** Sambungkan ke penyedia email dan siapkan template The Daily Fade.
9. **QA dan rilis.** Testing dengan checklist kualitas website 10 poin, revisi dan verifikasi final oleh Bimo (satu langkah gabungan), lalu launch.

## Pertanyaan terbuka

- [ ] **Ticker.** $FADE sudah dipakai beberapa token di Solana. Tetap pakai $FADE, atau ganti ke $FADEMAN / $WRONG?
- [ ] **Mint dan CA.** Token baru atau tetap memakai mint token lama? Metadata nama di pump.fun tidak bisa diganti, dan nasib holder token lama juga harus diputuskan.
- [ ] **Angka tokenomics.** Minimum hold 10.000, pool harian 5.000.000, porsi 25/18/…/4, likuiditas minimum $15K, dan void ±0,5% masih usulan.
- [ ] **Sumber MC dan likuiditas.** Pakai Solana Tracker (sudah ada key-nya di env lama), Birdeye, atau yang lain? Biaya dan rate limit perlu dicek, karena settle per call membutuhkan banyak request.
- [ ] **Daftar token yang boleh di-call.** Daftar manual, ambang otomatis (likuiditas + umur token), atau gabungan keduanya?
- [ ] **pump.fun.** Tetap memakai endpoint tidak resmi, atau ajukan akses atau kemitraan resmi?
- [ ] **Penyedia newsletter.** Buttondown, Beehiiv, atau Mailchimp?
- [ ] **Domain.** Apa domain FADEMAN, dan apakah domain lama dialihkan atau diturunkan?
- [ ] **Pemilik blocklist.** Siapa yang mengelola blocklist token tragedi dan meninjau sybil sebelum payout?
