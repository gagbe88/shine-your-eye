import { FhevmType } from "@fhevm/hardhat-plugin";
import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { time } from "@nomicfoundation/hardhat-network-helpers";
import { expect } from "chai";
import { ethers, fhevm } from "hardhat";

import { ShineYourEye, ShineYourEye__factory } from "../types";

describe("ShineYourEye", function () {
  let host: HardhatEthersSigner;
  let guest: HardhatEthersSigner;
  let outsider: HardhatEthersSigner;
  let market: ShineYourEye;
  let address: string;

  before(async function () {
    if (!fhevm.isMock) this.skip();
    [host, guest, outsider] = await ethers.getSigners();
  });

  beforeEach(async function () {
    const factory = (await ethers.getContractFactory("ShineYourEye")) as ShineYourEye__factory;
    market = (await factory.deploy()) as ShineYourEye;
    address = await market.getAddress();
  });

  async function openGame(): Promise<bigint> {
    await (await market.connect(host).createGame()).wait();
    const id = (await market.nextGameId()) - 1n;
    await (await market.connect(guest).joinGame(id)).wait();
    return id;
  }

  async function mine(signer: HardhatEthersSigner, handle: string): Promise<bigint> {
    return fhevm.userDecryptEuint(FhevmType.euint16, handle, address, signer);
  }

  async function bid(id: bigint, signer: HardhatEthersSigner, amount: number, talk = 0) {
    const enc = await fhevm.createEncryptedInput(address, signer.address).add16(amount).encrypt();
    return market.connect(signer).sealBid(id, enc.handles[0], enc.inputProof, talk);
  }

  it("deals private values in range and a full purse to each player", async function () {
    const id = await openGame();
    const hv = await mine(host, await market.connect(host).myValue(id));
    const gv = await mine(guest, await market.connect(guest).myValue(id));
    expect(hv).to.be.gte(40n).and.lte(103n);
    expect(gv).to.be.gte(40n).and.lte(103n);
    expect(await mine(host, await market.connect(host).myPurse(id))).to.eq(180n);
    expect(await mine(guest, await market.connect(guest).myPurse(id))).to.eq(180n);
    const g = await market.getGame(id);
    expect(g.phase).to.eq(1n);
    expect(g.lot).to.eq(0n);
  });

  it("keeps outsiders and the other player out of private handles", async function () {
    const id = await openGame();
    await expect(market.connect(outsider).myValue(id)).to.be.revertedWithCustomError(market, "NotAPlayer");
    // The guest asking for a value gets the guest handle, never the host handle.
    expect(await market.connect(guest).myValue(id)).to.not.eq(await market.connect(host).myValue(id));
  });

  it("settles a lot on encrypted bids, reveals only the winner, and moves the purse", async function () {
    const id = await openGame();
    const hv = Number(await mine(host, await market.connect(host).myValue(id)));
    await (await bid(id, host, 30, 1)).wait();
    await (await bid(id, guest, 10, 2)).wait();

    expect(await fhevm.publicDecryptEuint(FhevmType.euint8, await market.winnerCode(id, 0))).to.eq(1n);
    expect(await mine(host, await market.connect(host).myPurse(id))).to.eq(150n);
    expect(await mine(guest, await market.connect(guest).myPurse(id))).to.eq(180n);
    expect(await mine(host, await market.connect(host).myProfit(id))).to.eq(BigInt(hv - 30));
    expect(await mine(guest, await market.connect(guest).myProfit(id))).to.eq(0n);
    expect((await market.getGame(id)).lot).to.eq(1n);
  });

  it("equal bids mean nobody carries the lot home and no purse moves", async function () {
    const id = await openGame();
    await (await bid(id, host, 25)).wait();
    await (await bid(id, guest, 25)).wait();
    expect(await fhevm.publicDecryptEuint(FhevmType.euint8, await market.winnerCode(id, 0))).to.eq(0n);
    expect(await mine(host, await market.connect(host).myPurse(id))).to.eq(180n);
    expect(await mine(guest, await market.connect(guest).myPurse(id))).to.eq(180n);
  });

  it("a bid past your purse is cut to your purse, and overbidding buys no points", async function () {
    const id = await openGame();
    await (await bid(id, host, 5000, 3)).wait(); // capped at 180, above any value
    await (await bid(id, guest, 1)).wait();
    expect(await fhevm.publicDecryptEuint(FhevmType.euint8, await market.winnerCode(id, 0))).to.eq(1n);
    expect(await mine(host, await market.connect(host).myPurse(id))).to.eq(0n);
    expect(await mine(host, await market.connect(host).myProfit(id))).to.eq(0n);
  });

  it("refuses double bids, strangers, self play and wild talk", async function () {
    await (await market.connect(host).createGame()).wait();
    await expect(market.connect(host).joinGame(0)).to.be.revertedWithCustomError(market, "CannotPlayYourself");
    await (await market.connect(guest).joinGame(0)).wait();
    await expect(bid(0n, outsider, 5)).to.be.revertedWithCustomError(market, "NotAPlayer");
    await expect(bid(0n, host, 5, 9)).to.be.revertedWithCustomError(market, "TalkOutOfRange");
    await (await bid(0n, host, 5)).wait();
    await expect(bid(0n, host, 6)).to.be.revertedWithCustomError(market, "AlreadyBid");
    await expect(market.getGame(99)).to.be.revertedWithCustomError(market, "NoSuchGame");
  });

  it("plays a full five lot game and opens only the final profits", async function () {
    const id = await openGame();
    let hostProfit = 0;
    let guestProfit = 0;
    let hostPurse = 180;
    let guestPurse = 180;
    const hostBids = [35, 20, 45, 15, 30];
    const guestBids = [20, 40, 10, 50, 30];

    for (let lot = 0; lot < 5; lot++) {
      const hv = Number(await mine(host, await market.connect(host).myValue(id)));
      const gv = Number(await mine(guest, await market.connect(guest).myValue(id)));
      const hb = Math.min(hostBids[lot], hostPurse);
      const gb = Math.min(guestBids[lot], guestPurse);
      await (await bid(id, host, hostBids[lot], lot % 4)).wait();
      await (await bid(id, guest, guestBids[lot], (lot + 1) % 4)).wait();
      if (hb > gb) {
        hostPurse -= hb;
        hostProfit += Math.max(hv - hb, 0);
      } else if (gb > hb) {
        guestPurse -= gb;
        guestProfit += Math.max(gv - gb, 0);
      }
      const code = await fhevm.publicDecryptEuint(FhevmType.euint8, await market.winnerCode(id, lot));
      expect(code).to.eq(BigInt(hb > gb ? 1 : gb > hb ? 2 : 0));
    }

    expect((await market.getGame(id)).phase).to.eq(2n);
    const [hp, gp] = await market.finalProfits(id);
    expect(await fhevm.publicDecryptEuint(FhevmType.euint16, hp)).to.eq(BigInt(hostProfit));
    expect(await fhevm.publicDecryptEuint(FhevmType.euint16, gp)).to.eq(BigInt(guestProfit));
    expect(await mine(host, await market.connect(host).myPurse(id))).to.eq(BigInt(hostPurse));
    await expect(bid(id, host, 5)).to.be.revertedWithCustomError(market, "WrongPhase");
  });

  it("a stalled game can be closed after a day, not before", async function () {
    const id = await openGame();
    await (await bid(id, host, 30)).wait();
    await expect(market.connect(host).closeStalledGame(id)).to.be.revertedWithCustomError(market, "TooSoon");
    await time.increase(24 * 60 * 60 + 1);
    await (await market.connect(host).closeStalledGame(id)).wait();
    expect((await market.getGame(id)).phase).to.eq(2n);
    const [hp] = await market.finalProfits(id);
    expect(await fhevm.publicDecryptEuint(FhevmType.euint16, hp)).to.eq(0n);
  });

  it("many games run side by side without touching each other", async function () {
    const a = await openGame();
    await (await market.connect(guest).createGame()).wait();
    const b = (await market.nextGameId()) - 1n;
    await (await market.connect(outsider).joinGame(b)).wait();
    await (await bid(a, host, 30)).wait();
    expect((await market.getGame(a)).hostBidIn).to.eq(true);
    expect((await market.getGame(b)).hostBidIn).to.eq(false);
  });
});
