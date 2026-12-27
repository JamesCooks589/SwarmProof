/**
 * Searches for inputs that beat a level, to prove it is possible.
 * It uses the real physics, so any run it finds will work for a person too.
 * This is a test tool, not one of the evolving agents.
 */
import { Button, compileLevel, getRoute, PLAYER, Status, World, type InputRecording, type Level } from '@swarmproof/sim';

interface Node {
  world: World;
  parent: Node | undefined;
  buttons: number;
}

const HOLD_TICKS = 5;
const CHOICES = [0, Button.Left, Button.Right].flatMap((move) => [move, move | Button.Jump]);

export interface Solution {
  recording: InputRecording | undefined;
  seconds: number;
  tries: number;
  routeFound: boolean;
}

export function solve(source: Level, maxTries = 1_500_000): Solution {
  const level = compileLevel(source);
  const route = getRoute(level);
  const distanceFrom = (world: World): number => {
    const x = Math.floor(world.x + PLAYER.width / 2);
    const y = Math.floor(world.y + PLAYER.height / 2);
    const distance = y >= level.height ? -1 : route.distance[y * level.width + x];
    return distance < 0 ? Infinity : distance;
  };

  // Best-first search: always continue from the most promising state.
  const buckets: Node[][] = [];
  const add = (node: Node): void => {
    const cost = Math.floor(distanceFrom(node.world) + node.world.tick / 12);
    if (Number.isFinite(cost)) (buckets[cost] ??= []).push(node);
  };
  const seen = new Set<string>();
  add({ world: new World(level), parent: undefined, buttons: 0 });

  let tries = 0;
  while (tries < maxTries) {
    const node = buckets.find((bucket) => bucket?.length)?.pop();
    if (!node) break;
    for (const buttons of CHOICES) {
      const world = node.world.clone();
      for (let i = 0; i < HOLD_TICKS; i++) world.step(buttons);
      tries++;
      if (world.status === Status.Dead) continue;
      const next = { world, parent: node, buttons };
      if (world.status === Status.Finished) {
        const recording: InputRecording = [];
        for (let step: Node | undefined = next; step?.parent; step = step.parent) {
          if (recording[0]?.[0] === step.buttons) recording[0][1] += HOLD_TICKS;
          else recording.unshift([step.buttons, HOLD_TICKS]);
        }
        return { recording, seconds: world.tick / 60, tries, routeFound: route.found };
      }
      const key =
        [world.x * 3, world.y * 3, world.vx / 2, world.vy / 3, world.tick / 15].map(Math.round).join() + world.jumpHeld;
      if (seen.has(key)) continue;
      seen.add(key);
      add(next);
    }
  }
  return { recording: undefined, seconds: 0, tries, routeFound: route.found };
}
