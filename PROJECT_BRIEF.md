# Project brief: Swarmproof

**Build a level the AI can't beat.** Use `swarmproof` for the repo and package names.

## What this is

A browser game. A swarm of 200 small platformer characters tries to beat a level. Each round the visitor adds one trap, and the swarm evolves live until it finds a way through. The visitor has 10 rounds to build something the swarm can't beat, then has to beat the part it could not, to prove it is possible.

It is a portfolio project. Its job is to show an understanding of neuroevolution in a way that is fun without any explanation: small neural networks improved by evolution, with no gradients and no training data. Deep reinforcement learning joins later as a rival swarm.

**What must come across to a visitor**
- The swarm fails in large, funny numbers, then visibly works it out.
- Once one agent gets through, its descendants spread and the swarm starts to move alike.
- The visitor's trap is the reason the swarm has to change.
- The learning is visible: replays of the key generations show how the swarm got from hopeless to through.
- The visitor can play the same level, with the same controls and physics as the AI.

## Working rules

1. Build one stage at a time. Stop at the end of each stage, report results against its finish line, and wait for a go-ahead.
2. Keep every tunable number in one settings file. Values marked *(tune)* are starting guesses.
3. Do not use a machine learning or neuroevolution library for the evolving swarm. Write the networks and the evolution in readable, commented code.
4. Report measured results honestly, including things that did not work.
5. Check current stable versions and docs for each library before installing it.

## The game

### Warm-up
Before round 1, the swarm starts with random brains on an easy level with no added pieces. It trains until it passes, then practises until 40% finish or 40 more generations pass *(tune)*, so the first trap does not end the game. Next, the swarm runs a few fixed practice courses with traps on them, so it does not meet the visitor's first trap having never seen an obstacle. The warm-up is not scored and the swarm cannot give up. Test the starter level in advance to make sure it is reliably learnable.

### One round
1. **Pick:** the visitor is offered three pieces and places one. Early rounds offer milder pieces and later rounds nastier ones, so games build up.
2. **First attempt:** the current swarm meets the new trap in real time. Most of it dying here is expected, and is part of the fun.
3. **Training:** evolution runs as fast as the machine allows. The screen shows recent generations replayed, a generation counter, a death counter and a heatmap of where agents die.
4. **Cracked:** 5% of the swarm (10 agents) reaches the exit in one generation *(tune)*, so one lucky run is not enough. Mark the first agent through as its own moment. Then show the key generations replay, ending with the best run in real time.
5. **Catch up:** training continues briefly, until 20% of the swarm finishes or 15 generations pass *(tune)*. Then the next round begins with the same swarm. Catch-up generations do not count towards the score.

Aim for 20 to 40 seconds of training in a typical round on an ordinary laptop *(tune)*.

### Key generations replay
This is a main feature, not an extra. It is how a visitor sees learning happen when training itself runs too fast to follow.

- After each round, replay about 3 to 5 key generations *(tune)* as a short sequence, each labelled with its generation number:
  - the first generation to meet the trap
  - the generations with the biggest jumps in progress
  - the generation where the first agent got through
  - the generation that cracked it, or the best one if the swarm gave up
- Show the whole swarm in each one, with the best agent highlighted and winning families shown by colour.
- The visitor can skip the replay, watch it again, change its speed and step between key generations.
- If a trap is cracked in very few generations, show the ones there are.
- After the game, the visitor can look back through the key generations of every round.
- To allow this, save every brain in each key generation, with its seed, parents, a permanent agent ID and the level as it was. Choose key generations during training and discard the rest.

Following one chosen agent comes later (see Later ideas), but the saved IDs and parents must be enough to add it without changing the save format.

### How it ends
- **The swarm wins** if it beats all 10 rounds.
- **The swarm gives up** when it stops improving, not simply because it has failed many times. It gives up after 25 generations in a row with no meaningful progress, or at a hard cap of 150 generations in the round *(tune)*. Meaningful progress means the best agent gets at least half a tile further along the route than any before it in that round *(tune)*, or more agents finish than in any generation before.
- In rounds 1 to 3 it waits 60 generations instead of 25, so one good trap rarely ends the game early *(tune)*.
- **Second wind:** if the swarm is about to give up but its best agent is still alive, or died more than a second after its furthest point *(tune)*, it got past the traps and then got stuck or wandered off. The swarm then gets 25 more generations, once per round *(tune)*. This avoids hollow wins where an agent beats the traps and just stops.
- When the swarm gives up, the visitor must beat the part it could not.
  - They start from the last safe ground the swarm's best agent stood on before the newest trap. If it never reached that trap, they start from the last safe ground before its furthest point. The swarm has already shown the part before that is possible, sometimes with jumps no person could time.
  - They never start in the path of a saw, or within 10 tiles of the exit *(tune)*.
  - If they reach the exit, the level is **Swarmproof**, the visitor wins and the game ends.
  - If they can't, they remove the last piece and choose a different one. The swarm returns to how it was before that piece, and the round's generations are not counted.

