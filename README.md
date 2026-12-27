# Swarmproof

Build a level the AI can't beat. See [PROJECT_BRIEF.md](PROJECT_BRIEF.md) for the full plan. Stages 1 to 3 are built: a full ten-round game with a swarm that learns live. It still needs testing with real players. Results are in [results/README.md](results/README.md).

Needs Node 24 or newer.

| Command | What it does |
|---|---|
| `npm install` | Installs everything |
| `npm run dev` | Starts the game at http://localhost:5173. The speed test is at `/check.html` |
| `npm test` | Runs the tests |
| `npm run build` | Checks types and builds the static site |
| `npm run check:game` | Plays whole games in Chrome and Firefox (run `npx playwright install firefox` once) |
| `node tools/lists.ts` | Compares version 7 with the current rules on fixed lists of traps. Add game code files to include real games |
| `npm run balance` | Scripted visitors play whole games, to see who wins |
| `npm run bench` | Times generations with different worker counts |
| `npm run check:browsers` | Compares Node, Chrome and Firefox (run `npm run build` first, and `npx playwright install firefox` once) |
| `npm run solve` | Proves every built-in level can be beaten. Use it after changing physics or a level |
| `npm run experiment` | Runs the learning tests: separate levels and full ten-trap games |
| `npm run sweep -- "base" "mutationRate=0.04"` | Compares evolution settings on the same seeds |

Movement and every other tunable number is in [packages/sim/src/settings.ts](packages/sim/src/settings.ts).
