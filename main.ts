// BotArena entry program (Node 22, standard library only).
// The app is game/ — static files, no build step, no network request:
// game/index.html plus src/duel-engine.js (sealed-bid duel engine, reference
// bots, leaderboard, version comparison), src/bot-interface-and-duel-log-json.js
// (defineBot/registerBot, duel-log JSON export/import) and src/app.js (Arena,
// Replay, Leaderboard, Compare and Developer screens).
// This program hands the entry in: it copies game/ and screenshots/ to
// /output and writes /output/dossier.json with the vendored make.fun game
// library (vendor/makefun-game.ts), unchanged, as the kit requires.
// Locally: mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Serve the app: node serve.ts  (then open http://localhost:8080)

import { chmodSync, cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};
writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));

// Make every written file readable by the grader (0644) and every directory
// we created traversable (0755) — never chmod the output folder itself.
function fixModes(dir: string): void {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      chmodSync(path, 0o755);
      fixModes(path);
    } else {
      chmodSync(path, 0o644);
    }
  }
}
fixModes(out);
console.log('BotArena: wrote game/, screenshots/ and dossier.json to ' + out);