**Scoring:** count generations, such as "it took 43 generations to beat your saw". A visitor who wins is ranked by round, and earlier is better. If the swarm survives, the score is the total generations the visitor forced it to use, and higher is better.

The visitor can also play the level at any time and race a ghost of the swarm's best run.

### Fairness
- Limits count **generations, never seconds**, so a slow machine takes longer but gets the same result.
- Scored games always use a swarm of 200. Do not shrink it on slow devices; reduce drawing first and tell the visitor.
- Nothing can be placed on or right beside the start or exit.
- Reject a placement that completely seals off the exit.
- If the route finder sees a gap but no route the character can jump, warn the visitor and allow the piece. The check will not be perfect, which is why the visitor has to beat the part the swarm could not.

### Pieces

| Piece | Kind | Version one |
|---|---|---|
| Platform or wall block | Shape | Yes |
| Spikes | Static hazard | Yes |
| Saw on a track | Timing hazard | Yes |
| Bounce pad | Movement | Yes |
| Ice | Movement | Yes |
| Crusher, disappearing block, conveyor, fan, cannon | Mixed | Later |
| Homing enemy | Reactive hazard | Later |

A level fits on one screen, about 40 by 22 tiles *(tune)*. Pieces snap to the grid. A level is plain, versioned data.

## The agents

**Controls:** left, right and jump, including wall-jump. People and AI send exactly the same inputs to the same simulation. Holding jump longer goes higher, and jump must be released before it works again.

**Brain:** one small feed-forward network per agent, with one hidden layer of about 16 units *(tune)*. It receives:
- 8 rays, each giving the distance to the nearest solid tile and the nearest hazard, and the surface type of that tile (normal, ice or bounce pad)
- its own speed, and whether it is touching the ground or a wall, and what surface it is touching
- position and movement of the two nearest moving hazards, relative to itself, fading to nothing at 12 tiles
- the direction of the route to the exit, from the route finder below

It does not receive its absolute position or the time, since those make it easier to memorise one level.

## Evolution

- Start with a plain genetic algorithm: keep a few of the best unchanged, choose parents by small tournaments, copy and mutate. Test crossover, and keep it only if it helps.
- **The swarm carries over between rounds.** Adding one trap at a time acts as a curriculum.
- If progress stalls, raise the mutation rate and add some new random agents *(tune)*. Show this on screen.
- Keep the swarm varied so it can still adapt in later rounds. Add a few random newcomers every generation and stop one family taking every parent slot *(tune)*.
- Record each agent's parents, so the spread of a winning family can be shown by colour.

### Route finder
Work out the route to the exit from where the character can really get to: walking, falling, jumping, wall-jumping and bounce pads. Measure these reaches from the real physics. Do not use a plain flood fill, because it ignores jump height and would let a visitor win by leading the swarm to a wall it can't climb.

Recalculate the route after each placement. If no jumpable route is found, fall back to a flood fill so the swarm still has something to follow.

### Scoring an attempt
- Score progress along that route, not straight-line distance.
- Reaching the exit always beats not reaching it. Among finishers, faster is better.
- An attempt ends on death, at the exit, after 20 simulated seconds, or after 4 seconds with no new progress *(tune)*.

### Moving hazards
Hazards start in the same position on every attempt, for people and AI alike. This is fair and easy to follow, but the swarm may partly memorise the timing. In stage 2, measure this by testing trained swarms with varied start positions, and report the result in the write-up.

## Tech stack

| Layer | Choice |
|---|---|
| Language | TypeScript, strict mode |
| App | React + Vite, static build |
| Physics | Own code: tile grid and boxes, no physics library |
| Drawing | PixiJS |
| Brains and evolution | Own code |
| Parallel work | Web Workers |
| Saving | IndexedDB |
| Tests | Vitest |
| Hosting | Vercel, static files, no backend |

## Architecture

