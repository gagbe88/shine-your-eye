import { FhevmType } from "@fhevm/hardhat-plugin";
import { ethers, fhevm } from "hardhat";

/* Plays one full lot on live Sepolia with two testnet wallets and prints only
   what the public can see. Usage:
   CONTRACT=0x... npx hardhat run scripts/sepolia-smoke.ts --network sepolia */
async function main() {
  await fhevm.initializeCLIApi();
  const [host, guest] = await ethers.getSigners();
  const address = process.env.CONTRACT!;
  const market = await ethers.getContractAt("ShineYourEye", address);
  await (await market.connect(host).createGame()).wait();
  const id = (await market.nextGameId()) - 1n;
  console.log("game", id.toString());
  await (await market.connect(guest).joinGame(id)).wait();
  for (const [signer, amount, talk] of [[host, 35, 1], [guest, 20, 2]] as const) {
    const enc = await fhevm.createEncryptedInput(address, signer.address).add16(amount).encrypt();
    await (await market.connect(signer).sealBid(id, enc.handles[0], enc.inputProof, talk)).wait();
    console.log("sealed bid from", signer.address);
  }
  const code = await fhevm.publicDecryptEuint(FhevmType.euint8, await market.winnerCode(id, 0));
  console.log("lot 1 winner code (1 host, 2 guest, 0 nobody):", code.toString());
  console.log("game state:", (await market.getGame(id)).toString());
}
main().catch((e) => { console.error(e); process.exit(1); });
