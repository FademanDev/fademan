# P1 — Reservasi Alamat FADEMAN (Elysium 99901)

Status: **P1 RESERVED** (2026-12-02 UTC / 2026-12-03 WIB). Receipt T1 + T2 sukses, Verify P1 lulus. Diisi agent dari receipt RPC dan Verify P1 setelah operator mengirim tx hash. Status `P1 RESERVED` hanya ditulis setelah §2 dan §3 lengkap. Rencana: [`DEPLOYMENT_PLAN.md`](DEPLOYMENT_PLAN.md).

Semua nilai dibaca dari `https://rpc.elysium.kinetiq.xyz` setelah transaksi terkonfirmasi.

## 0. Status

| Komponen | Alamat | Status |
|---|---|---|
| FADEMAN Safe (2-of-3, v1.4.1) | `0x23d60cC8aEa75AAA87995d0d58129C39a2CD7946` | **DEPLOYED**, terverifikasi on-chain (proxy codehash `0xd7d4…fb4c`, singleton SafeL2 `0x29fc…C762`, VERSION 1.4.1, 3 owner, threshold 2, nonce 0, tanpa module/guard, fallback `0xfd07…Ec99`) |
| FademanDeployer (factory) | `0xd2f00F1fCC1C2d3671A8373CB5ccFf7F2b2dEfC0` | **DEPLOYED**, `used() == false`, nonce 1, `admin()` == Safe |
| FadeDistributor | `0x6c862caeF06cd1fdAf42Df300F9597F6CdC55F57` | **RESERVED — NOT DEPLOYED** (tanpa code, saldo 0) |
| $FADE | — | BELUM TERSEDIA |
| Aktivasi (`deploy()`) | — | MENUNGGU P2 |
| Aplikasi | — | TIDAK DIUBAH (`dry_run`) |
| Source Blockscout | — | MENUNGGU |

## 1. Akun

| Peran | Alamat | Nonce sebelum T1 | Code |
|---|---|---|---|
| Deployer `fademan-elysium-deployer` | `0x2380654dD03523b21BBbD6488d940DA0dF3072b0` | 0 | 0x |
| Owner 1 / 2 / 3 | `0xC052F15C30F21926C24B025Cb8167DCc25bAbC1E` / `0xb3C32CfA9716A94a4E6827900829a52D1bf473CC` / `0xd19275594BCB58AC83d98a17AC78Bb4845F68e9F` | 0 | 0x |

## 2. Transaksi

| Tx | Hash | Blok L2 | Waktu UTC | Gas × harga = HYPE | Status |
|---|---|---|---|---|---|
| T1 Safe | `0xceca2a31d930a60ed7852ce723d5c04a5e15d867aec9bce6fe7746248de3251c` | 15.652.331 | 2026-12-02 19:49:41 | 305.862 × 0,500000001 gwei = 0,000152931000305862 | 1 (success) |
| T2 Factory | `0x81e41067c447beb70e37684bb9269172f479c8f4e5cc992f3ae88f7b8a7bca95` | 15.656.039 | 2026-12-02 19:55:53 | 1.770.092 × 0,501550001 gwei = 0,000887789644370092 | 1 (success) |

Total biaya P1: **0,001040720644675954 HYPE**. Deployer sekarang nonce 2, sisa 0,003859279355324046 HYPE (cadangan eksekusi aktivasi P2). Pendanaan: 0,005 HYPE sempat masuk ke HyperEVM 999 (tx `0xbc50…748f`), lalu 0,0049 HYPE dipindah lewat Inbox Kinetiq `depositEth()` (tx HyperEVM `0xedc23b7a…a385`, tiba di Elysium ±15 detik, nonce Elysium tetap 0).

## 3. Verify P1

- [x] Safe: codehash proxy, singleton SafeL2 1.4.1, owner tepat = 3 alamat §1, threshold 2, tanpa module/guard (dicek agent setelah T1)
- [x] Factory: runtime == build ini, `admin()` == Safe, `used() == false`, nonce 1
- [x] `predictedDistributor()` == `CREATE(factory, 1)` dihitung independen (`cast compute-address`); tanpa code, saldo 0
- [x] `shasum -a 256 -c ../docs/deployment/elysium/SHA256SUMS` OK (dan `../SHA256SUMS` G2 OK)
- [x] Output `VerifyElysiumDeployer.s.sol` (daftar owner salah ditolak: `an EXPECTED_SAFE_OWNERS entry is not a Safe owner`):

```
Safe owners:      exactly EXPECTED_SAFE_OWNERS, threshold 2
--- FademanDeployer verification (read-only) ---
chainId:           99901
FademanDeployer:   0xd2f00F1fCC1C2d3671A8373CB5ccFf7F2b2dEfC0
admin (Safe):      0x23d60cC8aEa75AAA87995d0d58129C39a2CD7946
FadeDistributor:   0x6c862caeF06cd1fdAf42Df300F9597F6CdC55F57
Factory:         DEPLOYED (code == this build, used() == false, nonce 1)
FadeDistributor: RESERVED - NOT DEPLOYED (no code)
$FADE:           NOT CONFIGURED
Payouts:         NOT ACTIVE
```

> ⚠️ Jangan mengirim token atau HYPE ke `0x6c86…5F57` sebelum berstatus DEPLOYED (P2). Alamat ini juga tidak boleh dipasang di env aplikasi sebelum P2.

## 4. Verifikasi source

Perintah di DEPLOYMENT_PLAN §4.7.
