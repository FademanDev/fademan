# Rencana daftar token otomatis untuk Call Desk (T5)

> **Edisi Robinhood Chain v2 (2026-11-14):** job yang sama kini berjalan di chain `robinhood`. Kandidat `dexscreener` = pair `chainId = "robinhood"` dari tema tren (saringan "asal pump.fun" tidak ada padanannya dan dihapus; alamat dijadikan huruf kecil); `activity` tetap; Jupiter tidak relevan. Kolom `token_rules.managed/liq_usd/pair_created_at/checked_at` dibuat oleh `0005_robinhood_v2.sql`. Saham tokenisasi dijaga lewat daftar blokir manual `supabase/ops/block_stock_tokens.sql` (keputusan pemilik). `TOKEN_LIST_SOURCES` wajib `CHAIN_ID=4663`. Uji langsung 2026-11-14: 10 tema → 12 token lolos (tanpa saham). **[TERBUKA]** daftar lebih pendek dari target 30; token tiruan (mis. `USDG` palsu) bisa masuk lewat `activity`. Isi di bawah adalah rencana edisi Solana (riwayat); rincian teknis terkini di `ARCHITECTURE.md` §6.8.

v0.5 · 2026-11-10 · Status: **DIEKSEKUSI di kode 2026-11-10** (Fase 0 + §5; Jupiter tidak dibangun, `TOKEN_LIST_SOURCES=jupiter` ditolak env). Belum: migrasi `0005` diterapkan pemilik, env + Run workflow di staging (§8 langkah 2-3), konfirmasi T5 ke Bimo (D7). Rincian teknis: `ARCHITECTURE.md` §6.8. Fase 0: `fetch` Node diterima (200); 80 kandidat pump.fun dari 10 tema → 48 lolos likuiditas + umur → 30 teratas. Sebelumnya: v0.4 · DRAFT. v0.4 (keputusan pemilik): kandidat utama **DexScreener trending metas, hanya token asal pump.fun** (daftar paling mirip pump.fun); Jupiter **opsional** (daftarnya campuran stablecoin/saham/LST/meme); aktivitas FADEMAN tambahan. Menggantikan v0.3 (Jupiter utama). Pemilik minta dicoba ("boleh deh itu dicoba"); keputusan akhir T5 tetap perlu disampaikan ke Bimo. Cara memulai di sesi Claude Code: **"eksekusi plan daftar token otomatis"**, mulai dari Fase 0.

---

## 1. Latar belakang

- Brief: `token_rules` = *"Daftar token yang boleh di-call dan blocklist token tragedi. Dikelola admin."*; aturan R4 *"Hanya `token_rules.allowed = true`"* saat submit call; blocklist *"dikelola manual oleh tim, karena deteksi otomatis tidak bisa diandalkan"*. Pertanyaan terbuka **T5**: *"Daftar manual, ambang otomatis (likuiditas + umur token), atau gabungan keduanya?"*
- Sekarang (edisi Solana, 2026-11-09): daftar diisi manual lewat SQL Editor. Impor transaksi beli **tidak** memakai daftar ini (hanya likuiditas, blocklist, ≥ $5).
- Rencana ini menjawab T5 dengan **gabungan**: daftar diisi otomatis dari ambang, admin tetap bisa menambah manual, dan blocklist tetap manual dan selalu menang.

## 2. Cara kerja

Cron harian (jadwal usulan **00:10 UTC**, setelah `distribute` 00:05) lewat GitHub Actions memanggil `POST /api/cron/refresh-tokens` (dengan `CRON_SECRET`). Server Vercel:

1. **Kandidat:** DexScreener `GET /metas/trending/v1` → tiap tema `GET /metas/meta/v1/{slug}` → pair `chainId = "solana"` yang **berasal dari pump.fun** (mint berakhiran `pump`, atau `dexId` `pumpfun`/`pumpswap`). Ditambah mint dari aktivitas FADEMAN. (Jupiter hanya bila diaktifkan, §3.)
2. **Data pasar:** DexScreener `GET /tokens/v1/solana/{mint1,mint2,…}` (maks 30 mint per request, tanpa key) → likuiditas, market cap, simbol, `pairCreatedAt` per pair; ambil pair terdalam per mint (pola `parseDexScreenerPairs`).
3. **Saring (fungsi murni `selectAutoTokens`, diuji):**
   - likuiditas ≥ `AUTO_TOKEN_MIN_LIQUIDITY_USD` (usulan **$15.000**, sama dengan R5);
   - umur pair tertua ≥ `AUTO_TOKEN_MIN_AGE_HOURS` (usulan **24 jam**, anti token baru/rug);
   - `pairCreatedAt` kosong → cek ulang lewat `token-pairs`; tetap tidak diketahui → dilewati;
   - asal pump.fun (aturan di atas) untuk kandidat DexScreener [keputusan pemilik 2026-11-10];
   - (hanya bila Jupiter diaktifkan) `organicScoreLabel` ≥ `medium` dan tag non-meme dibuang [ASUMSI];
   - bukan $FADE, bukan quote mint (SOL/USDC/USDT), **tidak** ada di blocklist;
   - maksimal `AUTO_TOKEN_MAX` (usulan **30**) teratas menurut likuiditas, agar dropdown Call Desk tetap terbaca.
