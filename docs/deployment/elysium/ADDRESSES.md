# FADEMAN — Alamat on-chain (Elysium mainnet 99901)

Diperbarui: 2026-12-03 · Status: **P1 RESERVED** (T1 + T2 terkonfirmasi, Verify P1 lulus; laporan: [`P1_RESERVATION_REPORT.md`](P1_RESERVATION_REPORT.md)). Alamat FADEMAN diisi `PREDICTED` setelah operator mengirim alamat keystore (DEPLOYMENT_PLAN §4.2), lalu `DEPLOYED`/`RESERVED` hanya setelah receipt + Verify P1.

| Item | Alamat | Status |
|---|---|---|
| Chain | Elysium mainnet (Kinetiq), chain ID 99901, gas HYPE | — |
| FADEMAN Safe (2-of-3, v1.4.1) | `0x23d60cC8aEa75AAA87995d0d58129C39a2CD7946` | **DEPLOYED** (T1 `0xceca2a31…3251c`, blok 15.652.331), terverifikasi on-chain |
| FademanDeployer (factory) | `0xd2f00F1fCC1C2d3671A8373CB5ccFf7F2b2dEfC0` | **DEPLOYED**, UNUSED (`used() == false`) · T2 `0x81e41067…bca95`, blok 15.656.039 |
| FadeDistributor | `0x6c862caeF06cd1fdAf42Df300F9597F6CdC55F57` | **RESERVED — do not send funds** (`CREATE(factory, 1)`, aktivasi P2) |
| $FADE | — | BELUM ADA (launch oleh PM) |
| Operator (server) | — | dibuat menjelang P2 |
| Deployer `fademan-elysium-deployer` | `0x2380654dD03523b21BBbD6488d940DA0dF3072b0` | tanpa kuasa; nonce 2 setelah P1 |
| Owner Safe 1 / 2 / 3 | `0xC052F15C30F21926C24B025Cb8167DCc25bAbC1E` / `0xb3C32CfA9716A94a4E6827900829a52D1bf473CC` / `0xd19275594BCB58AC83d98a17AC78Bb4845F68e9F` | EOA polos, nonce 0 |
| Safe SafeL2 singleton v1.4.1 | `0x29fcB43b46531BcA003ddC8FCB67FFE91900C762` | kanonik, codehash dicek |
| Safe ProxyFactory v1.4.1 | `0x4e1DCf7AD4e460CfD30791CCC4F9c8a4f820ec67` | kanonik, codehash dicek |
| Safe fallback handler v1.4.1 | `0xfd0732Dc9E303f09fCEf3a7388Ad10A83459Ec99` | kanonik, codehash dicek |

Quote token aplikasi (bukan alamat FADEMAN; dari docs Kinetiq + on-chain): WHYPE `0xba876237b0f021a6c6d852d6c26e107997cc5e81`, USDC `0xb47c4c8f73f009cc0c0d3f92b388d13e293f0b65`, KNTQ `0xe45a355d9e9cad2ad85f2d03e3ee3102a036acf0`.

Cek ulang siapa saja (setelah P1):
```bash
cast call <factory> "predictedDistributor()(address)" --rpc-url https://rpc.elysium.kinetiq.xyz
cast call <factory> "admin()(address)"                --rpc-url https://rpc.elysium.kinetiq.xyz
cast call <factory> "used()(bool)"                    --rpc-url https://rpc.elysium.kinetiq.xyz
```
