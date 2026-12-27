import { makePiece, type Template } from '@swarmproof/sim';
import { COLOURS, css } from './colours.ts';

/** A small picture of a piece, drawn on a grid of tiles. */
export function PieceIcon({ template }: { template: Template }) {
  const piece = makePiece(template, 0, 0);
  if (piece.type === 'saw') {
    const { x1, y1, x2, radius } = piece;
    return (
      <svg viewBox={`${x1 - 1.3} ${y1 - 1.5} ${x2 - x1 + 2.6} 3`} aria-hidden="true">
        <line x1={x1} y1={y1} x2={x2} y2={y1} stroke={css(COLOURS.solid)} strokeWidth="0.12" />
        <circle cx={x1} cy={y1} r={radius} fill={css(COLOURS.hazard)} />
        <circle cx={x1} cy={y1} r={radius * 0.3} fill={css(COLOURS.background)} />
      </svg>
    );
  }
  const h = 'h' in piece ? piece.h : 1;
  const size = Math.max(h, 2);
  return (
    <svg viewBox={`${piece.x - 0.5} ${piece.y + h / 2 - size / 2 - 0.3} ${piece.w + 1} ${size + 0.6}`} aria-hidden="true">
      {piece.type === 'spikes' ? (
        Array.from({ length: piece.w * 2 }, (_, i) => (
          <path key={i} d={`M${piece.x + i / 2} ${piece.y + 1} l0.25 -0.7 l0.25 0.7z`} fill={css(COLOURS.hazard)} />
        ))
      ) : (
        <rect x={piece.x} y={piece.y} width={piece.w} height={h} fill={css(COLOURS.solid)} />
      )}
      {piece.type === 'ice' && <rect x={piece.x} y={piece.y} width={piece.w} height="0.4" fill={css(COLOURS.ice)} />}
      {piece.type === 'bounce' && <rect x={piece.x + 0.06} y={piece.y - 0.15} width={piece.w - 0.12} height="0.45" fill={css(COLOURS.bounce)} />}
    </svg>
  );
}
