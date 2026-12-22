// BotArena duel engine: sealed-bid delivery orders, deterministic from a seed.
// Rules: 30 orders (size 1-5, ceiling 8-28), each bot starts each playing with
// 24 capacity, cost is 3 points per unit, a valid bid is an integer above cost
// and at most the ceiling with enough capacity left, the lowest valid bid wins
// (Seat 1 wins ties), the winner spends capacity and earns bid minus cost, and
// the same order sequence is played twice with the seats swapped.
"use strict";

const BotArenaEngine = (() => {
  const ORDERS_PER_DUEL = 30;
  const START_CAPACITY = 24;
  const COST_PER_UNIT = 3;
  const TIE_SEAT = 1; // fixed seat priority: Seat 1 wins equal bids

  // --- deterministic randomness (same seed -> same orders, bids and log) ---
  function hashSeed(text) {
    let h = 2166136261 >>> 0;
    const s = String(text);
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }
  function mulberry32(seedNumber) {
    let a = seedNumber >>> 0;
    return function nextRandom() {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function randomFor(seed, botId, seat, orderIndex) {
    return mulberry32(hashSeed(seed + "|" + botId + "|" + seat + "|" + orderIndex))();
  }

  function ordersFromSeed(seed) {
    const rand = mulberry32(hashSeed("orders|" + seed));
    const orders = [];
    for (let i = 0; i < ORDERS_PER_DUEL; i++) {
      orders.push({
        index: i,
        size: 1 + Math.floor(rand() * 5), // 1..5 capacity units
        ceiling: 8 + Math.floor(rand() * 21), // 8..28 points
      });
    }
    return orders;
  }

  // --- bot interface -------------------------------------------------------
  // A bot is { id, name, version, blurb, bid(state) } where state is exactly
  // what a bot may see: { orderIndex, ordersLeft, size, ceiling, cost,
  // capacity, seat, random } and bid returns an integer bid or null to pass.
  function clampBid(wanted, state) {
    const low = state.cost + 1;
    if (state.capacity < state.size || low > state.ceiling) return null;
    return Math.max(low, Math.min(state.ceiling, Math.round(wanted)));
  }
  const BOTS = [
    {
      id: "sprint", name: "Sprint", version: "1.0",
      blurb: "Bids cost+1 or cost+2 to win volume before capacity runs out.",
      bid(state) {
        return clampBid(state.cost + (state.size >= 4 ? 2 : 1), state);
      },
    },
    {
      id: "marge", name: "Marge", version: "1.0",
      blurb: "Bids for margin: asks most of the ceiling, passes thin orders.",
      bid(state) {
        if (state.ceiling - state.cost < 4) return null;
        return clampBid(state.cost + Math.ceil((state.ceiling - state.cost) * 0.72), state);
      },
    },
    {
      id: "taktik", name: "Taktik", version: "2.0",
      blurb: "Adapts to remaining capacity and orders left: cheap when rich, picky when scarce.",
      bid(state) {
        const scarcity = state.capacity / Math.max(1, state.ordersLeft);
        const room = state.ceiling - state.cost;
        if (room < 1) return null;
        if (scarcity < 0.55 && room < 6) return null; // save capacity for better orders
        const share = scarcity > 1.1 ? 0.18 : scarcity > 0.7 ? 0.38 : 0.58;
        return clampBid(state.cost + Math.max(1, Math.round(room * share)), state);
      },
    },
    {
      id: "taktik-v1", name: "Taktik", version: "1.0",
      blurb: "Older Taktik: fixed mid bid, no scarcity check (for version comparison).",
      bid(state) {
        return clampBid(state.cost + Math.max(1, Math.round((state.ceiling - state.cost) * 0.45)), state);
      },
    },
    {
      id: "zufall", name: "Zufall-fix", version: "1.0",
      blurb: "Seeded pseudo-random bid between cost+1 and the ceiling; same seed, same bids.",
      bid(state) {
        const low = state.cost + 1;
        if (state.capacity < state.size || low > state.ceiling) return null;
        return low + Math.floor(state.random * (state.ceiling - low + 1));
      },
    },
    {
      id: "sparsam", name: "Sparsam", version: "1.0",
      blurb: "Only takes small, rich orders; hoards capacity for the endgame.",
      bid(state) {
        const room = state.ceiling - state.cost;
        if (state.size > 3 && state.ordersLeft > 6) return null;
        if (room < 5 && state.ordersLeft > 4) return null;
        return clampBid(state.cost + Math.max(1, Math.round(room * 0.3)), state);
      },
    },
    {
      id: "waage", name: "Waage", version: "1.0",
      blurb: "Balances profit per unit: bids so each unit earns about the same.",
      bid(state) {
        const perUnit = state.ordersLeft > 15 ? 1.4 : 1.0;
        return clampBid(state.cost + Math.max(1, Math.round(state.size * perUnit)), state);
      },
    },
  ];
  const botById = (id) => BOTS.find((b) => b.id === id) || BOTS[0];
  const botLabel = (bot) => bot.name + " v" + bot.version;

  // --- one playing of the sequence (seat1 vs seat2), then the swapped one --
  function isValidBid(bid, order, capacity) {
    return Number.isInteger(bid) && bid > COST_PER_UNIT * order.size &&
      bid <= order.ceiling && capacity >= order.size;
  }
  function playHalf(orders, seat1Bot, seat2Bot, seed, half) {
    const bots = [seat1Bot, seat2Bot];
    const capacity = [START_CAPACITY, START_CAPACITY];
    const score = [0, 0];
    const events = orders.map((order) => {
      const cost = COST_PER_UNIT * order.size;
      const bids = bots.map((bot, i) => bot.bid({
        orderIndex: order.index,
        ordersLeft: ORDERS_PER_DUEL - order.index,
        size: order.size,
        ceiling: order.ceiling,
        cost,
        capacity: capacity[i],
        seat: i + 1,
        random: randomFor(seed, bot.id, i + 1, order.index + half * ORDERS_PER_DUEL),
      }));
      const valid = bids.map((bid, i) => isValidBid(bid, order, capacity[i]));
      let winnerSeat = 0; // 0 = nobody, 1 = seat 1, 2 = seat 2
      if (valid[0] && valid[1]) winnerSeat = bids[0] <= bids[1] ? TIE_SEAT : 2;
      else if (valid[0]) winnerSeat = 1;
      else if (valid[1]) winnerSeat = 2;
      let profit = 0;
      if (winnerSeat > 0) {
        profit = bids[winnerSeat - 1] - cost;
        capacity[winnerSeat - 1] -= order.size;
        score[winnerSeat - 1] += profit;
      }
      return {
        half, index: order.index, size: order.size, ceiling: order.ceiling, cost,
        seat1Bot: seat1Bot.id, seat2Bot: seat2Bot.id,
        bid1: bids[0], bid2: bids[1], valid1: valid[0], valid2: valid[1],
        winnerSeat, profit,
        capacityAfter: capacity.slice(), scoreAfter: score.slice(),
        reason: reasonFor(bids, valid, winnerSeat, bots, order, cost),
      };
    });
    return { events, score, capacity };
  }
  function reasonFor(bids, valid, winnerSeat, bots, order, cost) {
    const fmt = (i) => bids[i] === null || bids[i] === undefined
      ? bots[i].name + " passes"
      : bots[i].name + " bids " + bids[i] + (valid[i] ? "" : " (invalid: " +
        (!Number.isInteger(bids[i]) ? "not a whole number"
          : bids[i] <= cost ? "not above cost " + cost
          : bids[i] > order.ceiling ? "above ceiling " + order.ceiling
          : "not enough capacity") + ")");
    if (winnerSeat === 0) return fmt(0) + "; " + fmt(1) + " — no valid bid, order goes to nobody.";
    const w = winnerSeat - 1, l = 1 - w;
    if (valid[l] && bids[0] === bids[1])
      return "Equal bids " + bids[0] + " — fixed seat priority: Seat 1 (" + bots[0].name + ") wins, profit " + (bids[w] - cost) + ".";
    if (!valid[l])
      return fmt(w) + " wins unopposed (" + fmt(l) + "), profit " + (bids[w] - cost) + ".";
    return bots[w].name + " bid " + bids[w] + " undercuts " + bots[l].name + " at " + bids[l] +
      " — lowest valid bid wins, profit " + (bids[w] - cost) + ".";
  }

  function runDuel(botAId, botBId, seed) {
    const botA = botById(botAId), botB = botById(botBId);
    const orders = ordersFromSeed(seed);
    const first = playHalf(orders, botA, botB, seed, 1); // A in Seat 1
    const second = playHalf(orders, botB, botA, seed, 2); // seats swapped
    const totalA = first.score[0] + second.score[1];
    const totalB = first.score[1] + second.score[0];
    const log = {
      app: "BotArena", version: 1, seed: String(seed),
      botA: botA.id, botB: botB.id, tieSeat: TIE_SEAT,
      orders, events: first.events.concat(second.events),
      totals: { botA: totalA, botB: totalB }, // keyed by side, so A-vs-A duels keep both totals
      winner: totalA === totalB ? "draw" : totalA > totalB ? botA.id : botB.id,
    };
    log.hash = duelLogHash(log);
    return log;
  }
  function duelLogHash(log) {
    // The hash covers the whole outcome, not just the bids: profit, the
    // capacity and score after every order, and both duel totals.
    const canonical = JSON.stringify([log.seed, log.botA, log.botB, log.totals,
      log.events.map((e) => [e.half, e.index, e.size, e.ceiling, e.bid1, e.bid2,
        e.winnerSeat, e.profit, e.capacityAfter, e.scoreAfter])]);
    let h1 = 0xdeadbeef ^ hashSeed(canonical), h2 = 0x41c6ce57 ^ hashSeed(canonical + "#");
    for (let i = 0; i < canonical.length; i++) {
      const ch = canonical.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (h2 >>> 0).toString(16).padStart(8, "0") + (h1 >>> 0).toString(16).padStart(8, "0");
  }

  // Cumulative duel score (Bot A, Bot B) after each of the 60 events,
  // across BOTH playings — unlike event.scoreAfter, which is per playing
  // and resets when the seats swap. The last entry equals log.totals.
  function cumulativeScores(log) {
    let scoreA = 0, scoreB = 0;
    return log.events.map((e) => {
      if (e.winnerSeat > 0) {
        const winnerIsA = (e.half === 1) === (e.winnerSeat === 1);
        if (winnerIsA) scoreA += e.profit; else scoreB += e.profit;
      }
      return [scoreA, scoreB];
    });
  }

  // --- leaderboard: round-robin, every pair, both seats, fixed seeds -------
  function runLeaderboard(seeds) {
    const rows = new Map(BOTS.map((b) => [b.id,
      { bot: b, wins: 0, draws: 0, losses: 0, points: 0, scoreSum: 0, marginSum: 0, duels: 0 }]));
    const pairs = [];
    for (let i = 0; i < BOTS.length; i++) for (let j = i + 1; j < BOTS.length; j++) {
      const a = BOTS[i], b = BOTS[j];
      const pair = { a: a.id, b: b.id, aWins: 0, draws: 0, bWins: 0 };
      for (const seed of seeds) {
        const log = runDuel(a.id, b.id, seed); // each duel already plays both seats
        const ra = rows.get(a.id), rb = rows.get(b.id);
        ra.duels++; rb.duels++;
        ra.scoreSum += log.totals.botA; rb.scoreSum += log.totals.botB;
        // Margin (own minus opponent) alongside raw score: a high bidder
        // can post a big average score and still lose most duels, so the
        // leaderboard shows both and ranks by league points first.
        ra.marginSum += log.totals.botA - log.totals.botB;
        rb.marginSum += log.totals.botB - log.totals.botA;
        if (log.winner === "draw") { ra.draws++; rb.draws++; ra.points++; rb.points++; pair.draws++; }
        else if (log.winner === a.id) { ra.wins++; rb.losses++; ra.points += 3; pair.aWins++; }
        else { rb.wins++; ra.losses++; rb.points += 3; pair.bWins++; }
      }
      pairs.push(pair);
    }
    const table = [...rows.values()]
      .map((r) => ({ ...r, avgScore: r.duels ? r.scoreSum / r.duels : 0,
        avgMargin: r.duels ? r.marginSum / r.duels : 0 }))
      .sort((x, y) => y.points - x.points || y.avgScore - x.avgScore || x.bot.name.localeCompare(y.bot.name));
    return { table, pairs, seeds };
  }

  // --- version comparison: X and Y vs the same opponents on the same seeds -
  function compareVersions(xId, yId, opponentIds, seeds) {
    const runs = opponentIds.map((oppId) => {
      const perSeed = seeds.map((seed) => {
        const xLog = runDuel(xId, oppId, seed);
        const yLog = runDuel(yId, oppId, seed);
        const changed = [];
        xLog.events.forEach((xe, k) => {
          const ye = yLog.events[k];
          // Compare from the version bot's point of view in each half.
          const xSeat = xe.half === 1 ? 1 : 2;
          const xBid = xSeat === 1 ? xe.bid1 : xe.bid2;
          const yBid = xSeat === 1 ? ye.bid1 : ye.bid2;
          const xWon = xe.winnerSeat === xSeat, yWon = ye.winnerSeat === xSeat;
          const xProfit = xWon ? xe.profit : 0, yProfit = yWon ? ye.profit : 0;
          // "Result changed" means the order's outcome changed: a different
          // winner, or the version bot winning it for a different profit.
          // A bid that moved but still lost changed nothing on that order.
          if (xWon !== yWon || xProfit !== yProfit) changed.push({
            seed, half: xe.half, index: xe.index, size: xe.size, ceiling: xe.ceiling,
            xBid, yBid, xWon, yWon, xProfit, yProfit,
          });
        });
        return { seed, xScore: xLog.totals.botA, yScore: yLog.totals.botA,
          oppVsX: xLog.totals.botB, oppVsY: yLog.totals.botB, changed };
      });
      const sum = (key) => perSeed.reduce((s, r) => s + r[key], 0);
      return { opponent: botById(oppId), perSeed,
        xTotal: sum("xScore"), yTotal: sum("yScore"), changed: perSeed.flatMap((r) => r.changed) };
    });
    return { x: botById(xId), y: botById(yId), seeds, runs,
      xTotal: runs.reduce((s, r) => s + r.xTotal, 0),
      yTotal: runs.reduce((s, r) => s + r.yTotal, 0) };
  }

  // Bot registration and duel-log JSON export/import live in
  // src/bot-interface-and-duel-log-json.js (BotArenaDeveloper).
  return { ORDERS_PER_DUEL, START_CAPACITY, COST_PER_UNIT, TIE_SEAT, BOTS,
    botById, botLabel, ordersFromSeed, isValidBid, runDuel, duelLogHash, cumulativeScores,
    runLeaderboard, compareVersions };
})();
if (typeof module !== "undefined" && module.exports) module.exports = BotArenaEngine;
