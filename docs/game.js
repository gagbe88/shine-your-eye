"use strict";
/* Practice mode. Same rules as contracts/ShineYourEye.sol, played in this tab
   against Mama Nkechi so a judge can feel the game in one minute with no wallet.
   The page says plainly that this is a simulation. The real game is on Sepolia. */

const LOTS = [
  { icon: "🪘", name: "The talking drum", story: "Old, loud, and somebody at every party in Surulere wants it by Friday." },
  { icon: "🧵", name: "A bale of Ankara", story: "First grade, the good print. Or so the man who sold it to the stall claims." },
  { icon: "🔋", name: "The generator that starts first pull", story: "Nobody has seen it fail. In this country that is close to a miracle." },
  { icon: "📱", name: "A phone with a perfect screen", story: "Clean body, strong battery, and a charger that is actually the original." },
  { icon: "👑", name: "The coral beads", story: "The last lot of the night. Weddings are coming and everybody knows it." },
];
const TALKS = ["Say nothing", "This one is mine", "Take it, I no want am", "Last price?"];
window.SHINE_LOTS = LOTS;
window.SHINE_TALKS = TALKS;

const $ = (id) => document.getElementById(id);
let s;
let myTalk = 0;

function draw() {
  return 40 + Math.floor(Math.random() * 64); // 40 to 103, same as the contract
}

/* Mama Nkechi shades her bid below her value, protects her purse early,
   spends it late, and her talk is only loosely connected to the truth. */
function mamaPlan() {
  const lotsLeft = 5 - s.lot;
  const appetite = s.mamaValue >= 85 ? 0.82 : s.mamaValue >= 65 ? 0.72 : 0.58;
  const late = lotsLeft <= 2 ? 1.12 : 1;
  let bid = Math.round(s.mamaValue * appetite * late * (0.88 + Math.random() * 0.24));
  bid = Math.max(0, Math.min(bid, s.mamaPurse, Math.ceil(s.mamaPurse / Math.max(1, lotsLeft - 1))));
  if (lotsLeft === 1) bid = Math.min(s.mamaPurse, Math.round(s.mamaValue * 0.9));
  const honest = Math.random() < 0.55;
  const strong = bid >= 48;
  const talk = honest ? (strong ? 1 : 2) : strong ? 2 : 1;
  return { bid, talk: Math.random() < 0.18 ? 3 : talk };
}

function newGame() {
  s = { lot: 0, purse: 180, profit: 0, mamaPurse: 180, mamaProfit: 0, over: false };
  $("ledger").innerHTML = "";
  $("again").hidden = true;
  $("seal").disabled = false;
  deal();
}

function deal() {
  s.value = draw();
  s.mamaValue = draw();
  s.plan = mamaPlan();
  const lot = LOTS[s.lot];
  $("lotcount").textContent = `Lot ${s.lot + 1} of 5`;
  $("lotdots").textContent = "●".repeat(s.lot) + "◐" + "○".repeat(4 - s.lot);
  $("loticon").textContent = lot.icon;
  $("lotname").textContent = lot.name;
  $("lotstory").textContent = lot.story;
  $("mamatalks").textContent =
    s.plan.talk === 0 ? "Mama Nkechi says nothing. That is also a move." : `Mama Nkechi: “${TALKS[s.plan.talk]}”`;
  $("myvalue").textContent = s.value;
  $("mypurse").textContent = s.purse;
  $("myprofit").textContent = s.profit;
  const slider = $("bid");
  slider.max = s.purse;
  slider.value = Math.min(s.purse, Math.round(s.value * 0.7));
  $("result").innerHTML = "";
  showBid();
}

function showBid() {
  const b = Number($("bid").value);
  $("bidshow").textContent = b;
  $("bidhint").textContent =
    b === 0
      ? "Sitting this one out keeps your purse for the lots that matter."
      : b > s.value
        ? "That is above what it is worth to you. You may win it and earn nothing."
        : `Win at this price and you keep ${s.value - b} cowries of profit. Lose and you pay nothing.`;
}

function seal() {
  if (s.over) return;
  const mine = Math.min(Number($("bid").value), s.purse);
  const hers = s.plan.bid;
  const lot = LOTS[s.lot];
  let line;
  if (mine > hers) {
    const gain = Math.max(s.value - mine, 0);
    s.purse -= mine;
    s.profit += gain;
    line = `<b>${lot.name}</b> is yours. You paid your sealed bid and kept ${gain} cowries of profit. Her bid stays sealed.`;
  } else if (hers > mine) {
    s.mamaPurse -= hers;
    s.mamaProfit += Math.max(s.mamaValue - hers, 0);
    line = `Mama Nkechi carries <b>${lot.name}</b> home. What she paid, you will never know.`;
  } else {
    line = `Equal bids. <b>${lot.name}</b> stays on the stall and nobody pays a cowrie.`;
  }
  const li = document.createElement("li");
  li.innerHTML = line;
  $("ledger").appendChild(li);
  s.lot += 1;

  if (s.lot >= 5) {
    s.over = true;
    $("seal").disabled = true;
    $("again").hidden = false;
    $("mypurse").textContent = s.purse;
    $("myprofit").textContent = s.profit;
    $("lotdots").textContent = "●●●●●";
    const verdict =
      s.profit > s.mamaProfit
        ? "You shine your eye well. Mama Nkechi is pretending not to be impressed."
        : s.profit < s.mamaProfit
          ? "Mama Nkechi wins the night. She has been doing this longer than both of us."
          : "Dead level. The stall closes with respect on both sides.";
    $("result").innerHTML =
      `The market closes. Final profit: <b>you ${s.profit}</b>, <b>Mama Nkechi ${s.mamaProfit}</b>. ${verdict} ` +
      `Notice what you still do not know: a single one of her bids.`;
  } else {
    deal();
    $("result").innerHTML = line;
  }
}

TALKS.forEach((t, i) => {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = t;
  b.className = i === 0 ? "on" : "";
  b.onclick = () => {
    myTalk = i;
    [...$("talks").children].forEach((c, j) => c.classList.toggle("on", j === i));
  };
  $("talks").appendChild(b);
});
$("bid").addEventListener("input", showBid);
$("seal").addEventListener("click", seal);
$("again").addEventListener("click", newGame);
newGame();
