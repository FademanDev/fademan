# Rencana impor callout setelah migrasi ke Robinhood Chain

> **Status 2026-11-14 (edisi Robinhood Chain v2):** FADEMAN kembali ke Robinhood Chain. Semantik **Plan B** dipakai (beli wallet tertaut = call UP, `source = 'onchain'`, `link_onchain`, `MIN_BUY_USD`), tetapi penyedia datanya **bukan Mobula**: beli dibaca langsung dari **RPC chain** (`eth_getLogs` + receipt; `src/lib/callouts/{rpc,buys}.ts`, `CALLOUT_SOURCES=rpc`), gratis dan tanpa kunci di RPC publik (dicek 2026-11-14). Plan A (Axiom) tetap mati dan kodenya tidak dibawa. Acuan aktif: `ARCHITECTURE.md` §6.5 + ADR-23, `docs/DEPLOY-CHECKLIST.md` §5. Dokumen di bawah adalah riwayat.

> **Status akhir 2026-11-09:** Plan A (Axiom) berhenti di gerbang (Mac 200, server GitHub 425 dua kali). Bimo memutuskan kembali ke **Solana** (branch `solana-migration`). Di sana pump.fun juga ternyata memblokir klien non-browser (Cloudflare 403), sehingga sumber call otomatis = **transaksi beli wallet tertaut lewat Helius** (`src/lib/callouts/helius.ts` + `buys.ts`), pump.fun dorman. Dokumen ini disimpan sebagai riwayat; acuan aktif = `ARCHITECTURE.md` §6.5 dan `docs/DEPLOY-CHECKLIST.md` §4.

v0.2 · 2026-11-09 · Status: **Plan A dieksekusi 2026-11-09** (keputusan K1 likuiditas tetap $15K, K2 ikuti kolom "Dicek di" brief = allowlist tidak dicek saat impor, K5 section template; K3/K4/K6 default). Fondasi + migrasi `0005` + UI + alat spike + adapter Axiom (dari rekaman DevTools pemilik) selesai; menunggu gerbang `axiom-spike`. Tabel `import_cursors` di rencana ini tidak dibuat (dedup cukup lewat unique `source_ref`). Langkah rollout: `docs/DEPLOY-CHECKLIST.md` §3. Hasil cek 2026-11-09: Mobula menolak paket gratis ("API access is unavailable on the Free plan"), jadi Plan B butuh langganan. Dua rencana siap pakai untuk menggantikan fitur F6 "Impor callout pump.fun" yang dihapus 2026-11-06. Pemilik project memilih salah satu setelah launch, sesuai kebutuhan.

Cara memulai di sesi Claude Code: tulis **"eksekusi Plan A"** atau **"eksekusi Plan B"**. Mulai dari Fase 0 plan itu; jangan lompat ke kode sebelum Fase 0 lulus.

---

## 1. Latar belakang

- Brief asli (Nov 3, 2026): holder bisa mengimpor callout pump.fun miliknya sendiri; tiap callout menjadi call UP, dinilai T+24 jam. Sumbernya endpoint pump.fun tidak resmi, dibungkus satu modul dan dimonitor.
- 2026-11-06: chain pindah ke Robinhood Chain, F6 dihapus karena pump.fun hanya di Solana (PRD §F6, migrasi `0004`).
- 2026-11-09: klien (mas Bimo) menilai scope meleset. Ia menempel wallet caller Axiom ke Wallet Scan dan mendapat "0 found". Yang diharapkan: callout di luar FADEMAN ikut dinilai, mirip tab Callouts/Top callers Axiom.

**Temuan riset 2026-11-09** (tidak diulang di fase eksekusi kecuali disebut):

