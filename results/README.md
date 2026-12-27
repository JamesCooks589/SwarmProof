# Stage 2 results

Measured on 26 December 2026 with simulation version 3, on seeds 1 to 5 with a swarm of 200. Settings were chosen using other seeds (101 to 104, 111 to 114 and 201 to 205). Earlier versions had also been run on seeds 1 to 5, but those runs were not used to choose settings.

A level counts as cracked when 5% of the swarm (10 agents) finishes in one generation.

## Learning from scratch

| Level | Seeds cracked | Generations to crack | Finishes, swarm | Finishes, random brains with the same attempts |
|---|---|---|---|---|
| Gaps and spikes | 5 of 5 | 5 to 8 | 1,485 | 11 |
| Saws | 5 of 5 | 5 to 7 | 1,156 | 30 |
| Too high (the short way is blocked) | 5 of 5 | 15 to 51 | 1,179 | 1 |
| Bounce and ice | 5 of 5 | 4 to 7 | 915 | 15 |
| Wall-jump shaft | 5 of 5 | 6 to 18 | 1,383 | 13 |
| First steps (extra, all five pieces) | 1 of 5 | 91 | 242 | 0 |

On First steps, most failed swarms get stuck in the wall-jump shaft near the end. Under the earlier one-finisher rule, waiting 60 generations instead of 25 raised it from 2 of 12 to 6 of 12.

## Ten traps in a row

- 13 of 15 games survived all ten traps. The two failures came at rounds 1 and 5, so there is no sign of the swarm wearing out.
- New swarms put straight on the finished levels cracked 0 of 15. This is not yet a fair test of "one trap at a time", because they gave up after 25 generations without progress. Experiment 3 needs equal total attempts.
- The project owner has beaten all three finished levels by hand.

## How many agents must finish?

The first rule counted a level as cracked when a single agent finished. That made most traps look trivial, so stricter rules were compared.

| Rule | Seeds | Games survived | Traps cracked in generation 1 | Typical generations |
|---|---|---|---|---|
| 1 agent | 101 to 104 | 9 of 12 | 77% | 1 |
| 5% | 101 to 104 | 10 of 12 | 30% | 3 |
| 10% | 101 to 104 | 5 of 12 | 20% | 5 |
| 10%, larger contests | 101 to 104 | 7 of 12 | 27% | 3 |
| 5% | 201 to 205 | 12 of 15 | 39% | 2 |
| 10%, larger contests | 201 to 205 | 7 of 15 | 29% | 3 |

5% was chosen. In the final run 39% of cracked traps (52 of 134) were cracked in generation 1.

## Did the swarm learn the saws or memorise them?

Mostly memorised. Final swarms were replayed with the saws starting at 20 other points in their cycle.

| | Saws as trained | Saws moved | Best agent, saws moved |
|---|---|---|---|
| Saws level | 20% finish | 10% finish | 28% of tries |
| Finished ten-trap games | 10% finish | 1% finish | 4% of tries |

Finished games also contain other hazards, so a small change in timing early on can cause a death later that is not from a saw.

## Tuning

These comparisons used the earlier one-finisher rule. Each is survival over 12 games, so differences of one or two games mean little.

- Gentler mutation (0.25 instead of 0.5) was much worse: 2 of 12, against 7 of 12.
- With the other final settings fixed, crossover at 30% survived 8 of 12 and no crossover 5 of 12, so crossover stays. The gap is suggestive, not proof.
- More newcomers, smaller contests and a 40% family limit all looked helpful.

Raw data: `stage2-crack5.json` (current rule), and `stage2.json` and `stage2-patient.json` (one-finisher rule). Repeat with `npm run experiment -- --save=name`.

# Stage 3 balance

Measured with simulation version 4, which gives the swarm a longer warm-up. Three kinds of scripted visitor each played 7 full games (seeds 1 to 7), using the real offers and placement rules.

