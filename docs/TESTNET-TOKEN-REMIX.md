# Deploying the Phase 4B test token and dispenser (owner, outside the repo)

Written 2026-11-06 for the project owner. Everything here happens in MetaMask, the Robinhood faucet and Remix in a browser. **No Solidity, key or address is stored in this repo**; the contract source below is a copy-paste template only.

## 1. Add Robinhood Chain Testnet to MetaMask

Open `https://docs.robinhood.com/chain/add-network-to-wallet` or add it manually:

| Field | Value |
|---|---|
| Network name | Robinhood Chain Testnet |
| RPC URL | `https://rpc.testnet.chain.robinhood.com` |
| Chain ID | `46630` |
| Currency symbol | `ETH` |
| Block explorer | `https://explorer.testnet.chain.robinhood.com` |

## 2. Get testnet ETH

Go to `https://faucet.testnet.chain.robinhood.com` with your **deployer** account selected and request ETH. One request is enough for the deploy and a few transfers. Alternative: bridge Sepolia ETH (slower).

## 3. Create the dispenser account

In MetaMask: account menu → **Add account** → name it `FADEMAN dispenser (testnet)`. Copy its **address** (you will give me this). Send it some ETH from the deployer (0.01 is plenty for hundreds of ERC-20 transfers on this chain).

The dispenser's **private key** is exported later (account details → Show private key) and pasted **only** into the hosting env as `DISPENSER_PRIVATE_KEY`. Never paste it into chat, a file in this repo, or `.env.example`.

## 4. Deploy the test ERC-20 in Remix

1. Open `https://remix.ethereum.org`, create `FadeTest.sol`, paste:

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// Test token for FADEMAN Phase 4B on Robinhood Chain Testnet. 18 decimals (ERC20 default).
contract FadeTest is ERC20 {
    constructor() ERC20("FADE Test", "FADE") {
        _mint(msg.sender, 1_000_000_000 * 10 ** decimals()); // 1,000,000,000 FADE to the deployer
    }
}
```

   Remix fetches OpenZeppelin from npm automatically on compile.
2. **Solidity Compiler** tab: compiler `0.8.20` or newer, click **Compile FadeTest.sol**.
3. **Deploy & Run** tab: Environment **Injected Provider – MetaMask**; confirm MetaMask shows chain 46630; contract `FadeTest`; click **Deploy**, confirm in MetaMask.
4. Copy the deployed **contract address** from the Remix "Deployed Contracts" panel (also visible on the explorer under your deployer address).
5. Optional: verify the source on the explorer (`https://explorer.testnet.chain.robinhood.com/address/<contract>` → Verify) so the token shows a name.

## 5. Fund the dispenser with tokens

In Remix, expand the deployed contract → `transfer(to, amount)`:
- `to` = dispenser address
- `amount` = `500000000000000000000000000` (500,000,000 FADE × 10^18)

Confirm in MetaMask. Check on the explorer that the dispenser holds the tokens.

## 6. Hand over (public values only)

Send me, in chat:
- the **contract address** (becomes `NEXT_PUBLIC_FADE_TOKEN`)
- the **dispenser address** (public; I use it to check balances and to read nonces on the explorer)
- the **test wallet addresses** you will sign in with (so they can be funded with ≥ 10,000 FADE from the dispenser or the deployer; the desk is gated on that balance, rule R1)

Then set in the hosting env (Vercel → Settings → Environment Variables): `DISPENSER_PRIVATE_KEY`, `NEXT_PUBLIC_FADE_TOKEN`, `CHAIN_PROVIDER=rpc`, `CHAIN_ID=46630`, `NEXT_PUBLIC_CHAIN_ID=46630`, `CHAIN_RPC_URL=https://rpc.testnet.chain.robinhood.com`, `PAYOUT_MODE=testnet`, `PRICE_PROVIDER=mock` (testnet exception), `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID`, `NEXT_PUBLIC_APP_URL=https://<your vercel domain>`, plus the Supabase values, `CRON_SECRET`, `SESSION_SECRET`, `NEWSLETTER_PROVIDER=noop`. Remove the old Solana names if they are still there.

## 7. Rollback / cleanup

Testnet tokens have no value. To stop payouts: set `PAYOUT_MODE=dry_run` and redeploy. To rotate the dispenser: create a new account, move the remaining FADE and ETH, update `DISPENSER_PRIVATE_KEY`.
