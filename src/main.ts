import './style.css';
import { Keyboard } from './minds/keyboard';
import { HOME, Resident } from './minds/resident';
import { ajar } from './sim/ajar';
import { DT } from './sim/someone';
import type { Arrangement } from './sim/things';
import { language, text } from './text';
import { Bearings } from './views/car';
import { COATS } from './views/coats';
import { Posture } from './views/figure';
import { Gait } from './views/gait';
import { PlainMap } from './views/map';
import { Picture } from './views/picture';
import { Sound } from './views/sound';

/** After a pause, such as another tab, the world goes on from where it was instead of catching up. */
const LONGEST = 0.1;
/** What the coat of the last visit is kept under, and where everything at home was put. */
const [COAT, PLACES] = ['ajar coat', 'ajar home'];

const canvas = document.querySelector<HTMLCanvasElement>('#picture')!;
const mapCanvas = document.querySelector<HTMLCanvasElement>('#map')!;
const caption = document.querySelector<HTMLElement>('#caption')!;
const hint = document.querySelector<HTMLElement>('#hint')!;
document.documentElement.lang = language;

const sim = ajar(HOME);
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

function openPicture(): Picture | null {
  try {
    return new Picture(canvas, sim, still);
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
  hint.append(look, text.keys, document.createElement('br'), text.you, document.createElement('br'), text.road, document.createElement('br'), text.someone);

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
  let coat = Number(lastTime(COAT));
  if (!(coat in COATS)) coat = 0;
  sim.things.arrange(lastPlaces());
  let { moves } = sim.things;
  const yours = new Posture(COATS[coat]);
  addEventListener('keydown', (e) => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'KeyM') mapCanvas.hidden = !mapCanvas.hidden;
    if (e.code === 'KeyV') picture.outside.on = !picture.outside.on;
    if (e.code !== 'KeyC') return;
    coat = (coat + 1) % COATS.length;
    yours.wear(COATS[coat]!);
    picture.outside.show();
    keep(COAT, String(coat));
  });

  const you = new Keyboard(canvas);
  const others = sim.others.map((body) => ({ body, mind: new Resident(text.back), posture: new Posture() }));
  const postures = [yours, ...others.map((o) => o.posture)];
  const map = new PlainMap(mapCanvas);
  const gait = new Gait(still);
  const car = new Bearings(still);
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
    car.follow(sim.car, between, sim.timeOf(between));
    for (const [i, one] of sim.everybody.entries()) postures[i]!.follow(one, between, sim.timeOf(between), car);
    picture.show(sim, between, gait, postures, car);
    sound?.show(sim, between, gait, postures, car);
    if (sim.things.moves > moves) {
      ({ moves } = sim.things);
      keep(PLACES, JSON.stringify(sim.things.arrangement()));
    }
    const before = sim.things.before(sim.you);
    const does = sim.you.car ? (sim.you.car.slow ? text.drive : '') : sim.things.held(sim.you) ? text.put : sim.boards(sim.you) ? text.board : '';
    const what = does || (before && !sim.you.car ? text.take(text.things[before.name] ?? before.name) : '');
    const said = sim.heard ?? [what, sim.strays ? text.rewind : ''].filter(Boolean).join(' · ');
    // Told again and again, a screen reader would say it again and again.
    if (caption.textContent !== said) caption.textContent = said;
    if (!mapCanvas.hidden) map.show(sim, between);
    requestAnimationFrame(frame);
  });
}

/** What was kept of the last visit. */
function lastTime(what: string): string | null {
  try {
    return localStorage.getItem(what);
  } catch (error) {
    // Some browsers keep nothing for a page like this. Then every visit is the first.
    console.warn(`No ${what} from last time:`, error);
    return null;
  }
}

function lastPlaces(): Arrangement {
  try {
    return (JSON.parse(lastTime(PLACES) ?? '{}') as Arrangement | null) ?? {};
  } catch (error) {
    console.warn('Nobody knows any more where everything was:', error);
    return {};
  }
}

function keep(what: string, is: string): void {
  try {
    localStorage.setItem(what, is);
  } catch (error) {
    console.warn(`The ${what} is only for this visit:`, error);
  }
}
