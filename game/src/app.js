// BotArena screens: Arena live duel, Replay, Leaderboard, Compare, Developer.
// Every screen is driven by BotArenaEngine (src/duel-engine.js) and the
// developer interface (src/bot-interface-and-duel-log-json.js) — no hard-coded results.
"use strict";
const E = BotArenaEngine;
const Dev = BotArenaDeveloper;
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

function fillBotSelect(el, selectedId) {
  el.innerHTML = E.BOTS.map((b) =>
    `<option value="${b.id}"${b.id === selectedId ? " selected" : ""}>${esc(E.botLabel(b))}</option>`).join("");
}
function refreshBotSelects() {
  ["selA", "repA", "cmpX"].forEach((id) => fillBotSelect($(id), $(id).value || (id === "cmpX" ? "taktik-v1" : "taktik")));
  ["selB", "repB", "cmpY"].forEach((id) => fillBotSelect($(id), $(id).value || (id === "cmpY" ? "taktik" : "sprint")));
  $("botList").textContent = E.BOTS.map((b) => E.botLabel(b) + " — " + b.blurb).join(" ");
}
refreshBotSelects();

// ---- tabs -----------------------------------------------------------------
function showScreen(name) {
  document.querySelectorAll(".screen").forEach((s) => s.classList.toggle("on", s.id === "screen-" + name));
  document.querySelectorAll("#tabs button").forEach((b) => {
    b.classList.toggle("on", b.dataset.screen === name);
    b.setAttribute("aria-pressed", b.dataset.screen === name ? "true" : "false");
  });
}
$("tabs").addEventListener("click", (ev) => { if (ev.target.dataset.screen) showScreen(ev.target.dataset.screen); });

