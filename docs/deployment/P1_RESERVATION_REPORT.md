# P1 — Reservasi Alamat FADEMAN (Robinhood Chain 4663)

> **Robinhood Chain 4663 (edisi lama).** Sejak 2026-12-03 aplikasi pindah ke Elysium (99901); dokumen deployment Elysium ada di [`elysium/`](elysium/). Alamat di bawah hanya berlaku di Robinhood Chain.

Tanggal: 2026-11-14 UTC (2026-11-15 WIB) · Toolchain: Foundry 1.8.3, solc 0.8.24 (`v0.8.24+commit.e11b9ed9`), cancun, optimizer 200 · Rencana: [`DEPLOYMENT_PLAN.md`](DEPLOYMENT_PLAN.md)

Semua nilai dibaca dari RPC publik mainnet (`https://rpc.mainnet.chain.robinhood.com`) setelah transaksi terkonfirmasi.

## 0. Status

| Komponen | Alamat | Status |
|---|---|---|
| FADEMAN Safe (2-of-3, v1.4.1) | `0xFfe8DD7bD7C52d211879104aef901ccEa5727B67` | **DEPLOYED**, terverifikasi on-chain |
| FademanDeployer (factory) | `0xf5E9a6445b5c9aB6051b57bdDB9e176785424668` | **DEPLOYED**, `used() == false`, nonce 1 |
| FadeDistributor | `0x8F1Af0f443e97024863c7aD4F52541F5D2faF46A` | **RESERVED — NOT DEPLOYED** (tanpa code) |
| $FADE | — | **BELUM TERSEDIA** |
| Aktivasi (`deploy()`) | — | **MENUNGGU P2** (setelah CA + G3 + G4) |
| Aplikasi | — | **TIDAK DIUBAH** (payout tetap jalur dispenser / `dry_run`) |
| Verifikasi source Blockscout | — | **MENUNGGU** (manual lewat UI, §4) |

> ⚠️ **Jangan mengirim token atau ETH ke `0x8F1A…F46A`** sebelum berstatus DEPLOYED (P2). Dana di sana terkunci selamanya. Alamat ini juga tidak boleh dipasang di env aplikasi sebelum P2.

## 1. Akun

| Peran | Alamat | Catatan |
|---|---|---|
| Deployer / executor | `0x116c36A6D923f7cC449951D17012C9DB2aF61C87` | keystore `fademan-mainnet-deployer`, wallet baru. Nonce 0 → Safe, nonce 1 → factory, sekarang nonce 2. Sisa saldo 0,000457820097064 ETH (cadangan eksekusi aktivasi). Tidak punya kuasa apa pun di Safe, factory, atau distributor |
| Owner Safe 1 | `0x58219991a9c4e7f7A05C5371B4A2AA508f37f1F2` | `fademan-mainnet-owner1`, EOA polos (code 0x), nonce 0 |
| Owner Safe 2 | `0xaB31Bb0Ac5b47a07F19972b9625B4758F73523B3` | `fademan-mainnet-owner2`, EOA polos, nonce 0 |
| Owner Safe 3 | `0x1283a74E03f9d9D6a4176638536F808d8c3fc99D` | `fademan-mainnet-owner3`, EOA polos, nonce 0 |

**Risiko yang diketahui (K2):** keempat keystore dibuat di laptop yang sama. Selama itu, Safe 2-of-3 tidak melindungi dari kompromi perangkat tersebut. P1 tidak memindahkan dana. Disarankan merotasi minimal 2 owner ke orang/perangkat lain atau hardware wallet **sebelum P2** (`swapOwner`, 2 tanda tangan).

## 2. Transaksi

| Tx | Hash | Blok L2 | Waktu UTC | Gas × harga = ETH | Status |
|---|---|---|---|---|---|
| T1 Safe | `0xe957e0e296eebc5c0d8153fd43097c55cd672c19817ff21312e0f94248c00dac` | 114.339.644 | 2026-11-14 17:52:04 | 305.847 × 0,020068 gwei = 0,000006137737596 | 1 (success) |
| T2 Factory | `0x5f6d695f46f824d7b62b2c373b06793e48565467b5c28e190ea00d61506084cc` | 114.345.331 | 2026-11-14 18:02:12 | 1.770.070 × 0,020362 gwei = 0,00003604216534 | 1 (success) |

Total biaya P1: **0,000042179902936 ETH**. Tidak ada transaksi lain dari deployer.

Detail:
- **T1:** dari deployer (nonce 0) ke SafeProxyFactory v1.4.1 `0x4e1DCf7AD4e460CfD30791CCC4F9c8a4f820ec67`, fungsi `createProxyWithNonce(SafeL2 0x29fc…C762, setup(owner1, owner2, owner3; threshold 2; fallback 0xfd07…Ec99), saltNonce 4663001)`. Hash blok `0x053c518c630690228bef2696479d88644e2879c8b3526578fc28d0e6ebcc6cc7`.
- **T2:** dari deployer (nonce 1, alamat dipin `EXPECTED_FACTORY_ADDRESS`), contract created `0xf5E9…4668`. Hash blok `0xd49ef2e274001be1d0937cd192c461bf7f1c841f21f10e35919f09b0949fbb44`. Event `FademanDeployerCreated(admin = 0xFfe8…7B67, predictedDistributor = 0x8F1A…F46A)`, topic0 `0x0c510df1…1b34b` (= `keccak256("FademanDeployerCreated(address,address)")`).