| Sumber | Status |
|---|---|
| pump.fun | Solana saja, wallet Solana. Tidak cocok setelah migrasi |
| Pons, hood.fun, launchpad Robinhood lain | Tidak ada fitur callout dan tidak ada API callout |
| Axiom | Punya callout Robinhood Chain (host `rh-api5.axiom.trade`, endpoint `callout-leaderboard`; host lain melayani `callouts-feed`). **Tidak ada API publik.** Tanpa login menjawab `{"error":"No auth cookies present"}` / `Session invalid`. Jawaban JSON, bukan tantangan Cloudflare (dari browser) |
| Sesi Axiom (dari cookie pemilik) | `auth-access-token` ±15 menit; `auth-refresh-token` ±6 bulan, kemungkinan besar **berotasi** tiap refresh; Cloudflare bot management aktif (`__cf_bm`, `cf_clearance` terikat browser/IP) |
| `AxiomTradeAPI-py` (ChipaDevTeam) | Tidak dipakai: Python, Solana saja, tanpa endpoint callout, login lewat Chrome otomatis yang menembus Cloudflare Turnstile |
| CabalSpy | Mendukung Robinhood Chain, tapi "calls" = call kurasi Discord mereka, bukan callout pengguna |
| Mobula | API resmi berkunci, `GET/POST /api/2/wallet/trades` (riwayat swap per wallet, batch), Robinhood Chain tercantum. Kode chain, kedalaman riwayat, harga, rate limit **belum diverifikasi** |
| Bitquery | GraphQL trade DEX Robinhood (Pons, Uniswap v4), realtime; riwayat berbayar; filter per trader belum dipastikan. Cadangan bila Mobula gagal |

## 2. Prinsip yang berlaku untuk kedua plan

1. **Sumber luar hanya memasok call.** Feed, Hall of Wrong, Wrong Score, dan airdrop tetap dihitung server dari tabel `calls`. Leaderboard Axiom tidak pernah dipakai. `mc_start` selalu dari adapter harga kita (DexScreener), bukan angka platform luar (brief F6).
2. **Hanya call milik sendiri, dari tautan onward** (brief): wallet harus sign in lalu menyetujui impor dengan tanda tangan; hanya callout/buy setelah `*_linked_at` yang diimpor. Kepemilikan terbukti karena alamat sumber = alamat yang sign in (EVM, lowercase).
3. **Semua aturan permainan tetap berlaku** pada call impor: hold ≥ `MIN_HOLD_FADE` saat impor dan saat settle, `MAX_CALLS_PER_DAY`, cooldown 24 jam per token, likuiditas minimum, blocklist, $FADE sendiri tidak boleh. `insert_call` sudah menegakkan batas harian dan cooldown secara atomik.
4. **Tidak ada dependency npm baru.** `fetch` + `node:crypto` cukup.
5. **Tidak ada URL/kunci hardcoded** (aturan keamanan 1): host Axiom, base URL Mobula, dan semua kunci lewat `src/lib/env.ts`.
6. **Tidak ada penembusan proteksi situs** (Cloudflare challenge, TLS impersonation, Chrome otomatis). Bila sumber hanya bisa diakses dengan cara itu, plan berhenti dan beralih.
7. **Saklar mati tanpa deploy kode:** env `CALLOUT_SOURCES` (daftar dipisah koma, kosong = impor mati). Cron impor menjadi no-op yang tetap mencatat `job_runs`.
8. Waktu UTC, log JSON tanpa secret, `errorText()` meredaksi token.

### Fondasi yang sudah ada di repo

- `calls.source` + `calls.source_ref` + unique `(source, source_ref)` dipertahankan di `0004` (komentar kolom: "Unused since 2026-11-06"). Dedup impor gratis.
- RPC `insert_call(p_source, p_source_ref, …)` sudah menerima sumber selain `desk`.
- Pola cron: `src/app/api/cron/*/route.ts` + `src/lib/cron-auth.ts` + `src/lib/jobs.ts` (`job_runs`) + `.github/workflows/cron.yml`.
- Settle (`src/lib/settle.ts`) tidak peduli sumber; cek hold ulang → `disqualified`.
- Template `../template-fademan/index.html` baris 380-430: section **"Fade your own callouts"** lengkap (langkah, pesan tanda tangan, tabel "Imported callouts", aturan). Bisa dihidupkan lagi dengan substitusi kata "pump.fun".

## 3. Keputusan yang harus ditutup sebelum Fase 1 (kedua plan)

