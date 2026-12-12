# Shine Your Eye

Five lots. Hidden values. Hidden bids. Hidden purses. Loud talk.

A confidential game for the Zama Developer Program, Season 5, Confidential Gaming. Built by George Terlumun (gagbe88), Nigeria.

**Live demo:** https://gagbe88.github.io/shine-your-eye/
**Contract on Sepolia:** [0x2297F5C9B1b69E803fE3Afe6BB8075E6D45bf48b](https://sepolia.etherscan.io/address/0x2297F5C9B1b69E803fE3Afe6BB8075E6D45bf48b) (deploy tx [0x3544828cdb5a6040053470e33b3194fda0c46f7555e20a4c49ae6b1ae3912daf](https://sepolia.etherscan.io/tx/0x3544828cdb5a6040053470e33b3194fda0c46f7555e20a4c49ae6b1ae3912daf))
**Live smoke game:** game 0 on Sepolia, host bid 35 against guest 20, lot 1 winner code publicly decrypted as 1 (host), as expected. Create [tx](https://sepolia.etherscan.io/tx/0x064b7bdb2bc8f2c2e404aaa8aaa29cbec7ecb87a4e12a27779bd8c8428a1d817), join [tx](https://sepolia.etherscan.io/tx/0x2b4ed4d174389f7cb4abe3f6b5af9aaf73bdb22ae38e1dc8c2bddd7ffb04d656), host sealed bid [tx](https://sepolia.etherscan.io/tx/0xfda93ad8e19b4382811a04935e83578c86fa32b35563353ca343494849ce203c), guest sealed bid and settlement [tx](https://sepolia.etherscan.io/tx/0xfc3519a8eb26bb929ff1be7ce32ac2790503524ef1bc5046d1d4e0e939fcbc37).
**Video:** to be filled in
**X thread:** to be filled in

## The game

In a real market nobody shows you their purse, and nobody tells you their true last price. The whole pleasure of haggling sits inside what the other person does not know. Put that market on a public blockchain and every purse, every value and every bid is sitting on the explorer. There is nothing left to play.

Shine Your Eye is a night market for two players, run by a contract that never sees a single number.

1. Both players start with an encrypted purse of 180 cowries. Cowries are points. There are no tokens, no fees, no admin and no real money anywhere in this.
2. Five lots come up, one at a time. A talking drum, a bale of Ankara, the generator that starts first pull, a phone with a perfect screen, and the coral beads.
3. For each lot the contract draws a private resale value for each player, from 40 to 103 cowries, using encrypted onchain randomness. Only you can decrypt yours. The same lot is worth a different amount to the person across the table, which is exactly how a market works.
4. Each player picks a public stance and seals one bid. Say nothing. "This one is mine." "Take it, I no want am." "Last price?" The talk costs nothing and binds nobody. That is the point of talk.
5. When the second bid lands, the lot settles in that same transaction. The contract compares the bids while they are still encrypted. The higher bid takes the lot and pays their own bid out of their encrypted purse. Profit is resale value minus bid, never below zero. Equal bids mean nobody takes it and nobody pays.
6. After five lots, the two final profits are opened. Highest profit wins the night.

## What is never revealed

Your bids. Your values. Your purse. Not during the game and not after it.

The only things ever made publicly decryptable are the winner of each lot and the two final profits. So you can play the same rival every night for a year and they still cannot study how you bid, cannot see when you were bluffing, and cannot wait for your purse to run dry. Most onchain games leak your strategy as the price of playing. This one does not, and that is why it could not exist before.

Rules that come from taking confidentiality seriously:

1. A bid above your remaining purse is quietly cut down to your purse, computed on encrypted numbers. A rejected transaction would have told the world you were broke.
2. Bidding past your own value wins the lot and earns zero. Pride is expensive.
3. Settlement happens inside the second bid, so there is no keeper to trust and no moment where one player knows the result before the other.
4. If a player walks away for a day, the other can close the stall and open the profits earned so far. No game hangs forever.

## Fairness

Values come from `FHE.randEuint16(64)` inside the contract, plus 40. No server picks them, no host sees them, and neither player can reroll a lot they do not like, because a lot is dealt only when the previous one settles. The result is a pure function of the two sealed bids, computed homomorphically, and anyone can decrypt the winner code and check it against the final profits.

## Play it

The demo opens with a practice game against Mama Nkechi, no wallet needed, so a judge can feel the game in one minute. The page says plainly that practice is a simulation in the tab. Under it is the real thing on Sepolia: connect a wallet, create a game, share the game number with one opponent, look at your own value and purse through user decryption, and seal bids encrypted in your browser with the Zama Relayer SDK.

## Run the code

Node 20 or newer.

```bash
npm install
npm run compile
npm test
```

Nine tests cover private values in range, outsiders kept out of private handles, settlement on encrypted bids, ties, purse capping, overbidding, double bids, a full five lot game checked number by number, the stall timeout, and parallel games.

Deploy to Sepolia with a testnet only wallet:

```bash
DEPLOYER_PRIVATE_KEY=0x... npx hardhat deploy --network sepolia
```

Then put the address in `frontend/config.js`, the one place it lives, so the site and the docs cannot drift. Serve `frontend/` from any static host. The Zama Relayer SDK bundle and ethers are vendored, so there is no build step and no CDN.

## How it is built

Solidity 0.8.27 with `@fhevm/solidity` 0.11.1 and `ZamaEthereumConfig`, from the official Zama Hardhat template. `@fhevm/hardhat-plugin` 0.4.2 for mock tests, `@zama-fhe/relayer-sdk` 0.4.1 in the browser, ethers 6. One contract, no upgradeability, no owner. `DESIGN.md` explains the choices and the honest limits.

## Why I built this one

I test Android apps and hunt bugs, so I spend my days finding where systems leak. A public blockchain leaks by design. I wanted a game where the leak is the whole problem, and where fixing it gives you the actual thing people already love. Everybody in Nigeria knows this market. Now the chain can finally run it without spoiling it.
