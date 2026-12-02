# FADEMAN — Alamat on-chain (Robinhood Chain mainnet 4663)

> **Robinhood Chain 4663 (edisi lama).** Sejak 2026-12-03 aplikasi pindah ke Elysium (99901); dokumen deployment Elysium ada di [`elysium/`](elysium/). Alamat di bawah hanya berlaku di Robinhood Chain.

Diperbarui: 2026-11-14 UTC (P1). Sumber: [`P1_RESERVATION_REPORT.md`](P1_RESERVATION_REPORT.md). Explorer: `https://robinhoodchain.blockscout.com`.

| Item | Alamat | Status | Tx / blok |
|---|---|---|---|
| Chain | Robinhood Chain mainnet, chain ID 4663 | — | — |
| FADEMAN Safe (2-of-3, v1.4.1) | `0xFfe8DD7bD7C52d211879104aef901ccEa5727B67` | DEPLOYED | `0xe957e0e2…00dac` · 114.339.644 |
| FademanDeployer (factory) | `0xf5E9a6445b5c9aB6051b57bdDB9e176785424668` | UNUSED (`used() == false`) | `0x5f6d695f…084cc` · 114.345.331 |
| FadeDistributor | `0x8F1Af0f443e97024863c7aD4F52541F5D2faF46A` | **RESERVED — do not send funds** | (aktivasi P2) |
| $FADE | — | BELUM ADA | launch tx |
| Operator (server) | — | belum dibuat (`fademan-mainnet-operator`, menjelang P2) | — |
| Deployer / executor | `0x116c36A6D923f7cC449951D17012C9DB2aF61C87` | tanpa kuasa; nonce 2 | — |
| Owner Safe 1 / 2 / 3 | `0x58219991a9c4e7f7A05C5371B4A2AA508f37f1F2` / `0xaB31Bb0Ac5b47a07F19972b9625B4758F73523B3` / `0x1283a74E03f9d9D6a4176638536F808d8c3fc99D` | EOA polos | — |
| Safe SafeL2 singleton v1.4.1 | `0x29fcB43b46531BcA003ddC8FCB67FFE91900C762` | kanonik | — |
| Safe ProxyFactory v1.4.1 | `0x4e1DCf7AD4e460CfD30791CCC4F9c8a4f820ec67` | kanonik | — |
| Safe fallback handler v1.4.1 | `0xfd0732Dc9E303f09fCEf3a7388Ad10A83459Ec99` | kanonik | — |

Cek ulang siapa saja:
```bash
cast call 0xf5E9a6445b5c9aB6051b57bdDB9e176785424668 "predictedDistributor()(address)" --rpc-url https://rpc.mainnet.chain.robinhood.com
cast call 0xf5E9a6445b5c9aB6051b57bdDB9e176785424668 "admin()(address)"  --rpc-url https://rpc.mainnet.chain.robinhood.com
cast call 0xf5E9a6445b5c9aB6051b57bdDB9e176785424668 "used()(bool)"      --rpc-url https://rpc.mainnet.chain.robinhood.com
```
