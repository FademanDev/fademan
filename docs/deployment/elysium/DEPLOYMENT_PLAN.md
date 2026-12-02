# FADEMAN — Rencana deployment on-chain, edisi Elysium (Kinetiq, 99901)

Dibuat 2026-12-03 · Status: **P1 BELUM DI-BROADCAST** · Rencana edisi Robinhood (kontrak, K0-K13, peran, risiko) tetap acuan: [`../DEPLOYMENT_PLAN.md`](../DEPLOYMENT_PLAN.md). Dokumen ini hanya mencatat yang **berbeda** di Elysium dan perintah operator.

## 0. Ringkasan

- Kontrak **tidak berubah**: `contracts/src/*` dan `script/FademanSafe.sol` identik dengan baseline G2 Robinhood (`../SHA256SUMS` tetap lulus; keccak initcode sama, lihat [`SHA256SUMS`](SHA256SUMS)).
- Script baru terpisah di `contracts/script/elysium/` (chain 99901/99801, keystore `fademan-elysium-*`). Script Robinhood beku, tidak disentuh.
- Alur sama: **P1** (sebelum CA) = T1 Safe 2-of-3 + T2 factory `FademanDeployer`; alamat `FadeDistributor` = `CREATE(factory, 1)` berstatus RESERVED. **P2** (setelah CA) = aktivasi lewat Safe, lihat [`ACTIVATION_RUNBOOK.md`](ACTIVATION_RUNBOOK.md).
- Deploy distributor **tidak** mengalihkan payout aplikasi. Aplikasi tetap `PAYOUT_MODE=dry_run` sampai Phase J (integrasi `payout-rpc.ts` → `FadeDistributor.payout`) lolos staging. Hanya satu jalur yang boleh membayar per hari.

## 1. Fakta chain (dibaca read-only 2026-12-03)

| Hal | Nilai |
|---|---|
| Mainnet | Elysium, chain ID **99901**, gas **HYPE** (18 desimal), Arbitrum Orbit (nitro), settle ke HyperEVM |
| RPC publik | `https://rpc.elysium.kinetiq.xyz`, cadangan `https://rpc-elysium-mainnet.t.conduit.xyz` |
| Testnet | chain ID **99801**, RPC `https://testnet-rpc.elysium.kinetiq.xyz`, gas 0,1 gwei |
| Explorer | mainnet Blockscout `https://elysium.kinetiq.xyz/explorer` (alamat `/address/<a>`, tx `/transaction/<hash>` **[ASUMSI]**, halaman di balik Vercel checkpoint); API `https://elysium.kinetiq.xyz/api`. Testnet `https://explorer-elysium-testnet.t.conduit.xyz` |
| Gas | ±0,44-0,50 gwei; blok ±0,1 s. Komponen biaya L1 sangat kecil (10 KB calldata: 183.213 gas vs 181.000 tanpa L1) |
| EVM | PUSH0 dan TSTORE jalan (build `cancun` aman) |
| Safe v1.4.1 di 99901 | SafeL2 `0x29fcB43b46531BcA003ddC8FCB67FFE91900C762`, ProxyFactory `0x4e1DCf7AD4e460CfD30791CCC4F9c8a4f820ec67`, fallback `0xfd0732Dc9E303f09fCEf3a7388Ad10A83459Ec99`; **codehash identik** dengan konstanta `FademanSafe.sol` |
| Safe di 99801 | **tidak ada** (code kosong) |
| Multicall3 | `0xcA11bde05977b3631167028862bE2a173976CA11` ada di 99901 |

## 2. Testnet dan fork

- **Testnet dilewati.** Penyebab: infrastruktur Safe v1.4.1 tidak ada di 99801, sehingga T1/aktivasi tidak bisa direhearsal di sana tanpa men-deploy Safe sendiri (codehash berbeda dari mainnet, jadi bukan bukti yang sama). Faucet HYPE testnet (`elysium.kinetiq.xyz/testnet-faucet`, 0,1 HYPE/hari menurut docs) berada di balik Vercel Security Checkpoint (HTTP 429 dari server); hanya bisa dicek lewat browser oleh operator.
- **Fork lulus.** Gladi penuh di fork mainnet 99901 blok 15.611.278 (2026-12-03): T1 → T2 → Verify P1 → token pengganti → aktivasi 2 tanda tangan → Verify P2 → payout → aktivasi kedua ditolak; fork suite 10 passed, 0 skipped. Rincian: [`FORK_REHEARSAL.md`](FORK_REHEARSAL.md).

## 3. Wallet

| Peran | Keystore | Catatan |
|---|---|---|
| Deployer / executor | `fademan-elysium-deployer` | wallet **baru** (nonce 0). Nonce 0 → Safe, nonce 1 → factory. Tidak boleh mengirim tx lain sebelum T2 |
| Owner Safe 1-3 | `fademan-elysium-owner1..3` | EOA polos, tidak pernah di-upgrade 7702/smart account. K2: idealnya perangkat/orang berbeda atau hardware wallet (`--ledger`) |
| Operator (server) | `fademan-elysium-operator` | dibuat menjelang P2, bukan sekarang |

Keystore Robinhood `fademan-mainnet-*` **tidak** dipakai (keputusan pemilik 2026-12-03). Akibatnya alamat Safe, factory, dan distributor Elysium berbeda dari Robinhood.

## 4. Perintah operator P1 [MANUSIA]

Jalankan di Terminal sendiri, dari `contracts/`. Agent tidak melihat password, private key, atau isi keystore; kirim ke agent **alamat publik dan tx hash saja**.

### 4.1 Buat keystore

