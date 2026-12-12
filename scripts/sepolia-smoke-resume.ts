import { FhevmType } from "@fhevm/hardhat-plugin";
import { ethers, fhevm } from "hardhat";
async function main() {
  await fhevm.initializeCLIApi();
  const [host, guest] = await ethers.getSigners();
  const address = process.env.CONTRACT!;
  const market = await ethers.getContractAt("ShineYourEye", address);
  let id = (await market.nextGameId()) - 1n;
  if (id < 0n) { await (await market.connect(host).createGame()).wait(); id = 0n; }
  console.log("game", id.toString());
  let g = await market.getGame(id);
  console.log("state before", g.toString());
  if (Number(g.phase) === 0) {
    const tx = await market.connect(guest).joinGame(id);
    console.log("join tx", tx.hash);
    await tx.wait();
    g = await market.getGame(id);
    console.log("state after join", g.toString());
  }
  const bids = [[host, 35, 1, g.hostBidIn], [guest, 20, 2, g.guestBidIn]] as const;
  for (const [signer, amount, talk, already] of bids) {
    if (already) { console.log("bid already in", signer.address); continue; }
    const enc = await fhevm.createEncryptedInput(address, signer.address).add16(amount).encrypt();
    const tx = await market.connect(signer).sealBid(id, enc.handles[0], enc.inputProof, talk);
    console.log("sealBid tx", signer.address, tx.hash);
    await tx.wait();
    console.log("sealed bid from", signer.address);
  }
  g = await market.getGame(id);
  console.log("state after bids", g.toString());
  const code = await fhevm.publicDecryptEuint(FhevmType.euint8, await market.winnerCode(id, 0));
  console.log("lot 1 winner code (1 host, 2 guest, 0 nobody):", code.toString());
}
main().catch((e) => { console.error(e); process.exit(1); });
