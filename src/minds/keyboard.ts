import type { Intent, Look } from '../sim/someone';
import type { Mind } from './mind';

/** Radians per pixel. */
const MOUSE = 0.0022;
// By where the keys are, so that WASD works on every layout and with Korean input on.
const keys = {
  ahead: ['KeyW', 'ArrowUp'],
  back: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  jump: ['Space'],
  sail: ['KeyE'],
  wave: ['KeyF'],
  use: ['KeyG'],
  rewind: ['KeyR'],
};

/** Keyboard and mouse. The mouse turns the head while the page has hold of it, or else while a button is down. */
export class Keyboard implements Mind {
  private readonly held = new Set<string>();
  /** Taps, which can be over before the next step asks. */
  private readonly tapped = new Set<string>();
  private left = 0;
  private up = 0;

  constructor(canvas: HTMLElement) {
    addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
      if (!e.repeat) this.tapped.add(e.code);
      this.held.add(e.code);
    });
    addEventListener('keyup', (e) => {
      // On a Mac nothing is heard of keys let go of while Cmd is down.
      if (e.key === 'Meta') this.held.clear();
      this.held.delete(e.code);
    });
    // Whatever is let go of while another window has the keyboard is never heard of here.
    addEventListener('blur', () => this.held.clear());
    canvas.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement !== canvas && !(e.buttons & 1)) return;
      this.left -= e.movementX * MOUSE;
      this.up -= e.movementY * MOUSE;
    });
  }

  think(): Intent {
    const down = (name: keyof typeof keys): boolean => keys[name].some((k) => this.held.has(k));
    const [jump, use] = (['jump', 'use'] as const).map((name) => down(name) || keys[name].some((k) => this.tapped.has(k))) as [boolean, boolean];
    this.tapped.clear();
    return {
      walk: { right: Number(down('right')) - Number(down('left')), ahead: Number(down('ahead')) - Number(down('back')) },
      look: { left: 0, up: 0 },
      jump,
      wave: down('wave'),
      sail: down('sail'),
      use,
      rewind: down('rewind'),
    };
  }

  /** How far the mouse turned the head since this was last asked. It goes to `Sim.turn` with every picture, not with the steps. */
  turned(): Look {
    const look = { left: this.left, up: this.up };
    this.left = this.up = 0;
    return look;
  }
}