| # | Pertanyaan | Usulan default |
|---|---|---|
| K1 | Ambang likuiditas (T3). Token callout Robinhood umumnya likuiditas < $15K → hampir semua call impor `excluded` | Turunkan, mis. $3K, minimal untuk call impor. Konstanta baru `MIN_LIQUIDITY_IMPORT_USD` di `rules.ts` dengan `TODO(decision): T3` |
| K2 | Allowlist untuk call impor (T5). `token_rules.allowed` manual akan menolak hampir semua | Call impor tidak memerlukan `allowed=true`; tetap tunduk pada `blocked`, likuiditas, dan "token terindeks DexScreener" |
| K3 | `created_at` call impor: waktu callout/buy atau waktu impor? DexScreener tidak punya MC historis | `created_at`/`expires_at` = waktu impor (MC terukur saat itu); waktu asli disimpan di kolom baru `source_created_at`. Selisih maks = interval cron (15 menit) |
| K4 | Callout/buy melebihi 5 per hari | Yang pertama diimpor menang; sisanya dilewati dan dicatat (`skipped_daily_limit`) |
| K5 | Copy UI section callout (pengecualian copy template) | Hidupkan section template "Fade your own callouts", ganti "pump.fun" → "Axiom" (Plan A) atau kalimat netral untuk Plan B. Perlu persetujuan pemilik seperti substitusi "Solana" → "Robinhood Chain" |
| K6 | Penilaian wallet orang lain (demo mas Bimo). Brief: di luar scope | Tetap di luar scope pada v1. Opsi lanjutan ada di Plan B Fase 5 |

Setiap keputusan yang diambil dicatat di `PRD.md` (F6 baru, T3/T5), `ARCHITECTURE.md`, `USER_FLOWS.md` §7, dan addendum brief.

---

## 4. Plan A: callout Axiom sebagai satu-satunya sumber

**Kapan dipilih:** klien ingin callout yang persis sama dengan Axiom (dengan teks), dan tim siap merawat satu sesi akun Axiom.

**Biaya operasional:** akun Axiom khusus (gratis), login ulang manual bila sesi putus (perkiraan paling lama ±6 bulan, bisa lebih cepat bila Axiom mencabut).

### Fase 0: spike (½-1 hari, tanpa kode produksi)

Gerbang: semua butir lulus, kalau tidak **Plan A berhenti** dan pindah ke Plan B.

1. Pemilik membuat **akun Axiom khusus FADEMAN**, tidak pernah diisi dana, tidak dipakai trading.
2. Dengan akun itu, pemilik merekam dari DevTools → Network (tanpa menyalin cookie ke chat):
   - host + path + query untuk feed callout **Robinhood Chain** (kemungkinan `rh-api*.axiom.trade/callouts-feed` atau serupa) dan endpoint callout per wallet bila ada;
   - contoh respons dengan data pribadi disensor: harus ada **ID callout, alamat wallet caller (0x), alamat kontrak token, chain, waktu callout**; opsional teks dan MC;
   - endpoint refresh token: apakah `auth-refresh-token` berganti tiap refresh (bandingkan nilai/tanggal sebelum dan sesudah 15+ menit).
3. Uji akses dari **server**, bukan browser: satu skrip sekali jalan di GitHub Actions (runner datacenter) yang memanggil feed dengan cookie akun khusus dari GitHub Secret. Lulus bila jawabannya JSON callout, bukan tantangan Cloudflare atau 403. Dilarang menambah teknik bypass.
4. Catat hasilnya (tanpa nilai token) di `docs/PROGRESS.md` dan perbarui tabel §1 dokumen ini.

### Fase 1: data dan env (½ hari)

Migrasi `supabase/migrations/0005_callout_import.sql` (diterapkan pemilik di SQL Editor, seperti `0004`):

- `calls_source_check`: `source in ('desk','axiom')`.
- `calls.source_created_at timestamptz null`.
- `wallets.axiom_linked_at timestamptz null`.
- `auth_nonces_purpose_check`: tambah `link_axiom`.
- Tabel `integration_sessions` (`provider` PK, `ciphertext`, `iv`, `tag`, `updated_at`, `lease_until`), RLS aktif tanpa policy (service role saja). Menyimpan refresh token Axiom terenkripsi AES-256-GCM.
- Tabel `import_cursors` (`provider` PK, `last_seen_at`, `last_ref`) untuk melanjutkan feed.

Env baru di `env.ts` (+ `.env.example`, `ARCHITECTURE.md` §env):

- `CALLOUT_SOURCES` (`""` | `axiom`).
- `AXIOM_API_BASE` (host Robinhood dari Fase 0, wajib bila `axiom` aktif, http(s) URL).
- `INTEGRATION_TOKEN_KEY` (32 byte hex, wajib bila `axiom` aktif; tidak pernah di-log).

