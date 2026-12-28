import './style.css';
import { Keyboard } from './minds/keyboard';
import { HOME, Resident } from './minds/resident';
import { ajar } from './sim/ajar';
import { DT } from './sim/someone';
import { language, text } from './text';
import { Posture } from './views/figure';
import { Gait } from './views/gait';
import { PlainMap } from './views/map';
import { Picture } from './views/picture';
import { Sound } from './views/sound';

/** After a pause, such as another tab, the world goes on from where it was instead of catching up. */
const LONGEST = 0.1;

const canvas = document.querySelector<HTMLCanvasElement>('#picture')!;
const mapCanvas = document.querySelector<HTMLCanvasElement>('#map')!;
const caption = document.querySelector<HTMLElement>('#caption')!;
const hint = document.querySelector<HTMLElement>('#hint')!;
document.documentElement.lang = language;

const sim = ajar(HOME);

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
  // VISION.md: hard to tell, never lied about.
  hint.append(look, text.keys, document.createElement('br'), text.someone);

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
  const others = sim.others.map((body) => ({ body, mind: new Resident(text.back), posture: new Posture() }));
  const postures = others.map((o) => o.posture);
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
    for (; owed >= DT; owed -= DT) sim.step(you.think(), ...others.map(({ body, mind }) => mind.think(sim.senses(body))));
    const between = owed / DT;
    gait.follow(sim, between);
    for (const { body, posture } of others) posture.follow(body, between, sim.timeOf(between));
    picture.show(sim, between, gait, postures);
    sound?.show(sim, between, gait, postures);
    const heard = sim.heard ?? '';
    // Told again and again, a screen reader would say it again and again.
    if (caption.textContent !== heard) caption.textContent = heard;
    if (!mapCanvas.hidden) map.show(sim, between);
    requestAnimationFrame(frame);
  });
}
