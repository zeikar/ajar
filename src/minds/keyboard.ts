import type { Intent, Look } from '../sim/someone';
import { DT } from '../sim/someone';
import type { Deed } from '../sim/things';
import type { Mind } from './mind';
import { readingTime } from './mind';

/** Radians per pixel. */
const MOUSE = 0.0022;
/** How far the wheel goes for one quarter turn, and how many milliseconds there are at least between two, or the swing of a touchpad would go on turning. */
const WHEEL = { far: 50, apart: 160 };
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

/** Keyboard and mouse. The mouse turns the head while the page has hold of it, or else while a button is down. For whoever decorates, a click is what the use key is, and the wheel and R turn what they hold. */
export class Keyboard implements Mind {
  private readonly held = new Set<string>();
  /** Taps, which can be over before the next step asks. */
  private readonly tapped = new Set<string>();
  /** Whether you are decorating. */
  decorating = false;
  private readonly deeds: Deed[] = [];
  /** Whether you are typing something to say. */
  typing = false;
  /** What you say, and for how many steps yet. */
  private saying: { words: string; steps: number } | null = null;
  /** A breath before it, or the same words twice would be heard as once. */
  private breath = false;
  private left = 0;
  private up = 0;

  constructor(canvas: HTMLElement) {
    addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
      if (!e.repeat) {
        this.tapped.add(e.code);
        if (e.code === 'KeyR') this.wants({ turn: 1 });
        if (['KeyX', 'Delete', 'Backspace'].includes(e.code)) this.wants({ clear: true });
      }
      this.held.add(e.code);
    });
    addEventListener('keyup', (e) => {
      // On a Mac nothing is heard of keys let go of while Cmd is down.
      if (e.key === 'Meta') this.held.clear();
      this.held.delete(e.code);
    });
    addEventListener('blur', () => this.letGo());
    canvas.addEventListener('mousedown', (e) => {
      // The first click only gets hold of the mouse.
      if (this.decorating && e.button === 0 && document.pointerLockElement === canvas) this.tapped.add('KeyG');
    });
    let [rolled, turnedAt] = [0, 0];
    canvas.addEventListener('wheel', (e) => {
      // With Ctrl it makes the page larger.
      if (e.ctrlKey || e.timeStamp - turnedAt < WHEEL.apart) return;
      // Lines are some forty pixels high.
      rolled += e.deltaY * (e.deltaMode ? 40 : 1);
      if (Math.abs(rolled) < WHEEL.far) return;
      this.wants({ turn: Math.sign(rolled) });
      [rolled, turnedAt] = [0, e.timeStamp];
    }, { passive: true });
    canvas.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement !== canvas && !(e.buttons & 1)) return;
      this.left -= e.movementX * MOUSE;
      this.up -= e.movementY * MOUSE;
    });
  }

  /** To do something to the place, with the next step. */
  wants(deed: Deed): void {
    if (this.decorating) this.deeds.push(deed);
  }

  /** To say that, for as long as it takes to read. */
  says(words: string): void {
    this.saying = { words, steps: readingTime(words) / DT };
    this.breath = true;
  }

  /** Whatever is let go of from now on is never heard of here. */
  letGo(): void {
    this.held.clear();
    this.tapped.clear();
  }

  think(): Intent {
    const down = (name: keyof typeof keys): boolean => keys[name].some((k) => this.held.has(k));
    const [jump, use] = (['jump', 'use'] as const).map((name) => down(name) || keys[name].some((k) => this.tapped.has(k))) as [boolean, boolean];
    this.tapped.clear();
    const deed = this.deeds.shift();
    if (this.saying && this.saying.steps-- <= 0) this.saying = null;
    const say = this.breath ? '' : (this.saying?.words ?? (this.typing ? '' : null));
    this.breath = false;
    return {
      walk: { right: Number(down('right')) - Number(down('left')), ahead: Number(down('ahead')) - Number(down('back')) },
      look: { left: 0, up: 0 },
      jump,
      wave: down('wave'),
      sail: down('sail'),
      use,
      rewind: down('rewind') && !this.decorating,
      decorate: this.decorating,
      ...(deed && { deed }),
      ...(say !== null && { say }),
    };
  }

  /** How far the mouse turned the head since this was last asked. It goes to `Sim.turn` with every picture, not with the steps. */
  turned(): Look {
    const look = { left: this.left, up: this.up };
    this.left = this.up = 0;
    return look;
  }
}
