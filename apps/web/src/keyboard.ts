import { Button } from '@swarmproof/sim';

// Physical key positions, so WASD also works on other keyboard layouts.
const KEYS: Record<string, number> = {
  ArrowLeft: Button.Left,
  KeyA: Button.Left,
  ArrowRight: Button.Right,
  KeyD: Button.Right,
  ArrowUp: Button.Jump,
  KeyW: Button.Jump,
  Space: Button.Jump,
};

export class Keyboard {
  /** Only on while someone is playing, so the keys keep their normal jobs elsewhere. */
  enabled = false;
  private readonly held = new Set<string>();
  /** Buttons pressed since the last tick, so a very quick tap is never missed. */
  private tapped = 0;
  private readonly onRestart: () => void;

  constructor(onRestart: () => void) {
    this.onRestart = onRestart;
    window.addEventListener('keydown', this.down);
    window.addEventListener('keyup', this.up);
    window.addEventListener('blur', this.clear);
  }

  /** Call once per simulation tick. */
  read(): number {
    let buttons = this.tapped;
    this.tapped = 0;
    for (const code of this.held) buttons |= KEYS[code];
    return buttons;
  }

  destroy(): void {
    window.removeEventListener('keydown', this.down);
    window.removeEventListener('keyup', this.up);
    window.removeEventListener('blur', this.clear);
  }

  private down = (event: KeyboardEvent): void => {
    if (!this.enabled || event.ctrlKey || event.metaKey || event.altKey) return;
    // Let Space press a button that was reached with the Tab key.
    if (event.code === 'Space' && event.target instanceof HTMLButtonElement) return;
    if (event.code === 'KeyR' && !event.repeat) this.onRestart();
    if (!(event.code in KEYS)) return;
    event.preventDefault();
    if (event.repeat) return;
    this.held.add(event.code);
    this.tapped |= KEYS[event.code];
  };

  private up = (event: KeyboardEvent): void => {
    this.held.delete(event.code);
  };

  private clear = (): void => {
    this.held.clear();
    this.tapped = 0;
  };
}
