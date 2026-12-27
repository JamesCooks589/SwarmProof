export const COLOURS = {
  background: 0x141a24,
  solid: 0x47546b,
  ice: 0x8fdcff,
  bounce: 0xffb340,
  hazard: 0xff5a5f,
  exit: 0x5ee08a,
  player: 0xffffff,
  ghost: 0xb79bff,
  /** Agents that do not belong to one of the big families. */
  agent: 0x8f9bb3,
  heat: 0xff7a3d,
};

/** The largest families, biggest first. Kept clear of the hazard, exit and piece colours. */
export const FAMILY_COLOURS = [0xb79bff, 0xff8ad8, 0xf2e05c, 0x3fd0c9, 0x5b8cff];

export const css = (colour: number): string => `#${colour.toString(16).padStart(6, '0')}`;
