/**
 * Boils a run down to one number built from the exact bits of every position
 * and speed. If two machines differ in even the last decimal place, it changes.
 */
import type { World } from './world.ts';

const floats = new Float64Array(4);
const bits = new Uint32Array(floats.buffer);

export const FINGERPRINT_START = 0x811c9dc5;

export function addNumber(fingerprint: number, value: number): number {
  return Math.imul(fingerprint ^ value, 0x01000193) >>> 0;
}

export function addWorld(fingerprint: number, world: World): number {
  floats[0] = world.x;
  floats[1] = world.y;
  floats[2] = world.vx;
  floats[3] = world.vy;
  for (let i = 0; i < bits.length; i++) fingerprint = addNumber(fingerprint, bits[i]);
  return fingerprint;
}

export const formatFingerprint = (value: number): string => (value >>> 0).toString(16).padStart(8, '0');
