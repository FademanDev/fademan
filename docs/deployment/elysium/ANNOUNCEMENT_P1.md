# Pengumuman P1 Elysium (draf untuk Bimo)

> **Keputusan pemilik 2026-12-03: distributor TIDAK diaktifkan.** Payout mengikuti brief: dispenser EOA otomatis (`payout-rpc.ts`, ADR-3/ADR-15), urutan `dry_run` → testnet → mainnet pool kecil → jadwal penuh. Reservasi P1 Elysium tetap ada on-chain sebagai cadangan tanpa biaya lanjutan; jangan diumumkan sebagai janji aktivasi.

Status: **DRAF**, nilai dibaca dari chain setelah P1 RESERVED (2026-12-02 UTC). Diposting setelah dicek Bimo. Tanpa janji harga, tanpa `powered by`. Baris kedua = `SITE_DESCRIPTION` (`src/lib/brand.ts`).

---

```
FADEMAN is now live on Elysium Mainnet (Phase 1: address reservation).
An Elysium prediction arena where holders log their own 24h calls and the most wrong get the daily airdrop.

Our payout factory is deployed and governed by a 2-of-3 Safe multisig. The FadeDistributor address,
which will hold the daily airdrop pool for the 10 wrongest wallets, is locked in onchain and can be
checked by anyone. It will be deployed at exactly this address once $FADE launches.

Chain ID: 99901
Governance Safe Block: 15,652,331
Factory Deployment Block: 15,656,039

CORE INFRASTRUCTURE

FademanDeployer — one-time factory that reserves the distributor address; admin-only, single-use,
token fixed forever at activation
elysium.kinetiq.xyz/address/0xd2f00F1fCC1C2d3671A8373CB5ccFf7F2b2dEfC0
Deploy Tx · Block 15,656,039
elysium.kinetiq.xyz/transaction/0x81e41067c447beb70e37684bb9269172f479c8f4e5cc992f3ae88f7b8a7bca95

RESERVED ADDRESS (NOT YET DEPLOYED: do not send funds)

FadeDistributor — daily airdrop pool; pays each wallet at most once per day, under an onchain daily cap
(CREATE nonce 1 of the factory)
elysium.kinetiq.xyz/address/0x6c862caeF06cd1fdAf42Df300F9597F6CdC55F57

Verify the reservation onchain: predictedDistributor() on the factory.

GOVERNANCE & TRUST BOUNDARIES

FADEMAN Safe — 2-of-3 Safe v1.4.1 multisig; immutable factory admin and future distributor owner
elysium.kinetiq.xyz/address/0x23d60cC8aEa75AAA87995d0d58129C39a2CD7946
Creation Tx · Block 15,652,331
elysium.kinetiq.xyz/transaction/0xceca2a31d930a60ed7852ce723d5c04a5e15d867aec9bce6fe7746248de3251c

Activation — only the Safe (2 signatures) can activate the factory, once, with the official $FADE contract

CANONICAL / EXTERNAL DEPENDENCIES

Safe v1.4.1 SafeL2 singleton
elysium.kinetiq.xyz/address/0x29fcB43b46531BcA003ddC8FCB67FFE91900C762

Safe v1.4.1 ProxyFactory
elysium.kinetiq.xyz/address/0x4e1DCf7AD4e460CfD30791CCC4F9c8a4f820ec67
```

---

Catatan sebelum posting:
- Pola tautan explorer `/address/` dan `/transaction/` **[ASUMSI]**: halaman Blockscout Elysium berada di balik Vercel checkpoint dan belum dibuka di browser. Cek satu tautan sebelum posting.
- Sebaiknya source factory sudah Verified (DEPLOYMENT_PLAN §4.7).