// ---- shared duel state ------------------------------------------------------
let duel = null;      // current arena duel log
let step = 0;         // events revealed in the arena (0..60)
let timer = null;
function stateAt(log, revealed) {
  // Scores/capacity for bot A and B after `revealed` events (both halves).
  let scoreA = 0, scoreB = 0, capA = E.START_CAPACITY, capB = E.START_CAPACITY;
  for (let i = 0; i < revealed; i++) {
    const e = log.events[i];
    const seat1IsA = e.half === 1;
    scoreA = seat1IsA ? scoreA + (e.winnerSeat === 1 ? e.profit : 0) : scoreA + (e.winnerSeat === 2 ? e.profit : 0);
    scoreB = seat1IsA ? scoreB + (e.winnerSeat === 2 ? e.profit : 0) : scoreB + (e.winnerSeat === 1 ? e.profit : 0);
    if (i === 29 || i === revealed - 1) { // capacity shown is the current playing's
      capA = seat1IsA ? e.capacityAfter[0] : e.capacityAfter[1];
      capB = seat1IsA ? e.capacityAfter[1] : e.capacityAfter[0];
    }
  }
  if (revealed === 30) { capA = E.START_CAPACITY; capB = E.START_CAPACITY; } // second playing resets
  return { scoreA, scoreB, capA, capB };
}
function bidHtml(bid, valid, won, revealed) {
  if (!revealed) return `<span class="lost">bid hidden…</span>`;
  if (bid === null || bid === undefined) return `<span class="pass">PASS</span>`;
  return `<span class="${won ? "won" : "lost"}">bid ${bid}${valid ? "" : " ✗ invalid"}${won ? " ★ wins" : ""}</span>`;
}
function botCard(el, bot, seat, score, capacity, bid, valid, won, revealed, leading) {
  el.className = "bot " + (seat === "A" ? "a" : "b") + (leading ? " winning" : "");
  el.innerHTML = `<div class="seat">Bot ${seat} · ${revealed && duel && step > 30 ? "Seat " + (seat === "A" ? 2 : 1) + " (swapped)" : "Seat " + (seat === "A" ? 1 : 2)}</div>
    <div class="name">${esc(E.botLabel(bot))}</div><div class="blurb">${esc(bot.blurb)}</div>
    <div class="score">${score}<small> duel points so far</small></div>
    <div class="mut">Capacity left: <b>${capacity} / ${E.START_CAPACITY}</b></div>
    <div class="capbar"><div class="capfill" style="width:${capacity / E.START_CAPACITY * 100}%"></div></div>
    <div class="bid">${bidHtml(bid, valid, won, revealed)}</div>`;
}
function renderArena() {
  const botA = E.botById(duel.botA), botB = E.botById(duel.botB);
  const st = stateAt(duel, step);
  const cur = step > 0 ? duel.events[step - 1] : null;
  const next = step < 60 ? duel.events[step] : null;
  const shown = cur || next;
  const aSeat1 = shown.half === 1;
  botCard($("cardA"), botA, "A", st.scoreA, st.capA,
    cur ? (aSeat1 ? cur.bid1 : cur.bid2) : null, cur ? (aSeat1 ? cur.valid1 : cur.valid2) : false,
    cur && cur.winnerSeat === (aSeat1 ? 1 : 2), !!cur, st.scoreA > st.scoreB);
  botCard($("cardB"), botB, "B", st.scoreB, st.capB,
    cur ? (aSeat1 ? cur.bid2 : cur.bid1) : null, cur ? (aSeat1 ? cur.valid2 : cur.valid1) : false,
    cur && cur.winnerSeat === (aSeat1 ? 2 : 1), !!cur, st.scoreB > st.scoreA);
  $("orderCard").innerHTML = `<div class="n">${shown.half === 1 ? "First playing" : "Second playing · seats swapped"}</div>
    <div class="big">Order ${shown.index + 1} / 30</div>
    <div class="pips">${"●".repeat(shown.size)}${"○".repeat(5 - shown.size)}</div>
    <div class="sub">size <b>${shown.size} units</b> · ceiling <b>${shown.ceiling} pts</b><br>cost ${shown.cost} pts (3/unit) · ${shown.cost < shown.ceiling
      ? `valid bid <b>${shown.cost + 1}–${shown.ceiling}</b>`
      : `<b>no valid bid exists</b> (cost ≥ ceiling) — both must pass`}</div>
    <div class="sub" style="margin-top:8px">${step} / 60 orders revealed</div>`;
  $("arenaReason").innerHTML = cur ? `<b>Why:</b> ${esc(cur.reason)}`
    : `<b>Sealed bids:</b> both bots bid hidden on order 1 — press Step to reveal.`;
  // Both playings stay visible: the same 30 orders, then seats swapped with
  // capacity reset to 24. Chip colour = who won the order (A, B, or nobody).
  for (const half of [1, 2]) {
    $("stripLabel" + half).innerHTML = half === 1
      ? `<b>1st playing</b> — A is Seat 1 (wins ties):`
      : `<b>2nd playing, seats swapped</b> — B is Seat 1 (wins ties), capacity reset to 24:`;
    $("strip" + half).innerHTML = duel.events.filter((e) => e.half === half).map((e, i) => {
      const globalIdx = (half - 1) * 30 + i;
      const cls = globalIdx >= step ? "" : e.winnerSeat === 0 ? "none"
        : (half === 1) === (e.winnerSeat === 1) ? "wa" : "wb";
      return `<i class="${cls}${globalIdx === step - 1 ? " cur" : ""}" title="Order ${i + 1}: size ${e.size}, ceiling ${e.ceiling}">${i + 1}</i>`;
    }).join("");
  }
  $("arenaSeed").textContent = duel.seed;
  $("arenaHash").textContent = duel.hash;
  $("arenaFinal").innerHTML = step === 60
    ? (duel.winner === "draw" ? `Draw ${st.scoreA} – ${st.scoreB}`
      : `🏆 ${esc(E.botLabel(E.botById(duel.winner)))} wins the duel ${Math.max(st.scoreA, st.scoreB)} – ${Math.min(st.scoreA, st.scoreB)}`)
    : "";
}
function newDuel() {
  stopPlay();
  duel = E.runDuel($("selA").value, $("selB").value, $("seedIn").value || "arena-42");
  step = 0; renderArena();
}
function stopPlay() { if (timer) { clearInterval(timer); timer = null; $("btnPlay").textContent = "Play"; } }
$("btnNew").onclick = newDuel;
$("btnStep").onclick = () => { step = Math.min(60, step + 1); renderArena(); };
$("btnBack").onclick = () => { step = Math.max(0, step - 1); renderArena(); };
$("btnEnd").onclick = () => { step = 60; renderArena(); };
$("btnPlay").onclick = () => {
  if (timer) return stopPlay();
  if (step >= 60) step = 0;
  $("btnPlay").textContent = "Pause";
  timer = setInterval(() => { step++; renderArena(); if (step >= 60) stopPlay(); }, 650);
};

