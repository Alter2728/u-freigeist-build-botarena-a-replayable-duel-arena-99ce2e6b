// BotArena developer interface: define and register your own bot, and
// export / import a full duel log as JSON (hash-checked, replay-verified).
// A bot is { id, name, version, blurb, bid(state) }: bid receives only the
// visible state { orderIndex, ordersLeft, size, ceiling, cost, capacity,
// seat, random } and returns an integer bid above cost and at most the
// ceiling, or null to pass. `random` is seeded from the duel, so a bot that
// uses it stays deterministic: same seed, same bids, same log.
"use strict";

const BotArenaDeveloper = (() => {
  const E = typeof BotArenaEngine !== "undefined"
    ? BotArenaEngine : require("./duel-engine.js");

  function defineBot(spec) {
    if (!spec || typeof spec !== "object") throw new Error("A bot is an object { id, name, version, blurb, bid(state) }.");
    for (const field of ["id", "name", "version", "blurb"])
      if (typeof spec[field] !== "string" || !spec[field])
        throw new Error("Bot field '" + field + "' must be a non-empty string.");
    if (typeof spec.bid !== "function")
      throw new Error("Bot '" + spec.id + "' needs a bid(state) function returning an integer bid or null to pass.");
    return { id: spec.id, name: spec.name, version: spec.version, blurb: spec.blurb, bid: spec.bid };
  }

  // Registering makes the bot appear in Arena, Replay, Leaderboard and
  // Compare at once, because every screen reads the same BOTS list.
  function registerBot(spec) {
    const bot = defineBot(spec);
    if (E.BOTS.some((b) => b.id === bot.id))
      throw new Error("A bot with id '" + bot.id + "' is already registered.");
    E.BOTS.push(bot);
    return bot;
  }

  const exampleBot = defineBot({
    id: "cost-plus-two", name: "CostPlusTwo", version: "1.0",
    blurb: "Example developer bot: bids cost+2 whenever that is a valid bid.",
    bid(state) {
      if (state.capacity < state.size) return null; // not enough capacity left
      const wanted = state.cost + 2;                // must be above cost …
      return wanted <= state.ceiling ? wanted : null; // … and at most ceiling
    },
  });

  function exportDuelLogJson(log) { return JSON.stringify(log, null, 2); }

  // Import trusts nothing in the file: the hash must match the log, and the
  // log must replay exactly from its seed with the built-in bots — every
  // event, the order sequence, both totals and the duel winner.
  function importDuelLogJson(text) {
    const log = JSON.parse(text);
    if (!log || log.app !== "BotArena" || !Array.isArray(log.events) || log.events.length !== 60)
      throw new Error("Not a BotArena duel log (expected app BotArena with 60 events).");
    if (!E.BOTS.some((b) => b.id === log.botA) || !E.BOTS.some((b) => b.id === log.botB))
      throw new Error("Log names a bot that is not registered here: " + log.botA + " / " + log.botB + ".");
    const recomputed = E.duelLogHash(log);
    if (log.hash !== recomputed)
      throw new Error("Log hash mismatch: file says " + log.hash + ", recomputed " + recomputed + ".");
    const replayed = E.runDuel(log.botA, log.botB, log.seed);
    if (replayed.hash !== log.hash || replayed.winner !== log.winner ||
        replayed.tieSeat !== log.tieSeat ||
        JSON.stringify(replayed.orders) !== JSON.stringify(log.orders) ||
        JSON.stringify(replayed.events) !== JSON.stringify(log.events) ||
        JSON.stringify(replayed.totals) !== JSON.stringify(log.totals))
      throw new Error("Imported log does not replay from its seed with the built-in bots.");
    return log;
  }

  return { defineBot, registerBot, exampleBot, exportDuelLogJson, importDuelLogJson };
})();
if (typeof module !== "undefined" && module.exports) module.exports = BotArenaDeveloper;
