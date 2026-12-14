---
name: shine-your-eye-confidential-game
description: Run or build a two player sealed bid game where purses, values, and bids stay encrypted end to end with Zama FHEVM, and only lot winners and final profits are ever revealed. Use when designing confidential onchain games, sealed bid auctions, or hidden information mechanics that must not leak strategy.
license: MIT
---

# Shine Your Eye Confidential Game

A night market for two players, run by a contract that never sees a single number. Five lots, hidden values, hidden bids, hidden purses, loud public talk that binds nobody.

Live demo: https://gagbe88.github.io/shine-your-eye/
Contract on Sepolia: `0x2297F5C9B1b69E803fE3Afe6BB8075E6D45bf48b`

## How a game runs

1. Both players start with an encrypted purse of 180 cowries. Cowries are points. No tokens, no fees, no admin, no real money.
2. Five lots come up one at a time. For each lot the contract draws a private resale value for each player, 40 to 103 cowries, from encrypted onchain randomness. Only that player can decrypt theirs.
3. Each player picks a public stance and seals one bid. Talk is free and binds nobody.
4. When the second bid lands, the lot settles in that same transaction. Bids are compared while still encrypted. The higher bid takes the lot and pays their own bid from their encrypted purse. Profit is resale value minus bid, never below zero. Equal bids mean nobody takes it and nobody pays.
5. After five lots, only the two final profits are opened. Highest profit wins.

## Confidentiality rules

- Bids, values, and purses are never revealed, during the game or after it. Only each lot winner and the final profits become publicly decryptable.
- A bid above the remaining purse is quietly cut down to the purse, computed on encrypted numbers. A rejected transaction would tell the world you were broke.
- Bidding past your own value wins the lot and earns zero.
- Settlement happens inside the second bid, so there is no keeper to trust and no moment where one player knows the result before the other.
- If a player walks away for a day, the other can close the stall and open profits earned so far.

## Build and verify

Node 20 or newer. Run `npm install`, `npm run compile`, `npm test`. Nine tests cover private values in range, outsiders kept out of private handles, settlement on encrypted bids, ties, purse capping, overbidding, double bids, a full five lot game checked number by number, the stall timeout, and parallel games.

Deploy to Sepolia with a testnet only wallet, then put the address in `frontend/config.js`, the one place it lives.