Seed sesi: endpoint admin tidak dibuat. Pemilik menjalankan skrip lokal `scripts/seed-axiom-session.mjs` (Node murni + `node:crypto`, tanpa dependency) (membaca refresh token dari stdin, mengenkripsi dengan `INTEGRATION_TOKEN_KEY`, mencetak SQL `insert` untuk SQL Editor). Token mentah tidak pernah masuk repo, log, atau chat.

### Fase 2: modul sumber (1-2 hari)

- `src/lib/callouts/types.ts`: `ExternalCallout { source, ref, wallet, token, chainOk, postedAt, text? }`.
- `src/lib/callouts/map.ts` (**murni, wajib diuji**): respons Axiom → `ExternalCallout[]`; buang selain chain Robinhood, alamat tidak valid, dan yang sebelum `linked_at`.
- `src/lib/callouts/axiom.ts` (server-only): ambil sesi dari `integration_sessions` dengan **lease** (update `lease_until` atomik; proses lain melewati), refresh token akses, simpan refresh token baru **sebelum** memakai token akses, panggil feed, lepas lease. Kesalahan auth → `AxiomSessionError` (log `axiom.session_invalid`, tidak retry beruntun).
- `src/lib/callouts/import.ts`: untuk tiap callout → `getMarketCached(token)` → cek K1/K2/blocklist/$FADE → `holdsMinimum(wallet)` → `insert_call(p_source='axiom', p_source_ref=id, p_direction='up', p_confidence=CONFIDENCE_DEFAULT, p_thesis=teks dipotong 80, …)`. Konflik unique = sudah diimpor (abaikan). `daily_limit`/`token_cooldown` = lewati + hitung.

### Fase 3: API, cron, UI (1-2 hari)

- `POST /api/callouts/link` (sesi + tanda tangan EIP-191, nonce `purpose=link_axiom`): pesan dibangun ulang server, isi menurut template baris 399-400 dengan "pump.fun" → "Axiom". Mengisi `wallets.axiom_linked_at`. `DELETE` untuk berhenti (set null).
- `POST /api/cron/import-callouts`: `CRON_SECRET` dulu, lalu `job_runs`. Ringkasan: `fetched, imported, skipped_{below_hold,liquidity,blocked,daily_limit,cooldown,unlinked}`.
- `.github/workflows/cron.yml`: jadwal `*/15 * * * *` → job `import-callouts`.
- UI: hidupkan section "Fade your own callouts" dari template (setelah Call Desk, sesuai urutan brief asli), komponen `src/components/sections/Callouts.tsx`; tabel "Imported callouts" dari `GET /api/calls?address=` dengan filter baru `source=axiom` (belum ada; tambahkan di route + test). Fade Feed dan daftar call: lencana kecil "via Axiom". Pesan baru di `messages.ts` + `USER_FLOWS.md` §14.
- `/api/stats`: flag `calloutsDegraded` bila impor gagal > 1 jam (banner kecil "Callout import is delayed").

### Fase 4: uji dan dokumen (1 hari)

- Unit test: `map.ts`, aturan lewati, enkripsi round-trip, lease, validasi env baru, cron tanpa secret → 401.
- Uji lokal dengan fixture respons Axiom (dari Fase 0, disensor); tanpa jaringan.
- Smoke produksi: tautkan wallet uji, buat callout di Axiom dengan akun yang memegang $FADE, tunggu ≤15 menit, call muncul `open` dengan `source=axiom`; settle T+24 jam.
- Perbarui `PRD.md` (F6 baru), `ARCHITECTURE.md`, `USER_FLOWS.md`, `DESIGN_SYSTEM.md` (section), addendum brief, `CLAUDE.md`, `docs/DEPLOY-CHECKLIST.md`, `docs/PROGRESS.md`.
- `npm run lint`, `npx tsc --noEmit`, `npm run build`, `npm run test`.

### Operasi dan rollback

- Sesi putus: GitHub Actions merah + `job_runs` gagal + `calloutsDegraded`. Pemilik login ulang dengan akun khusus, jalankan skrip seed, tempel SQL. Tidak perlu redeploy.
- Matikan: `CALLOUT_SOURCES=""` + Redeploy. Call yang sudah diimpor tetap dinilai normal.
- Hapus total: hapus jadwal di `cron.yml`; data tetap konsisten.

### Risiko Plan A