// ---- replay -----------------------------------------------------------------
let replay = null, replayStep = 0, replayTimer = null;
function renderReplay() {
  $("replaySeedBig").textContent = replay.seed;
  $("replayHash").textContent = replay.hash;
  const cur = replayStep > 0 ? replay.events[replayStep - 1] : null;
  const botA = E.botById(replay.botA), botB = E.botById(replay.botB);
  $("replayFinal").innerHTML = replay.winner === "draw"
    ? `Finished duel: draw ${replay.totals.botA} – ${replay.totals.botB} over both playings`
    : `Finished duel: <b>${esc(E.botLabel(E.botById(replay.winner)))}</b> wins ` +
      `${Math.max(replay.totals.botA, replay.totals.botB)} – ${Math.min(replay.totals.botA, replay.totals.botB)} ` +
      `(${esc(botA.name)} ${replay.totals.botA} · ${esc(botB.name)} ${replay.totals.botB}, both playings)`;
  $("replayReason").innerHTML = cur
    ? `<b>Order ${cur.index + 1} (${cur.half === 1 ? "first playing" : "seats swapped"}):</b> ${esc(cur.reason)}`
    : `<b>Replay ready:</b> step through all 60 orders (30 + 30 swapped).`;
  // Show a window of orders around the stepped-to one, so the highlighted
  // row is always on screen — including in the second, seats-swapped playing.
  const curIdx = Math.max(0, replayStep - 1);
  const start = Math.max(0, Math.min(curIdx - 3, 60 - 9));
  const windowEvents = replay.events.slice(start, start + 9);
  $("replayWindow").textContent = `Orders ${start + 1}–${start + windowEvents.length} of 60` +
    (cur ? ` · stepped to order ${cur.index + 1} of the ${cur.half === 1 ? "first" : "second (seats swapped)"} playing` : "");
  const cumulative = E.cumulativeScores(replay); // both playings, Bot A then Bot B
  const rows = windowEvents.map((e) => { const i = (e.half - 1) * 30 + e.index;
    const s1 = E.botById(e.seat1Bot), s2 = E.botById(e.seat2Bot);
    const win = e.winnerSeat === 0 ? "nobody" : esc((e.winnerSeat === 1 ? s1 : s2).name) + " +" + e.profit;
    return `<tr class="${i === replayStep - 1 ? "cur" : ""}"><td>${e.half === 1 ? "1st" : "2nd"}</td><td>${e.index + 1}</td>
      <td class="num">${e.size} units · ceil ${e.ceiling} · cost ${e.cost}</td>
      <td class="num">${esc(s1.name)} (Seat 1): ${e.bid1 === null ? "pass" : e.bid1}</td>
      <td class="num">${esc(s2.name)} (Seat 2): ${e.bid2 === null ? "pass" : e.bid2}</td>
      <td>${win}</td><td class="num">cap ${e.capacityAfter[0]} / ${e.capacityAfter[1]}</td>
      <td class="num">${cumulative[i][0]} – ${cumulative[i][1]}</td></tr>`;
  }).join("");
  $("replayTable").innerHTML = `<tr><th>Playing</th><th>#</th><th>Order</th><th>Seat 1 bid</th><th>Seat 2 bid</th><th>Winner</th>` +
    `<th>Capacity (Seat 1 / Seat 2)</th><th>Duel score (${esc(botA.name)} – ${esc(botB.name)})</th></tr>` + rows;
}
function openReplay() {
  replay = E.runDuel($("repA").value, $("repB").value, $("replaySeed").value || "arena-42");
  replayStep = 0; renderReplay();
}
$("btnReplay").onclick = openReplay;
$("repStep").onclick = () => { replayStep = Math.min(60, replayStep + 1); renderReplay(); };
$("repBack").onclick = () => { replayStep = Math.max(0, replayStep - 1); renderReplay(); };
$("repPlay").onclick = () => {
  if (replayTimer) { clearInterval(replayTimer); replayTimer = null; $("repPlay").textContent = "Play"; return; }
  if (replayStep >= 60) replayStep = 0;
  $("repPlay").textContent = "Pause";
  replayTimer = setInterval(() => { replayStep++; renderReplay();
    if (replayStep >= 60) { clearInterval(replayTimer); replayTimer = null; $("repPlay").textContent = "Play"; } }, 500);
};

