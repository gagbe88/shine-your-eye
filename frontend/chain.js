/* Sepolia mode. Bids are encrypted in this browser with the Zama Relayer SDK.
   Private numbers come back through user decryption, signed by your own wallet.
   Nothing private is ever sent to a server of ours, because there is no server. */
const cfg = window.SHINE_CONFIG;
const $ = (id) => document.getElementById(id);
const ABI = [
  "function createGame() returns (uint256)",
  "function joinGame(uint256)",
  "function sealBid(uint256, bytes32, bytes, uint8)",
  "function closeStalledGame(uint256)",
  "function nextGameId() view returns (uint256)",
  "function getGame(uint256) view returns (address,address,uint8,uint8,bool,bool,uint8,uint8,uint64)",
  "function myValue(uint256) view returns (bytes32)",
  "function myPurse(uint256) view returns (bytes32)",
  "function myProfit(uint256) view returns (bytes32)",
  "function winnerCode(uint256,uint8) view returns (bytes32)",
  "function finalProfits(uint256) view returns (bytes32,bytes32)",
  "event GameCreated(uint256 indexed gameId, address indexed host)",
];
const TALKS = window.SHINE_TALKS;
TALKS.forEach((t, i) => $("chaintalk").add(new Option(t, i)));

$("contractline").innerHTML = cfg.contract
  ? `Contract on Sepolia: <a href="https://sepolia.etherscan.io/address/${cfg.contract}"><code>${cfg.contract}</code></a>`
  : "The Sepolia contract address lands here at deployment.";
$("links").innerHTML = [
  cfg.repo && `<a href="${cfg.repo}">Code on GitHub</a>`,
  cfg.contract && `<a href="https://sepolia.etherscan.io/address/${cfg.contract}">Contract on Etherscan</a>`,
  `<a href="https://www.zama.org/post/zama-developer-program-mainnet-season-5-confidential-gaming">Zama Season 5</a>`,
].filter(Boolean).join(" · ");

let signer, me, market, fhe;

function say(id, html) { $(id).innerHTML = html; }
function fail(id, e) {
  console.error(e);
  say(id, `That did not go through: ${String(e.shortMessage || e.message || e).slice(0, 220)}`);
}
const gameId = () => BigInt($("gameid").value || 0);

async function fheInstance() {
  if (fhe) return fhe;
  say("chainstate", "Loading the Zama encryption tools. First time takes a few seconds.");
  const sdk = await import("./vendor/relayer-sdk-js.js");
  await sdk.initSDK();
  fhe = await sdk.createInstance({ ...sdk.SepoliaConfig, network: window.ethereum });
  return fhe;
}

async function refresh() {
  const id = gameId();
  const [host, guest, phase, lot, hostIn, guestIn, hostTalk, guestTalk] = await market.getGame(id);
  const lotName = window.SHINE_LOTS[Math.min(Number(lot), 4)].name;
  const who = me.toLowerCase() === host.toLowerCase() ? "host" : me.toLowerCase() === guest.toLowerCase() ? "guest" : "watching";
  say("chainstate",
    Number(phase) === 0 ? `Game ${id} is open and waiting for one opponent. Share the number ${id}.`
    : Number(phase) === 2 ? `Game ${id} is finished. Show the winners and final profits below. The bids stay sealed.`
    : `Game ${id}, lot ${Number(lot) + 1} of 5: <b>${lotName}</b>. You are the ${who}. ` +
      `Host bid ${hostIn ? "sealed" : "not in yet"}${hostIn ? ` (“${TALKS[Number(hostTalk)]}”)` : ""}. ` +
      `Guest bid ${guestIn ? "sealed" : "not in yet"}${guestIn ? ` (“${TALKS[Number(guestTalk)]}”)` : ""}.`);
  const playing = Number(phase) === 1 && who !== "watching";
  $("peek").disabled = !playing && Number(phase) !== 2;
  $("chainseal").disabled = !playing;
  $("reveal").disabled = false;
  return { phase: Number(phase), lot: Number(lot) };
}