| Risiko | Dampak | Mitigasi |
|---|---|---|
| Axiom mengubah endpoint/format | Impor berhenti | Satu modul, fixture test, `calloutsDegraded`, saklar env |
| Cloudflare memblokir IP server | Impor berhenti | Gerbang Fase 0; bila terjadi setelah launch → Plan B |
| Rotasi refresh token gagal di tengah | Sesi putus, login ulang manual | Lease, simpan token baru sebelum dipakai |
| Akun diblokir / ketentuan layanan | Impor berhenti, risiko reputasi | Akun khusus kosong dana; keputusan bisnis pemilik |
| Token sesi bocor | Akun Axiom diambil alih | Akun kosong dana, terenkripsi di DB, kunci di env, redaksi log |

**Perkiraan kasar:** 4-6 hari kerja setelah Fase 0 lulus.

---

## 5. Plan B: Mobula (transaksi beli on-chain) sebagai sumber utama, Axiom tambahan

**Kapan dipilih:** butuh sumber yang stabil dengan API resmi; callout Axiom diperlakukan sebagai bonus yang boleh mati tanpa mengganggu permainan.

**Biaya operasional:** langganan Mobula (harga dicek di Fase 0), tanpa perawatan sesi. Axiom opsional dengan biaya perawatan Plan A.

**Semantik:** setiap **pembelian** token di Robinhood Chain oleh wallet tertaut = call UP (`source='onchain'`, `source_ref = txHash:logIndex` atau id trade Mobula). Penjualan diabaikan. Nama sumber `onchain` (bukan `mobula`) supaya penyedia data bisa diganti (Bitquery) tanpa migrasi.

### Fase 0: spike Mobula (½ hari)

Gerbang: lulus, kalau tidak coba Bitquery dengan pertanyaan yang sama; keduanya gagal → Plan A.

1. Daftar kunci demo/gratis Mobula (pemilik).
2. Panggil `wallet/trades` untuk satu wallet Robinhood yang aktif (mis. wallet caller Axiom yang ditempel mas Bimo) dan pastikan:
   - pengenal chain Robinhood yang benar;
   - field: hash tx, token yang dibeli, arah (buy/sell), nilai USD, waktu;
   - jeda data (trade baru muncul dalam berapa menit);
   - batch POST: berapa wallet per request;
   - harga paket dan rate limit untuk polling `ceil(N_wallet / batch) × 96` request per hari (cron 15 menit).
3. Catat di `docs/PROGRESS.md` dan perbarui tabel §1.

### Keputusan tambahan Plan B (selain K1-K6)

| # | Pertanyaan | Usulan default |
|---|---|---|
| B1 | Ukuran beli minimum (anti-farming: beli $1 token sekarat agar "salah") | `MIN_BUY_USD` di `rules.ts`, mis. $25, `TODO(decision): T3` |
| B2 | Buy berulang token sama | Cooldown 24 jam per token (sudah ada) → hanya buy pertama |
| B3 | Prioritas bila Axiom juga aktif | Axiom diimpor dulu dalam satu run (punya teks); buy on-chain token yang sama dalam 24 jam otomatis tertolak cooldown → tidak dobel |
| B4 | Rute pembelian | Hitung semua swap beli yang terlihat penyedia (DEX, kurva Pons), kecuali beli $FADE dan token yang `blocked` |

### Fase 1: data dan env (½ hari)

Migrasi `0005_callout_import.sql`:

- `calls_source_check`: `source in ('desk','onchain','axiom')`.
- `calls.source_created_at`, `wallets.onchain_linked_at`, `wallets.axiom_linked_at`.
- `auth_nonces_purpose_check`: tambah `link_onchain`, `link_axiom`.
- `import_cursors` (per provider + wallet bila perlu); `integration_sessions` hanya bila Axiom diaktifkan.

Env: `CALLOUT_SOURCES` (`onchain`, `onchain,axiom`, atau kosong), `MOBULA_API_BASE`, `MOBULA_API_KEY`; variabel Axiom dari Plan A bila `axiom` aktif.

### Fase 2: modul sumber (1-2 hari)

- `src/lib/callouts/types.ts`, `map.ts` seperti Plan A, ditambah `mapMobulaTrades()` (**murni, diuji**): hanya buy, chain Robinhood, `usd >= MIN_BUY_USD`, setelah `onchain_linked_at`.
- `src/lib/callouts/mobula.ts` (server-only): batch wallet tertaut, paginasi sampai kursor, retry dengan backoff untuk 429/5xx.
- `src/lib/callouts/import.ts`: sama dengan Plan A, satu jalur untuk semua sumber, urutan sumber dari B3.
- `src/lib/callouts/axiom.ts`: dari Plan A, hanya dibangun bila Axiom diaktifkan. Bisa ditunda tanpa mengubah bagian lain.