// ---- leaderboard --------------------------------------------------------------
function renderLeaderboard() {
  const seeds = ["101", "102", "103", "104", "105"];
  const { table, pairs } = E.runLeaderboard(seeds);
  $("lbMeta").textContent = `${E.BOTS.length} bots · every pair duels on seeds ${seeds.join(", ")} · each duel plays the sequence twice with seats swapped · ranked by league points (3 per win, 1 per draw), then average score. Avg margin is own minus opponent score per duel — a high bidder can average a big score and still lose, so points come first.`;
  const maxPoints = Math.max(...table.map((r) => r.points), 1);
  $("lbTable").innerHTML = `<tr><th>#</th><th>Bot</th><th>W</th><th>D</th><th>L</th><th>League points</th><th>Avg score</th><th>Avg margin</th><th>Style</th></tr>` +
    table.map((r, i) => `<tr><td>${i + 1}</td><td><b>${esc(E.botLabel(r.bot))}</b></td><td>${r.wins}</td><td>${r.draws}</td>
      <td>${r.losses}</td><td><b>${r.points}</b> <span class="ptsbar"><span style="width:${r.points / maxPoints * 100}%"></span></span></td>
      <td class="num">${r.avgScore.toFixed(1)}</td>
      <td class="num ${r.avgMargin >= 0 ? "good" : "bad"}">${r.avgMargin >= 0 ? "+" : ""}${r.avgMargin.toFixed(1)}</td>
      <td class="mut" title="${esc(r.bot.blurb)}">${esc(r.bot.blurb)}</td></tr>`).join("");
  // Head-to-head matrix: cell = duels the row bot won against the column bot
  // (of the seeds played); the diagonal is empty. Draws are in the W/D/L above.
  const winsVs = new Map();
  for (const p of pairs) { winsVs.set(p.a + "|" + p.b, p.aWins); winsVs.set(p.b + "|" + p.a, p.bWins); }
  $("pairTable").innerHTML = `<tr><th>Row bot won ↓ vs →</th>` +
    E.BOTS.map((b) => `<th>${esc(b.name)} v${esc(b.version)}</th>`).join("") + `</tr>` +
    E.BOTS.map((row) => `<tr><td><b>${esc(E.botLabel(row))}</b></td>` + E.BOTS.map((col) =>
      row.id === col.id ? `<td class="mut">—</td>`
        : `<td class="num">${winsVs.get(row.id + "|" + col.id)} / ${seeds.length}</td>`).join("") + `</tr>`).join("");
}