4. **Tulis `token_rules`:**
   - lolos → upsert `allowed = true`, `managed = 'auto'`, simbol, `checked_at`;
   - token `auto` yang hari ini tidak lolos → `allowed = false` (call yang sudah dibuat tetap di-settle normal);
   - baris `managed = 'manual'` **tidak pernah** diubah otomatis; baris `blocked = true` **tidak pernah** di-`allowed` otomatis.
5. Ringkasan run (`candidates`, `allowed`, `removed`, `skipped_*`) ke `job_runs`.

Run manual kapan saja: Actions → cron → Run workflow → `refresh-tokens`.

## 3. Sumber kandidat (keputusan pemilik 2026-11-10, v0.4)

Data langsung 2026-11-10 (10 tema tren teratas): **140** token Solana unik → **81** asal pump.fun (mint `…pump` atau di PumpSwap) → **46** dengan likuiditas ≥ $15.000 (contoh: Fartcoin, GOAT, ACT, Bert, Buttcoin, USDUC). `dexId` Solana di tema tren: raydium 67, pumpswap 62, meteora 5, lain-lain sedikit. Daftar Jupiter `toporganicscore` berisi campuran stablecoin, saham tokenisasi (NVDAx/SPYx), LST, aset wrapped, dan memecoin (hanya 11 bertag `meme` hari itu), sehingga tidak dipakai sebagai utama.

| Posisi | Sumber | Isi | Catatan |
|---|---|---|---|
| **1. Utama** | **DexScreener trending metas, asal pump.fun** | `metas/trending/v1` → `metas/meta/v1/{slug}` → pair Solana dengan mint `…pump` atau `dexId` `pumpfun`/`pumpswap` | Gratis, tanpa key, layanan yang sudah dipakai FADEMAN. Tanpa organic score; `pairCreatedAt` kadang kosong; endpoint tidak dijelaskan rinci (parser defensif) |
| 2. Tambahan | Aktivitas FADEMAN | Mint yang dibeli/di-call pemain 7 hari terakhir (tanpa syarat asal pump.fun) | Gratis; kosong sebelum ada pemain |
| Opsional | Jupiter Tokens API v2 | `toporganicscore/24h` + `organicScoreLabel`, buang tag stable/lst/stocks/rwa/major | Butuh API key; hanya bila ingin organic score |
| Tidak dipakai | DexScreener boosts/profiles | Iklan berbayar / token baru | Banyak scam / gagal syarat umur |

Runtime: bila sumber utama gagal pada satu run (API down, bentuk data berubah), run itu gagal dan tercatat di `job_runs`; daftar kemarin tetap berlaku (tidak ada token yang dicabut karena sumber error).

## 4. Fase 0 (sebelum kode, tanpa langkah pemilik)

1. Simpan contoh respons publik `metas/trending/v1` dan dua `metas/meta/v1/{slug}` sebagai fixture test (sudah terbukti bisa diambil dengan `curl`; klien Python bawaan ditolak 403, jadi adapter memakai `fetch` dengan header standar, tanpa menyamar).
2. Ukur ulang jumlah token yang lolos ambang usulan (D2-D4); data 2026-11-10: 46 kandidat ≥ $15K sebelum syarat umur.
3. Jupiter tidak perlu dicek kecuali pemilik ingin organic score.

## 5. Perubahan kode (setelah Fase 0)