| Visitor | Games won | Rounds in which they won |
|---|---|---|
| Ruthless: tries 15 spots and keeps the one that stops most of the swarm | 4 of 7 | 2, 7, 7, 9 |
| Puts pieces in the way of the swarm's best run | 3 of 7 | 2, 4, 8 |
| Puts pieces anywhere | 0 of 7 | none |

Before the longer warm-up, 4 of the 8 wins came in round 1. After it, none did. Seven games per style is a small sample, and scripted visitors are not people, so this only shows that both sides can win. Repeat with `npm run balance`.

## Second wind (simulation version 5)

In a real game, the swarm gave up at generation 43 on round 5. Its best agent had cleared every trap and then stood still, 80% of the way to the exit, until it was cut off. Replaying that game with more patience, the first agent finished at generation 57 and the level was cracked at 75.

The swarm now gets 25 more generations, once per round, if its best agent is still alive when it is about to give up. With that rule the same game is cracked at generation 75.

Balance with the new rule, on seeds 51 to 60:

| Visitor | Games won |
|---|---|
| Ruthless | 8 of 10 |
| In the way | 4 of 10 |
| Anywhere | 2 of 10 |

The second wind was used in 2 of these 30 games and failed both times, so it had no effect on who won. The higher win rates than in the table above come from different seeds, and show how much a small sample can vary.

An "impatience" input for the brains was also tried, growing the longer an agent went without progress. Results were unclear, so it was not added.

## Practice courses (simulation version 7)

A real game was won in round 1 with a single two-wide spike piece on the first step. Two causes were found.

1. **The warm-up only taught an empty level.** On three nasty first traps that can be beaten, about 28% of swarms gave up (13 swarms per trap). Longer training on the same empty level did not help. Five practice courses with obstacles, plus 60 generations of patience in rounds 1 to 3, brought this to about 5%.
2. **A swarm could start round 1 unable to finish anything.** If it failed a practice course, it could forget the starter level. This happened in the real game. Failed courses are now thrown away, and the swarm must pass the starter level again before round 1.

After both changes the swarm from that game cracks the same trap at generation 13. Of 40 other swarms on that trap, 1 gave up.

Final balance, seeds 51 to 59:

| Visitor | Games won | Rounds in which they won |
|---|---|---|
| Ruthless | 5 of 9 | 6, 6, 9, 9, 10 |
| In the way | 1 of 9 | 8 |
| Anywhere | 1 of 9 | 8 |

Repeat the first-trap test with `node tools/first-trap.ts`.

## Distant saws and the proof run (simulation version 8)

Three real games led to these changes.

**Distant saws threw the swarm off.** In one game the best agent passed every trap, got within three tiles of the exit, then turned round and ran back. Its sense of direction still pointed at the exit, but a saw's signal grew stronger with distance, so saws far behind it drowned that out. Saws now fade to nothing at 12 tiles.

To test it, 13 swarms finished their warm-up and then met one harmless saw that nobody can touch. Agents finishing, out of 2,600:

| | No saw | Saw far left | Saw far right |
|---|---|---|---|
| Version 7 | 1,140 | 475 | 386 |
| Version 8 | 1,102 | 1,097 | 1,112 |

**The second wind now also covers agents that wander off.** It applies if the best agent died more than a second after its furthest point.

Neither change clearly alters how strong the swarm is overall. On fixed trap lists it survived 30 of 42 games, against 27 of 42 before. Hollow wins were too rare to compare, at one each.

**The visitor could be stuck behind a jump only the swarm can do.** In one game, spikes under a low block left 3 working combinations of timing and hold length out of 2,700 tried. The swarm cracked it in 12 generations. The visitor could never win after that, because only the newest piece can be taken back. The proof run now starts just before the newest trap. In all three real games, the solver can reach the exit from the new starting place.

Balance, seeds 51 to 55:

| Visitor | Games won | Rounds in which they won |
|---|---|---|
| Ruthless | 3 of 5 | 5, 10, 10 |
| In the way | 2 of 5 | 4, 10 |
| Anywhere | 1 of 5 | 2 |

The scripted visitor proves levels with the solver, so these numbers do not show how hard the proof run is for a person.