// ---- version comparison ---------------------------------------------------------
function renderCompare() {
  const seeds = $("cmpSeeds").value.split(",").map((s) => s.trim()).filter(Boolean);
  const opponents = ["sprint", "marge", "zufall"];
  const cmp = E.compareVersions($("cmpX").value, $("cmpY").value, opponents, seeds);
  const diff = cmp.yTotal - cmp.xTotal;
  const max = Math.max(cmp.xTotal, cmp.yTotal, 1);
  const bar = (label, total, color) => `<div class="diffbar"><span style="width:190px"><b>${esc(label)}</b></span>
    <div class="bar" style="width:${total / max * 520}px;background:${color}"></div><span class="num">${total} pts</span></div>`;
  $("compareOut").innerHTML = `
    <p class="mut">${esc(E.botLabel(cmp.x))} (X) and ${esc(E.botLabel(cmp.y))} (Y) each face the same three opponents
      (${opponents.map((o) => esc(E.botById(o).name)).join(", ")}) on the same seeds (${seeds.join(", ")}) — identical orders, only the version changes.</p>
    ${bar("X · " + E.botLabel(cmp.x), cmp.xTotal, "var(--a)")}${bar("Y · " + E.botLabel(cmp.y), cmp.yTotal, "var(--b)")}
    <p class="final">${diff === 0 ? "Dead even" : esc(E.botLabel(diff > 0 ? cmp.y : cmp.x)) + " ahead by " + Math.abs(diff) + " points"}</p>
    <table><tr><th>Opponent</th><th>X total</th><th>Y total</th><th>Difference (Y − X)</th><th>Orders where result changed</th></tr>
    ${cmp.runs.map((r) => `<tr><td>${esc(E.botLabel(r.opponent))}</td><td class="num">${r.xTotal}</td><td class="num">${r.yTotal}</td>
      <td class="num ${r.yTotal - r.xTotal >= 0 ? "good" : "bad"}">${r.yTotal - r.xTotal >= 0 ? "+" : ""}${r.yTotal - r.xTotal}</td>
      <td>${r.changed.length}</td></tr>`).join("")}</table>
    <h3>Orders where the result changed <span class="mut">(winner flips first, then biggest profit change)</span></h3>
    <div class="scroll"><table><tr><th>Opponent</th><th>Seed</th><th>Playing</th><th>Order</th><th>X bid → outcome</th><th>Y bid → outcome</th><th>Profit Δ (Y − X)</th></tr>
    ${cmp.runs.flatMap((r) => r.changed.map((c) => ({ r, c })))
      .sort((p, q) => (q.c.xWon !== q.c.yWon) - (p.c.xWon !== p.c.yWon) ||
        Math.abs(q.c.yProfit - q.c.xProfit) - Math.abs(p.c.yProfit - p.c.xProfit))
      .map(({ r, c }) => `<tr><td>${esc(r.opponent.name)}</td><td class="num">${esc(c.seed)}</td>
      <td>${c.half === 1 ? "1st" : "2nd (swapped)"}</td><td class="num">#${c.index + 1} · ${c.size} units · ceil ${c.ceiling}</td>
      <td class="num">${c.xBid === null ? "pass" : c.xBid} → ${c.xWon ? "won ★ +" + c.xProfit : "lost"}</td>
      <td class="num">${c.yBid === null ? "pass" : c.yBid} → ${c.yWon ? "won ★ +" + c.yProfit : "lost"}</td>
      <td class="num ${c.yProfit - c.xProfit >= 0 ? "good" : "bad"}">${c.yProfit - c.xProfit >= 0 ? "+" : ""}${c.yProfit - c.xProfit}</td></tr>`).join("") ||
      `<tr><td colspan="7">No order's result changed on these seeds.</td></tr>`}
    </table></div>`;
}
$("btnCompare").onclick = renderCompare;

// ---- developer: export / import ---------------------------------------------------
$("btnExport").onclick = () => { $("logText").value = Dev.exportDuelLogJson(duel); $("importMsg").textContent = "Exported seed " + duel.seed + " · hash " + duel.hash; };
$("btnRegister").onclick = () => {
  try {
    const bot = Dev.registerBot(Dev.exampleBot);
    refreshBotSelects(); renderLeaderboard();
    $("registerMsg").innerHTML = `<span class="good">✓ ${esc(E.botLabel(bot))} registered — it now appears in Arena, Replay, Leaderboard and Compare.</span>`;
  } catch (err) { $("registerMsg").innerHTML = `<span class="bad">✗ ${esc(err.message)}</span>`; }
};
$("btnImport").onclick = () => {
  try {
    const log = Dev.importDuelLogJson($("logText").value);
    duel = log; step = 60;
    $("selA").value = log.botA; $("selB").value = log.botB; $("seedIn").value = log.seed;
    renderArena(); showScreen("arena");
    $("importMsg").innerHTML = `<span class="good">✓ Hash verified, log replays from seed ${esc(log.seed)}.</span>`;
  } catch (err) { $("importMsg").innerHTML = `<span class="bad">✗ ${esc(err.message)}</span>`; }
};

// ---- keyboard: arrow keys step the visible duel/replay ---------------------
document.addEventListener("keydown", (ev) => {
  if (ev.key !== "ArrowRight" && ev.key !== "ArrowLeft") return;
  if (/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return;
  const dir = ev.key === "ArrowRight" ? 1 : -1;
  if ($("screen-arena").classList.contains("on")) {
    step = Math.max(0, Math.min(60, step + dir)); renderArena(); ev.preventDefault();
  } else if ($("screen-replay").classList.contains("on")) {
    replayStep = Math.max(0, Math.min(60, replayStep + dir)); renderReplay(); ev.preventDefault();
  }
});

// ---- boot + screenshot states (?shot=arena|replay|leaderboard|compare) -------------
newDuel(); openReplay(); renderLeaderboard(); renderCompare();
const shot = new URLSearchParams(location.search).get("shot");
if (shot === "arena") { step = 12; renderArena(); showScreen("arena"); }
else if (shot === "replay") { replayStep = 34; renderReplay(); showScreen("replay"); }
else if (shot === "leaderboard") showScreen("leaderboard");
else if (shot === "compare") showScreen("compare");
else if (shot === "developer") showScreen("developer");