## 3. Bukti

**Output `VerifyFademanDeployer.s.sol` (mainnet, read-only, apa adanya):**
```
--- FademanDeployer verification (read-only) ---
chainId:           4663
FademanDeployer:   0xf5E9a6445b5c9aB6051b57bdDB9e176785424668
admin (Safe):      0xFfe8DD7bD7C52d211879104aef901ccEa5727B67
FadeDistributor:   0x8F1Af0f443e97024863c7aD4F52541F5D2faF46A
Factory:         DEPLOYED (code == this build, used() == false, nonce 1)
FadeDistributor: RESERVED - NOT DEPLOYED (no code)
$FADE:           NOT CONFIGURED
Payouts:         NOT ACTIVE
```
Script yang sama juga menjalankan `FademanSafe.check(Safe, 2, strict)` (tidak revert).

**Rumus alamat:**
- `cast compute-address 0x116c…1C87 --nonce 1` = `0xf5E9a6445b5c9aB6051b57bdDB9e176785424668` (factory);
- `cast compute-address 0xf5E9…4668 --nonce 1` = `0x8F1Af0f443e97024863c7aD4F52541F5D2faF46A` (distributor), sama dengan `predictedDistributor()` on-chain.

**Safe (dibaca langsung):**
- codehash `0xd7d408eb…fb4c` (proxy kanonik 1.4.1);
- slot 0 = SafeL2 `0x29fcB43b46531BcA003ddC8FCB67FFE91900C762`;
- `VERSION()` = `1.4.1`;
- `getOwners()` = owner1, owner2, owner3;
- `getThreshold()` = 2, `nonce()` = 0;
- module = `[]`, guard slot = 0, fallback handler = `0xfd0732Dc…Ec99`.

**Factory (dibaca langsung):**
- `admin()` = Safe, `used()` = false, `predictedDistributor()` = `0x8F1A…F46A`;
- `FADE_TEST_TOKEN()` = `0x30526E94…3B9C` (ditolak di `deploy()` lewat konstanta; `deniedToken(...)` bernilai false karena denylist tambahan sengaja kosong);
- runtime codehash `0x5ed7e9203219767dbb0dab6f2940063120f951fd40e6f4098b84a05024aa83e0`, 7.886 byte.

**Sidik source:** [`SHA256SUMS`](SHA256SUMS), baseline G2. `shasum -a 256 -c` lulus tepat sebelum T2. Keccak initcode lokal: `FademanDeployer` `0xe8f9dc4f…5ae6`, `FadeDistributor` `0x4561c49e…b887`.

**Gladi sebelum broadcast:**
- `script/fork-rehearsal.sh` lulus (alur penuh termasuk aktivasi dan payout);
- gladi T1 → T2 → Verify dengan alamat asli di fork lokal menghasilkan ketiga alamat yang sama dengan hasil on-chain.

## 4. Verifikasi explorer (MANUAL, pemilik)

API Blockscout diblokir Cloudflare untuk akses otomatis, jadi verifikasi lewat UI:

1. Buka `https://robinhoodchain.blockscout.com/address/0xf5E9a6445b5c9aB6051b57bdDB9e176785424668?tab=contract`, lalu *Verify & Publish*.
2. Pilih **Solidity (Standard JSON input)**, compiler **`v0.8.24+commit.e11b9ed9`**.
3. File: [`FademanDeployer.standard-input.json`](FademanDeployer.standard-input.json) (optimizer 200, evm cancun). Contract name: `src/FademanDeployer.sol:FademanDeployer`.
4. Constructor args (ABI-encoded, tanpa `0x`):
   ```
   000000000000000000000000ffe8dd7bd7c52d211879104aef901ccea5727b6700000000000000000000000000000000000000000000000000000000000000400000000000000000000000000000000000000000000000000000000000000000
   ```
   Artinya `admin` = Safe, `deniedTokens` = `[]`.

Safe tidak perlu diverifikasi (proxy kanonik; Blockscout biasanya mengenalinya sebagai Safe). Status: **MENUNGGU**.

## 5. Langkah berikutnya / prasyarat P2

- [ ] Verifikasi source factory di Blockscout (§4) [MANUAL].
- [ ] Umumkan alamat dengan label RESERVED (`ANNOUNCEMENT_P1.md`) setelah dicek Bimo (K9).
- [ ] Rotasi owner ke orang/perangkat lain bila memungkinkan (K2), sebelum P2.
- [ ] Rehearsal testnet 46630 + kode Phase J (payout lewat distributor), sebelum P2 (K6).
- [ ] CA $FADE datang, lalu `TOKEN_VALIDATION.md` (G3), aktivasi lewat Safe (G4), dan Verify P2.
- [ ] Jaga akses Safe: cek `cast wallet address --account fademan-mainnet-ownerN` berkala.
