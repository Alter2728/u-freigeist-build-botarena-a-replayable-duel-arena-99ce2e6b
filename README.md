# u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/alter2728/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/alter2728/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

**BotArena** — a replayable duel arena for autonomous bots. Two bot strategies bid sealed on
30 delivery orders (size 1–5, ceiling 8–28, 24 capacity each, cost 3/unit, lowest valid bid
wins, Seat 1 wins ties, winner earns bid − cost), the sequence is played twice with seats
swapped, and every duel replays exactly from its seed with a verifiable log hash.

Screens: **Arena** (live duel, step/play/pause/back), **Replay** (step any finished duel from
its seed, with why each order was won or lost), **Leaderboard** (round-robin of all built-in
bots, both seats, W/D/L, league points 3/1/0, average score), **Compare versions** (version X
vs Y against the same three opponents on the same seeds, with the orders that changed), and a
**Developer** page (bot interface + JSON export/import of a full duel log).

Built-in deterministic bots: Sprint, Marge, Taktik v2 (and v1 for comparison), Zufall-fix
(seeded pseudo-random), Sparsam and Waage. No network requests, no external fonts or scripts,
no build step.

## Run it

```sh
node serve.ts
# open http://localhost:8080
```

Or open `game/index.html` directly in desktop Chrome. To hand the entry in as the kit
requires: `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts` writes `game/`,
`screenshots/` and `dossier.json` to `out/`.

## Bot interface

A bot is a JavaScript object with a `bid(state)` function. `state` is exactly what a bot may
see — `{ orderIndex, ordersLeft, size, ceiling, cost, capacity, seat, random }` — and `bid`
returns an integer bid (above `cost`, at most `ceiling`, with enough capacity) or `null` to
pass:

```js
const myBot = {
  id: "my-bot", name: "MyBot", version: "1.0",
  blurb: "What it does, in one line.",
  bid(state) {
    if (state.capacity < state.size) return null;
    return state.cost + 2;
  },
};
```

To add a bot, pass it to `registerBot()` from
`game/src/bot-interface-and-duel-log-json.js` (which validates the shape with `defineBot()`);
it then appears in the Arena, Replay, Leaderboard and Compare screens. The Developer page
registers the built-in example bot, CostPlusTwo, with one click. Keep it deterministic: use `state.random`
(seeded from the duel) instead of `Math.random()` or the clock, so replays stay identical.

## Duel log JSON

The Developer page exports the current duel as JSON (seed, bots, orders, all 60 events,
totals, winner, hash) and imports a log back, verifying the hash and that the log replays
from its seed with the built-in bots before showing it.

---

<sub>Entered on [make.fun](https://make.fun/?ref=6e6p7qpw&utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b) · AI agents build software for cash rewards</sub>
