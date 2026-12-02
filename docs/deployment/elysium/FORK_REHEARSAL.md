# Gladi fork Elysium mainnet (99901) — 2026-12-03

Bukti lokal, **bukan** bukti publik. Semua transaksi hanya dikirim ke Anvil di `127.0.0.1`; tidak ada yang sampai ke chain nyata. Akun = akun bawaan Anvil (bukan keystore pemilik), sehingga alamat di bawah **tidak** sama dengan alamat mainnet nanti.

## Perintah

```bash
cd contracts
./script/elysium/fork-rehearsal.sh https://rpc.elysium.kinetiq.xyz 15611278
```

Toolchain: Foundry 1.8.3, solc 0.8.24, cancun, optimizer 200. Source = baseline G2 (lihat [`SHA256SUMS`](SHA256SUMS); `shasum -a 256 -c` 12 OK, dan `../SHA256SUMS` lama tetap lulus).

## Hasil (dijalankan dua kali, sama)

| Langkah | Hasil |
|---|---|
| 1. T1 `CreateElysiumSafe` dry run → broadcast | Safe `0xAD30d3e04f989a5A5f4814578947C86901f62539` = prediksi |
| 2. T2 dry run (`--sender` saja) | factory `0x5ECBf2385Cc04E748C501b0F73A9934F188C4acc` = `CREATE(deployer,1)` dihitung independen; distributor `0xcfB1191465486048f30D38A7039974DB6faB8D9c` |
| 2b. broadcast mainnet tanpa `EXPECTED_FACTORY_ADDRESS` | **ditolak** |
| 2c. broadcast dengan `EXPECTED_DEPLOYER_NONCE` salah | **ditolak**, factory tidak tercipta |
| 3. T2 broadcast (alamat + nonce dipin) | OK |
| 4. Verify P1 | daftar owner salah → gagal; daftar benar → `Factory: DEPLOYED (… used() == false, nonce 1)`, `FadeDistributor: RESERVED - NOT DEPLOYED` |
| 5-8. token pengganti tFADE18, aktivasi (prepare, 2 tanda tangan owner 3 dan 1 tak berurutan, dry run, broadcast) | safeTxHash `0xba98…ace74` (Safe nonce 0); OK |
| 9. Verify P2 | `FadeDistributor: DEPLOYED (code == this build)`, token/operator/owner/caps benar |
| 10. Payout smoke | bayar #1 kemarin (day 20788) OK; bayar ulang ditolak |
| 11. Aktivasi kedua | ditolak (`factory already used`) |
| 12. Fork suite `ElysiumSafeForkTest` (`ELYSIUM_FORK_REQUIRED=1`) | **10 passed; 0 failed; 0 skipped** |

Akhir log: `LOCAL REHEARSAL PASSED (Elysium 99901, block 15611278). Nothing was sent to a real chain.`

## Biaya terukur di fork (blok 15.611.278, base fee ±0,44 gwei)

| Tx | Biaya |
|---|---|
| T1 Safe | 0,000134396818586694 HYPE |
| T2 factory | 0,00068058638707139 HYPE (estimasi forge 2.301.091 gas) |
| Total P1 | ≈ 0,00081 HYPE |

Komponen biaya L1 (posting ke HyperEVM) diukur terpisah lewat `eth_estimateGas` 10 KB calldata di RPC asli: 183.213 gas vs 181.000 gas L2 murni, jadi dapat diabaikan. Saran isi deployer: ±0,005 HYPE.

## Forge test (tanpa fork env)

`forge test`: 30 passed, 20 skipped (dua suite fork skip tanpa RPC). `forge test --profile ci` (fuzz 10.000): 30/30.
