# Runbook aktivasi setelah CA $FADE (P2, Elysium 99901)

> **Keputusan pemilik 2026-12-03: distributor TIDAK diaktifkan.** Payout mengikuti brief: dispenser EOA otomatis (`payout-rpc.ts`, ADR-3/ADR-15), urutan `dry_run` → testnet → mainnet pool kecil → jadwal penuh. Reservasi P1 Elysium tetap ada on-chain sebagai cadangan tanpa biaya lanjutan; jangan diumumkan sebagai janji aktivasi.

Disiapkan 2026-12-03, **belum dijalankan**. Prasyarat: P1 RESERVED ([`P1_RESERVATION_REPORT.md`](P1_RESERVATION_REPORT.md)), CA $FADE resmi dari PM, owner Safe sudah dirotasi bila K2 masih terbuka.

> Deploy distributor **tidak** mengalihkan payout aplikasi. Aplikasi membayar lewat `src/lib/chain/payout-rpc.ts` (transfer ERC-20 dari dispenser) sampai Phase J. Selama itu `PAYOUT_MODE=dry_run`. Jangan pernah menjalankan payout dispenser dan payout distributor untuk hari yang sama: hanya satu jalur yang membayar setiap hasil harian.

## 1. Validasi CA (G3, agent read-only + [MANUAL])

| Cek | Cara |
|---|---|
| L1 Keberadaan | `cast code <CA> --rpc-url https://rpc.elysium.kinetiq.xyz` ≠ `0x`; `cast chain-id` = 99901 |
| L2 Identitas | `name()`/`symbol()` cocok dengan pengumuman resmi PM (X/website) **[MANUAL]** |
| L3 Decimals/supply | `decimals()`, `totalSupply()` sesuai rencana launch |
| L4 Sifat | tanpa owner/mint/pause/blacklist/fee transfer; bukan proxy (`cast storage <CA> 0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc` = 0). Fungsi tambahan → baca source terverifikasi |
| L5 Denylist | bukan WHYPE/USDC/KNTQ kanonik dan bukan token di `block_elysium_tokens.sql` |
| L6 Kompatibilitas | fork test dengan CA asli (langkah 2): masuk pool tepat, `payout` tepat (tanpa fee-on-transfer) |
| L7 Source | Blockscout `https://elysium.kinetiq.xyz/explorer` → token → Contract **[MANUAL]** |
| L8 Tx launch | creator/launcher, blok launch dari event `Transfer` pertama |

Gagal salah satu → berhenti, laporkan, jangan aktivasi.

## 2. Simulasi di fork terbaru dengan CA asli (agent)

```bash
cd contracts
anvil --fork-url https://rpc.elysium.kinetiq.xyz --port 8549 &        # blok terbaru
FACTORY_ADDRESS=<factory> EXPECTED_ADMIN_SAFE=<Safe> FADE_TOKEN_ADDRESS=<CA> \
FADE_EXPECTED_DECIMALS=<d> FADE_EXPECTED_SYMBOL=<sym> OPERATOR_ADDRESS=<operator EOA> \
DAILY_CAP_TOKENS=<n> PER_RECIPIENT_CAP_TOKENS=<n> EXPECTED_CHAIN_ID=99901 \
  forge script script/elysium/ActivateElysium.s.sol --rpc-url http://127.0.0.1:8549
```

**Hasil:** `Simulation as the Safe: OK (state rolled back).`, plus `safeTxHash` dan calldata. Cap mengikuti `src/lib/rules.ts`/keputusan pool (K-caps), bukan angka baru.

## 3. Tanda tangan Safe (2 owner) lalu broadcast (operator)

Langkah 2 diulang terhadap RPC asli (tanpa `--broadcast`) untuk mendapat `safeTxHash` final. Tiap owner menandatangani di mesinnya sendiri:

```bash
cast wallet sign --no-hash <safeTxHash> --account fademan-elysium-owner1
cast wallet sign --no-hash <safeTxHash> --account fademan-elysium-owner2     # atau --ledger
```

Executor (deployer, punya sisa HYPE):

```bash
SAFE_SIGNATURES=<sig1>,<sig2> SAFE_NONCE=<nonce dari langkah 2> <env langkah 2 yang sama> \
  forge script script/elysium/ActivateElysium.s.sol --rpc-url https://rpc.elysium.kinetiq.xyz --sender $DEP     # dry run
SAFE_SIGNATURES=<sig1>,<sig2> SAFE_NONCE=<nonce> <env yang sama> ALLOW_MAINNET_BROADCAST=1 \
  forge script script/elysium/ActivateElysium.s.sol --rpc-url https://rpc.elysium.kinetiq.xyz \
  --account fademan-elysium-deployer --sender $DEP --broadcast --slow
```

Estimasi gas: satu `execTransaction` yang membuat distributor, ±1,5-2 jt gas × 0,5 gwei ≈ **0,001 HYPE**.

**Hasil:** `signed by owner: …` dua kali, `Activation submitted. Confirm it on the explorer, then run VerifyElysiumDeployer.s.sol -- not final before that.`

## 4. Verify P2 (agent, read-only)

```bash
FACTORY_ADDRESS=<factory> EXPECTED_ADMIN_SAFE=<Safe> EXPECTED_DISTRIBUTOR=<distributor> FADE_TOKEN_ADDRESS=<CA> \
EXPECTED_SAFE_OWNERS=<o1>,<o2>,<o3> EXPECTED_CHAIN_ID=99901 \
  forge script script/elysium/VerifyElysiumDeployer.s.sol --rpc-url https://rpc.elysium.kinetiq.xyz
```

**Hasil:** `Factory: DEPLOYED, USED`, `FadeDistributor: DEPLOYED (code == this build)`, token/operator/caps sesuai, `paused: false`. Baru setelah ini pool boleh diisi (kecil dulu).

## 5. Aplikasi setelah CA (terpisah dari P2)

1. Vercel: `NEXT_PUBLIC_FADE_TOKEN=<CA>` (huruf kecil), Redeploy. Call Desk dan tautan wallet terbuka (`desk_closed` hilang). `PAYOUT_MODE` tetap `dry_run`.
2. Phase J (kode): `payout-rpc.ts` memanggil `FadeDistributor.payout`, env `DISTRIBUTOR_ADDRESS`, preflight `operator()`/`paused()`; rincian di [`../DEPLOYMENT_PLAN.md`](../DEPLOYMENT_PLAN.md) §6. Uji di fork (testnet tidak punya Safe), lalu staging `dry_run`.
3. Go/no-go payout (G5): pool kecil, satu hari, cek `daily_results` = `confirmed` dengan tx hash nyata; baru pool penuh.