### Fase 3: API, cron, UI (1-2 hari)

- `POST /api/callouts/link` dengan `{ source: "onchain" | "axiom" }`. Pesan tanda tangan untuk on-chain: "Count this wallet's buys on Robinhood Chain as UP calls on FADEMAN. Only buys after this signature count." (`[ASUMSI]` copy, perlu K5).
- `POST /api/cron/import-callouts`, jadwal `*/15`, ringkasan per sumber.
- UI: section yang sama dengan Plan A, judul dan langkah netral sumber; lencana "via buy" / "via Axiom" di feed dan daftar call; `calloutsDegraded` per sumber.

### Fase 4: uji dan dokumen (1 hari)

Seperti Plan A, ditambah: fixture respons Mobula, test `MIN_BUY_USD`, test dedup Axiom vs buy (B3), smoke produksi dengan beli kecil token likuid dari wallet uji yang memegang $FADE.

### Fase 5 (opsional, terpisah): skor publik untuk wallet mana pun

Menjawab demo mas Bimo (tempel wallet acak → langsung dinilai). Mengubah baris "di luar scope" brief, jadi butuh keputusan K6.

- `GET /api/score/preview?address=` menarik riwayat buy dari Mobula, menghitung skor **tampilan saja**, tidak menulis ke `calls`, tidak memengaruhi Hall of Wrong atau airdrop.
- Butuh harga historis di waktu beli dan T+24 jam. DexScreener tidak punya; pakai endpoint harga historis Mobula bila ada (verifikasi dulu). Tanpa itu fase ini tidak bisa dibuat.
- Cache per alamat (mis. 1 jam) + rate limit per IP, karena tiap tempelan memakan kuota berbayar.

### Operasi dan rollback

- Mobula down: `calloutsDegraded`, desk tetap jalan, buy yang terlewat diambil saat pulih (kursor), selama masih dalam batas jendela yang disepakati (usulan: maks 1 jam; lebih lama dilewati agar `mc_start` tidak menyimpang).
- Matikan sumber satu per satu lewat `CALLOUT_SOURCES` + Redeploy.
- Ganti penyedia (Bitquery): tulis `src/lib/callouts/bitquery.ts`, `source` tetap `onchain`.

### Risiko Plan B

| Risiko | Dampak | Mitigasi |
|---|---|---|
| Cakupan Robinhood di Mobula belum terverifikasi | Buy terlewat | Gerbang Fase 0; Bitquery cadangan |
| Biaya naik seiring jumlah wallet tertaut | Biaya bulanan | Batch, polling hanya wallet tertaut, batasi tautan aktif bila perlu |
| Farming beli kecil | Peringkat tercemar | `MIN_BUY_USD`, hold minimum, likuiditas, batas harian, review sybil sebelum payout |
| Semantik "buy = call" terasa beda dari callout | Ekspektasi klien | Axiom tambahan memberi callout bertek; copy section menjelaskan |

**Perkiraan kasar:** 4-6 hari kerja untuk Mobula saja; +2-3 hari bila Axiom tambahan diaktifkan; Fase 5 terpisah 2-3 hari setelah verifikasi harga historis.

---

## 6. Perbandingan singkat

| | Plan A (Axiom) | Plan B (Mobula + Axiom) |
|---|---|---|
| Rasa produk | Callout bertek persis Axiom | Setiap beli = call; callout Axiom bila aktif |
| Stabilitas | Rapuh: sesi akun, rotasi token, Cloudflare | Stabil: API key resmi |
| Biaya | Gratis, perawatan manual | Langganan Mobula |
| Ketentuan layanan | Endpoint privat | Resmi (Axiom tetap privat bila diaktifkan) |
| Ganti arah nanti | Mudah ke B: modul Axiom dipakai ulang | Mudah mematikan Axiom tanpa efek |

Kedua plan berbagi migrasi, `import.ts`, cron, endpoint link, dan section UI. Mengeksekusi Plan A lebih dulu tidak membuang pekerjaan bila nanti pindah ke Plan B.