- **Migrasi `0005_auto_token_list.sql`** (project Supabase Solana): `token_rules` + kolom `managed text not null default 'manual' check (managed in ('manual','auto'))`, `liq_usd numeric`, `pair_created_at timestamptz`, `checked_at timestamptz`. Baris lama otomatis `manual`.
- **`src/lib/rules.ts`:** `AUTO_TOKEN_MIN_LIQUIDITY_USD = 15_000`, `AUTO_TOKEN_MIN_AGE_HOURS = 24`, `AUTO_TOKEN_MAX = 30` (semua `TODO(decision): T5`).
- **Env (`env.ts`, `.env.example`):** `TOKEN_LIST_SOURCES` (`""` = mati; default yang disarankan `dexscreener,activity`; `jupiter` opsional); `JUPITER_API_BASE` + `JUPITER_API_KEY` (rahasia) wajib hanya bila `jupiter`.
- **`src/lib/tokens/`:** `select.ts` (murni, diuji: ambang, blocklist, manual tidak disentuh, batas jumlah, urutan), `dexscreener-metas.ts` (adapter + parser murni trending metas/meta per slug, fungsi murni `isPumpfunOrigin(mint, dexId)`, fixture test), `activity.ts` (kandidat dari `calls`), `refresh.ts` (orkestrasi server). `jupiter.ts` hanya bila diminta.
- **`src/lib/price/dexscreener.ts`:** fungsi batch `getMarkets(mints[])` + `pairCreatedAt` (parser murni diperluas, diuji).
- **Route** `src/app/api/cron/refresh-tokens/route.ts` (pola `settle`: `requireCron` baris pertama, `startJob`/`finishJob`).
- **`.github/workflows/cron.yml`:** jadwal `10 0 * * *` → `refresh-tokens`, opsi manual.
- **UI:** tidak berubah (Call Desk sudah membaca `/api/tokens`). Opsional: urutan dropdown menurut likuiditas.

## 6. Keputusan yang dibutuhkan

| # | Pertanyaan | Usulan |
|---|---|---|
| D1 | Sumber kandidat | **Diputuskan (v0.4):** DexScreener trending metas, hanya asal pump.fun; + aktivitas FADEMAN; Jupiter opsional |
| D2 | Likuiditas minimum | $15.000 (sama R5) |
| D3 | Umur minimum pair | 24 jam |
| D4 | Jumlah maksimum di Call Desk | 30 |
| D5 | Jadwal | Harian 00:10 UTC (07:10 WIB) |
| D6 | Organic score minimum (hanya bila Jupiter diaktifkan) | `medium` |
| D7 | Konfirmasi Bimo untuk T5 = gabungan | Wajib sebelum launch |

## 7. Risiko

| Risiko | Mitigasi |
|---|---|
| Token tragedi/scam masuk otomatis sebelum diblokir (brief: deteksi otomatis tidak bisa diandalkan) | Ambang umur + likuiditas (+ organic score bila Jupiter); blocklist manual selalu menang; admin cek daftar harian (`select * from token_rules where managed='auto' and allowed`) |
| Endpoint metas DexScreener tidak didokumentasikan rinci / berubah | Parser defensif, bentuk tak dikenal = run gagal (bukan daftar kosong diam-diam), `job_runs` merah, sumber B tetap jalan |
| Daftar berubah setiap hari, pemain bingung | Batas 30, urut likuiditas; call lama tetap di-settle |
| Sumber berubah/berbayar | Adapter terpisah per sumber, `TOKEN_LIST_SOURCES` bisa diubah/dimatikan tanpa deploy kode; daftar manual tetap jalan |
| Kuota DexScreener | Batch 30 mint per request, ±2-4 request/hari |

## 8. Verifikasi

1. `npm run lint`, `npx tsc --noEmit`, `npm run build`, `npm run test` (test baru `select`, parser Jupiter, batch DexScreener).
2. Migrasi `0005_auto_token_list.sql` dijalankan pemilik di SQL Editor (preflight/verify di header).
3. Staging `thefademan.lol`: isi env, Run workflow `refresh-tokens` → `job_runs` hijau, `select managed, count(*) from token_rules group by managed` menunjukkan baris `auto`, dropdown Call Desk berisi token baru; blokir satu token → run lagi → token itu tidak kembali.

## 9. Perkiraan

Fase 0 ±15 menit (tanpa langkah pemilik). Lalu sekitar 4-5 jam kerja (adapter DexScreener metas + saringan asal pump.fun, fungsi murni + test, route, migrasi, dokumen). Adapter Jupiter belakangan bila diminta: ±1-2 jam.

Sumber: [DexScreener API reference](https://docs.dexscreener.com/api/reference), [Jupiter Token API](https://developers.jup.ag/docs/tokens), [Jupiter Tokens v2 category](https://developers.jup.ag/docs/api-reference/tokens/category), [Organic Score](https://developers.jup.ag/blog/what-is-organic-score).