```
packages/sim/     physics, pieces, brain, scoring, evolution, settings
apps/web/         React interface, PixiJS drawing, worker pool, saving
tools/            command-line training, benchmarks, experiments
```

- `packages/sim` knows nothing about React, PixiJS or the DOM. It runs in a worker, in tests and from the command line.
- Workers train at full speed. They are never slowed down to match the screen.
- Replays re-run saved brains through the same simulation, so there is no need to stream every position from the workers.
- Human play runs the same simulation on the main thread, one step per tick.

### Repeatable results
The same level, brain and seed must give the same result on any machine.

- Use a fixed timestep of 1/60 second.
- Use seeded randomness everywhere. Never call `Math.random` in the simulation.
- Derive each agent's seed from the game seed, round, generation and index, so worker count and finishing order cannot change results.
- Agents never collide with or influence each other.
- Avoid built-in maths functions that can vary between browsers, such as `Math.sin` and `Math.tanh`. Use versions built from basic arithmetic.
- Save a simulation version with every game, replay and shared link. After a change to physics or settings, older levels stay playable but their replays and ghosts are marked as outdated.

## Build stages

### Stage 1: a level worth playing
- Build the simulation, one fixed level, all five version one pieces and keyboard play, with plain shapes.
- Add the worker pool and run random brains through it to measure speed.

**Finish line:** the project owner plays it and agrees that moving and jumping feel good. The same inputs and seed give identical results with 1 worker and many, and in Chrome and Firefox. Report seconds per generation of 200 on a desktop and an ordinary laptop. The target is under 0.5 seconds on the laptop *(tune)*.

### Stage 2: the swarm learns
- Add brains and evolution. Test from the command line on at least 5 levels, including one with a saw.
- Build the route finder. Include a level with a short route that is too high to climb and a longer one that works.
- Test full games: the warm-up, then a fixed list of 10 traps added one at a time to the same swarm. Use at least 3 lists that a person has confirmed can be beaten.
- Run 5 seeds per level and per list.
- Use the results to set the give-up limits.

**Finish line:** the swarm beats at least 4 of the 5 levels on at least 4 of 5 seeds, before giving up. It finishes more often than random brains given the same number of attempts. The saw level is reported separately. The swarm passes the warm-up on every seed. For the 10-trap lists, report how many rounds it survives and whether later rounds become harder because the swarm has lost variety. It should survive all 10 in at least half the runs *(tune)*.

**This is the main risk in the project.** If it fails, fix it before building the game around it.

### Stage 3: the 10 rounds
- Add piece choice, placement, the full round loop, the key generations replay, death heatmap, giving up, the visitor's proof run, the ghost and saving.
- Balance the give-up limits and pieces using scripted builders as well as real players.

**Finish line:** a new player can finish a game without instructions, close the browser halfway and return to the same state. Most rounds take 20 to 40 seconds of training on an ordinary laptop. New players can say what the swarm learned after watching a key generations replay. Across at least 10 games by real people, both sides win some.

### Stage 4: polish and launch
- Final styling, sound, touch controls, phone layout and reduced-motion support.
- A shareable result card, and a link that lets someone else play the finished level.
- A write-up with real charts, covering the experiments below.
- Check that the name and domain are free.

**Version one ends here.**

### Stage 5: deep RL rival
A second swarm, trained with deep reinforcement learning, faces the same sequence of traps with the same inputs, controls and number of attempts. Decide then whether it trains live or offline, and whether it uses a library.

## Experiments for the write-up

1. **Learn or memorise?** Run trained swarms on levels they have never seen.
2. **Do they forget?** After round 10, retest the swarm on the level from every earlier round.
3. **Does one trap at a time help?** Compare it with training from scratch on the finished level, using the same total attempts.
4. **Evolution or deep RL?** Compare attempts needed, compute time and performance on unseen levels. Stage 5 only.

## Visual direction

Plain shapes until stage 4. The look must be original: *Ultimate Chicken Horse* inspired the structure, but do not copy its characters, artwork, pieces or interface. The project owner chooses the style before stage 4. Keep drawing code separate from the simulation.

## Later ideas

- **Follow one agent:** click any agent in a replay to follow it, see what it senses and decides, and trace its parents and descendants. First in line after version one.
- Endless sandbox with no rounds.
- More pieces, and two swarms racing each other.
- Pick favourite agents and breed them.
- Daily challenge with the same pieces for everyone.
- Public level gallery, which would need a small database.