$("connect").onclick = async () => {
  try {
    if (!window.ethereum) return say("chainstate", "No wallet found in this browser. Install MetaMask or Rabby, then come back.");
    if (!cfg.contract) return say("chainstate", "The contract address is not set yet. Practice mode above plays the same rules.");
    await window.ethereum.request({ method: "wallet_switchEthereumChain", params: [{ chainId: "0xaa36a7" }] });
    const provider = new window.ethers.BrowserProvider(window.ethereum);
    signer = await provider.getSigner();
    me = await signer.getAddress();
    market = new window.ethers.Contract(cfg.contract, ABI, signer);
    ["create", "join", "load"].forEach((i) => ($(i).disabled = false));
    say("chainstate", `Connected as <code>${me}</code> on Sepolia. Create a game, or enter a game number.`);
  } catch (e) { fail("chainstate", e); }
};

$("create").onclick = async () => {
  try {
    say("chainstate", "Opening your stall.");
    const receipt = await (await market.createGame()).wait();
    const log = receipt.logs.map((l) => { try { return market.interface.parseLog(l); } catch { return null; } })
      .find((l) => l && l.name === "GameCreated");
    $("gameid").value = log ? log.args.gameId.toString() : ((await market.nextGameId()) - 1n).toString();
    await refresh();
  } catch (e) { fail("chainstate", e); }
};

$("join").onclick = async () => {
  try { say("chainstate", "Taking the seat across the table. The first lot is dealt in this transaction.");
    await (await market.joinGame(gameId())).wait(); await refresh();
  } catch (e) { fail("chainstate", e); }
};
$("load").onclick = () => refresh().catch((e) => fail("chainstate", e));

$("peek").onclick = async () => {
  try {
    const instance = await fheInstance();
    const id = gameId();
    const handles = [await market.myValue(id), await market.myPurse(id), await market.myProfit(id)];
    const keypair = instance.generateKeypair();
    const start = Math.floor(Date.now() / 1000);
    const eip712 = instance.createEIP712(keypair.publicKey, [cfg.contract], start, 1);
    const signature = await signer.signTypedData(eip712.domain,
      { UserDecryptRequestVerification: eip712.types.UserDecryptRequestVerification }, eip712.message);
    const clear = await instance.userDecrypt(
      handles.map((handle) => ({ handle, contractAddress: cfg.contract })),
      keypair.privateKey, keypair.publicKey, signature.replace("0x", ""), [cfg.contract], me, start, 1);
    const [value, purse, profit] = handles.map((h) => clear[h]);
    say("privatestate", `Only you can see this. This lot is worth <b>${value}</b> to you. Purse <b>${purse}</b>. Profit so far <b>${profit}</b>.`);
  } catch (e) { fail("privatestate", e); }
};

$("chainseal").onclick = async () => {
  try {
    const instance = await fheInstance();
    const amount = Math.max(0, Math.min(180, Number($("chainbid").value)));
    say("chainresult", "Sealing your bid in this browser, then sending only the ciphertext.");
    const enc = await instance.createEncryptedInput(cfg.contract, me).add16(amount).encrypt();
    await (await market.sealBid(gameId(), enc.handles[0], enc.inputProof, Number($("chaintalk").value))).wait();
    say("chainresult", "Bid sealed onchain. If that was the second bid, the lot has already settled and the next one is dealt.");
    await refresh();
  } catch (e) { fail("chainresult", e); }
};

$("reveal").onclick = async () => {
  try {
    const instance = await fheInstance();
    const id = gameId();
    const { phase } = await refresh();
    const lines = [];
    for (let lot = 0; lot < 5; lot++) {
      const handle = await market.winnerCode(id, lot);
      if (/^0x0+$/.test(handle)) continue;
      const { clearValues } = await instance.publicDecrypt([handle]);
      const code = Number(clearValues[handle]);
      lines.push(`Lot ${lot + 1}, ${window.SHINE_LOTS[lot].name}: <b>${["nobody, equal bids", "host", "guest"][code]}</b>.`);
    }
    if (phase === 2) {
      const [h, g] = await market.finalProfits(id);
      const { clearValues } = await instance.publicDecrypt([h, g]);
      lines.push(`Final profit: <b>host ${clearValues[h]}</b>, <b>guest ${clearValues[g]}</b>. Every bid and every value stays sealed.`);
    }
    say("chainresult", lines.join("<br>") || "No lot has settled yet.");
  } catch (e) { fail("chainresult", e); }
};
