import './style.css';
import { Keyboard } from './minds/keyboard';
import { ajar } from './sim/ajar';
import { DT } from './sim/someone';
import { language, text } from './text';
import { Gait } from './views/gait';
import { PlainMap } from './views/map';
import { Picture } from './views/picture';
import { Sound } from './views/sound';

/** After a pause, such as another tab, the world goes on from where it was instead of catching up. */
const LONGEST = 0.1;

const canvas = document.querySelector<HTMLCanvasElement>('#picture')!;
const mapCanvas = document.querySelector<HTMLCanvasElement>('#map')!;
const hint = document.querySelector<HTMLElement>('#hint')!;
document.documentElement.lang = language;

const sim = ajar();

function openPicture(): Picture | null {
  try {
    return new Picture(canvas, sim);
  } catch (error) {
    console.error(error);
    return null;
  }
}

const picture = openPicture();
if (picture) start(picture);
else hint.textContent = text.noWebgl;

function start(picture: Picture): void {
  const look = document.createElement('strong');
  look.textContent = text.look;
  hint.append(look, text.keys);

  canvas.addEventListener('click', async () => {
    if (document.pointerLockElement === canvas) return;
    try {
      await canvas.requestPointerLock();
    } catch (error) {
      // Browsers refuse for a second after Esc. The hint is still there, and dragging turns the head too.
      console.warn(error);
    }
  });
  document.addEventListener('pointerlockchange', () => (hint.hidden = document.pointerLockElement === canvas));
  addEventListener('keydown', (e) => {
    if (e.code === 'KeyM' && !e.repeat) mapCanvas.hidden = !mapCanvas.hidden;
  });

  const you = new Keyboard(canvas);
  const map = new PlainMap(mapCanvas);
  const gait = new Gait(matchMedia('(prefers-reduced-motion: reduce)').matches);
  let sound: Sound | null = null;
  for (const deed of ['pointerdown', 'pointerup', 'keydown'] as const) addEventListener(deed, () => (sound ??= new Sound()).wake());
  let last = performance.now();
  let owed = 0;
  requestAnimationFrame(function frame(now) {
    // The first frame can be stamped a little before `last`.
    owed += Math.min(Math.max(0, now - last) / 1000, LONGEST);
    picture.sharpness.tell((now - last) / 1000);
    last = now;
    sim.turn(you.turned());
    for (; owed >= DT; owed -= DT) sim.step(you.think());
    gait.follow(sim, owed / DT);
    picture.show(sim, owed / DT, gait);
    sound?.show(sim, owed / DT, gait);
    if (!mapCanvas.hidden) map.show(sim, owed / DT);
    requestAnimationFrame(frame);
  });
}