```bash
export PATH="$HOME/.foundry/bin:$PATH"
cast wallet list | grep fademan-elysium          # harus kosong

cast wallet new ~/.foundry/keystores fademan-elysium-deployer
cast wallet new ~/.foundry/keystores fademan-elysium-owner1
cast wallet new ~/.foundry/keystores fademan-elysium-owner2
cast wallet new ~/.foundry/keystores fademan-elysium-owner3

for n in deployer owner1 owner2 owner3; do echo "$n: $(cast wallet address --account fademan-elysium-$n)"; done
```

Aturan: jangan `cast wallet new` tanpa nama (mencetak private key), jangan `--unsafe-password`, jangan `import --private-key`. Password berbeda per wallet, simpan di password manager; backup keystore offline terpisah dari password.

**Hasil yang seharusnya terlihat:** empat alamat `0x…`. Kirim keempatnya ke agent.

### 4.2 Agent: cek read-only + alamat PREDICTED

Agent memeriksa nonce 0 dan code kosong (tanpa delegasi 7702) untuk keempat alamat, menjalankan dry-run T1 terhadap RPC mainnet asli, lalu mengisi [`ADDRESSES.md`](ADDRESSES.md) dengan Safe, factory (`CREATE(deployer,1)`), dan distributor (`CREATE(factory,1)`) berlabel `PREDICTED`.

### 4.3 Isi gas

Kirim **±0,005 HYPE** ke **deployer saja** (Elysium mainnet; bridge Kinetiq atau CEX yang mendukung Elysium). Biaya terukur di fork: T1 ≈ 0,000134 HYPE, T2 ≈ 0,00068 HYPE (2,3 jt gas di ±0,44 gwei), total ≈ **0,0008 HYPE**; sisanya cadangan untuk eksekusi aktivasi P2. Menerima HYPE tidak menaikkan nonce.

### 4.4 T1 — Safe 2-of-3

```bash
export EXPECTED_CHAIN_ID=99901
export SAFE_OWNERS=<owner1>,<owner2>,<owner3> SAFE_THRESHOLD=2 SAFE_SALT_NONCE=99901001
DEP=$(cast wallet address --account fademan-elysium-deployer)

# dry run (tanpa kunci) — agent juga menjalankan ini
forge script script/elysium/CreateElysiumSafe.s.sol --rpc-url https://rpc.elysium.kinetiq.xyz --sender $DEP

# broadcast (operator)
ALLOW_MAINNET_BROADCAST=1 forge script script/elysium/CreateElysiumSafe.s.sol \
  --rpc-url https://rpc.elysium.kinetiq.xyz --account fademan-elysium-deployer --sender $DEP --broadcast --slow
```

**Hasil:** dry run mencetak `MODE: DRY RUN` dan `Predicted Safe: 0x…` (harus sama dengan `ADDRESSES.md`). Broadcast mencetak `MODE: BROADCAST`, `Safe: 0x…`, `threshold: 2`, tiga owner. Kirim tx hash ke agent; agent memverifikasi receipt, codehash proxy, owner, threshold, tanpa module/guard.

### 4.5 T2 — factory (setelah Safe terverifikasi)

```bash
export ADMIN_SAFE=<Safe dari T1> EXPECTED_FACTORY_ADDRESS=<factory PREDICTED> EXPECTED_DEPLOYER_NONCE=1

forge script script/elysium/DeployElysiumDeployer.s.sol --rpc-url https://rpc.elysium.kinetiq.xyz --sender $DEP     # dry run

ALLOW_MAINNET_BROADCAST=1 forge script script/elysium/DeployElysiumDeployer.s.sol \
  --rpc-url https://rpc.elysium.kinetiq.xyz --account fademan-elysium-deployer --sender $DEP --broadcast --slow
```

**Hasil:** `FademanDeployer: <factory>`, `FadeDistributor (reserved): <distributor>`, `FadeDistributor: NOT DEPLOYED. $FADE: NOT CONFIGURED. Payouts: NOT ACTIVE.` Nonce berubah (mis. ada tx lain dari deployer) → script menolak (`deployer nonce != EXPECTED_DEPLOYER_NONCE`): ulangi dry run, jangan memaksa.

### 4.6 Agent: Verify P1 (read-only)

```bash
FACTORY_ADDRESS=<factory> EXPECTED_ADMIN_SAFE=<Safe> EXPECTED_DISTRIBUTOR=<distributor> \
EXPECTED_SAFE_OWNERS=<owner1>,<owner2>,<owner3> EXPECTED_CHAIN_ID=99901 \
  forge script script/elysium/VerifyElysiumDeployer.s.sol --rpc-url https://rpc.elysium.kinetiq.xyz
```

**Hasil:** `Factory: DEPLOYED (code == this build, used() == false, nonce 1)` dan `FadeDistributor: RESERVED - NOT DEPLOYED (no code)`. Baru setelah ini status **P1 RESERVED** ditulis di [`P1_RESERVATION_REPORT.md`](P1_RESERVATION_REPORT.md).

### 4.7 Verifikasi source di Blockscout (opsional, gratis)

```bash
forge verify-contract <factory> src/FademanDeployer.sol:FademanDeployer --chain-id 99901 \
  --verifier blockscout --verifier-url https://elysium.kinetiq.xyz/api/ \
  --constructor-args $(cast abi-encode "constructor(address,address[])" <Safe> "[]") --watch
```

Argumen constructor diambil dari tx T2 yang sebenarnya; agent menyiapkan nilai persisnya setelah T2.

## 5. Larangan selama P1

- Alamat distributor RESERVED **tidak** dipasang sebagai CA $FADE, tidak masuk env aplikasi, dan **tidak menerima dana** sebelum Verify P2.
- `NEXT_PUBLIC_FADE_TOKEN` tetap kosong; `PAYOUT_MODE=dry_run`.
- Web pre-CA boleh rilis sebelum P1 selesai (keduanya independen).
