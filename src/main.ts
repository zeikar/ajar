import './style.css';
import { Catalogue } from './catalogue';
import { Keyboard } from './minds/keyboard';
import { HOME, Resident } from './minds/resident';
import { SmallTalk } from './minds/talk';
import { ajar } from './sim/ajar';
import { DT } from './sim/someone';
import type { Arrangement } from './sim/things';
import { TalkField } from './talk-field';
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
/** What the coat of the last visit is kept under, where everything at home was put, and what its floor and walls are done in. */
const [COAT, PLACES, FINISHES] = ['ajar coat', 'ajar home', 'ajar finishes'];
/** For how many milliseconds you are told that you can decorate when you come home, and why something you asked for while you decorate wasn't done. */
const [WELCOME, REFUSED] = [8000, 2500];
/** How near somebody has to be for you to be told that you can talk to them, in metres. */
const CHAT = 5;

const canvas = document.querySelector<HTMLCanvasElement>('#picture')!;
const mapCanvas = document.querySelector<HTMLCanvasElement>('#map')!;
const caption = document.querySelector<HTMLElement>('#caption')!;
const hint = document.querySelector<HTMLElement>('#hint')!;
const credit = document.querySelector<HTMLElement>('#credit')!;
const yourWords = document.querySelector<HTMLElement>('#yours')!;
const aim = document.querySelector<HTMLElement>('#aim')!;
/** The page before there is a picture. */
const first = document.querySelector<HTMLElement>('#first')!;
const firstWords = first.querySelector('p')!;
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

firstWords.textContent = text.opening;
// It has to be on the screen before the graphics card gets busy. A tab behind others is never asked for a picture, and goes on without.
await new Promise((go) => {
  requestAnimationFrame(() => setTimeout(go));
  setTimeout(go, 300);
});
const picture = openPicture();
if (picture) {
  // Without it the first picture only takes longer.
  await picture.load().catch(console.error);
  start(picture);
} else firstWords.textContent = text.noWebgl;

function start(picture: Picture): void {
  const look = document.createElement('strong');
  look.textContent = text.look;
  // One may be plugged in later.
  const mouse = matchMedia('(any-pointer: fine)');
  const tell = (): void => {
    if (!mouse.matches) return hint.replaceChildren(text.noMouse);
    // The last one is for VISION.md: hard to tell, never lied about.
    hint.replaceChildren(look, text.keys, document.createElement('br'), text.you, document.createElement('br'), text.yours, document.createElement('br'), text.road, document.createElement('br'), text.someone);
  };
  mouse.addEventListener('change', tell);
  tell();

  const free = (): boolean => document.pointerLockElement !== canvas;
  async function lookAround(): Promise<void> {
    if (!free()) return;
    try {
      await canvas.requestPointerLock();
    } catch (error) {
      // Browsers refuse for a second after Esc. The hint is still there, and dragging turns the head too.
      console.warn(error);
    }
  }
  canvas.addEventListener('click', lookAround);
  let coat = Number(lastTime(COAT));
  if (!(coat in COATS)) coat = 0;
  sim.things.arrange((lastOf(PLACES) ?? {}) as Arrangement);
  sim.things.refinish(lastOf(FINISHES));
  let { moves } = sim.things;
  const yours = new Posture(COATS[coat]);
  const you = new Keyboard(canvas);
  const catalogue = new Catalogue(document.querySelector<HTMLElement>('#catalogue')!, (thing, to) => picture.portray(thing, to), (deed, mouse) => {
    you.wants(deed);
    // Now it wants to be put somewhere.
    if (mouse && 'take' in deed) void lookAround();
  });
  /** Whether the first picture is there. Until then the keys open nothing that nobody could see. */
  let open = false;
  // Back from there, Enter is for talking again.
  credit.addEventListener('click', () => (document.activeElement as HTMLElement | null)?.blur());
  let talked = false;
  const field = new TalkField(document.querySelector<HTMLFormElement>('#talk')!, (words) => {
    you.says(words);
    talked ||= sim.inEarshot.length > 0;
  });
  addEventListener('keydown', (e) => {
    if (!open || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'KeyM') mapCanvas.hidden = !mapCanvas.hidden;
    if (e.code === 'KeyB' && (you.decorating || sim.things.mayDecorate(sim.you))) {
      you.decorating = !you.decorating;
      // Out of your own eyes, since what you look at is what you get hold of.
      picture.outside.end();
    }
    // From behind, neither would be before the dot any more. And the keys are taken.
    if (you.decorating) return;
    if (e.key === 'Enter' && !(e.target instanceof HTMLAnchorElement)) {
      // Or the field would be sent at once.
      e.preventDefault();
      you.letGo();
      // Google Analytics (index.html) takes note of forms. Whoever talks is told that it goes nowhere, so from here on it hears nothing at all.
      Object.assign(window, { 'ga-disable-G-TL9N5ZKRN2': true });
      field.open = true;
    }
    if (e.code === 'KeyV') picture.outside.on = !picture.outside.on;
    if (e.code !== 'KeyC') return;
    coat = (coat + 1) % COATS.length;
    yours.wear(COATS[coat]!);
    picture.outside.show();
    keep(COAT, String(coat));
  });

  const others = sim.others.map((body) => ({ body, mind: new Resident(text.back, new SmallTalk(text.small)), posture: new Posture() }));
  const postures = [yours, ...others.map((o) => o.posture)];
  const map = new PlainMap(mapCanvas);
  const gait = new Gait(still);
  const car = new Bearings(still);
  let sound: Sound | null = null;
  for (const deed of ['pointerdown', 'pointerup', 'keydown'] as const) addEventListener(deed, () => (sound ??= new Sound()).wake());
  let last = performance.now();
  let cameHome = -Infinity;
  let { refusal } = sim.things;
  let refusedAt = -Infinity;
  let owed = 0;
  requestAnimationFrame(frame);
  function frame(now: number): void {
    // The first frame can be stamped a little before `last`.
    owed += Math.min(Math.max(0, now - last) / 1000, LONGEST);
    picture.sharpness.tell((now - last) / 1000);
    last = now;
    sim.turn(you.turned());
    you.typing = field.open;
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
      keep(FINISHES, JSON.stringify(sim.things.finishes));
    }
    const may = sim.things.mayDecorate(sim.you);
    if (!may) [you.decorating, cameHome] = [false, now];
    if (sim.things.refusal !== refusal) [refusal, refusedAt] = [sim.things.refusal, now];
    if (catalogue.open !== you.decorating) catalogue.open = you.decorating;
    if (catalogue.open) catalogue.show(sim.things.sideOf(sim.you), sim.things.finishes, free());
    aim.hidden = !you.decorating || free();
    hint.hidden = credit.hidden = you.decorating || field.open || !free();
    if (field.open) field.show(sim.inEarshot.length > 0);
    const yourLine = sim.body.saying ?? '';
    yourWords.hidden = !yourLine;
    if (yourLine && yourWords.textContent !== yourLine) yourWords.textContent = yourLine;
    const said = you.decorating ? (refusal && now - refusedAt < REFUSED ? text.decorating.refused[refusal.why] : decorating(!free())) : about(may && now - cameHome < WELCOME, !talked && !field.open);
    // Told again and again, a screen reader would say it again and again.
    if (caption.textContent !== said) caption.textContent = said;
    if (!mapCanvas.hidden) map.show(sim, between);
    if (open) requestAnimationFrame(frame);
    else void enter();
  }

  /** Goes in once the first picture is there. The graphics card has everything to load for it, and is asked for nothing else until then. */
  async function enter(): Promise<void> {
    await picture.drawn().catch(console.error);
    open = true;
    first.classList.add('open');
    document.querySelector<HTMLElement>('#words')!.inert = false;
    setTimeout(() => first.remove(), 1000);
    requestAnimationFrame((now) => frame((last = now)));
  }
}

/** What you can do with what is before you, or in your hands, or what somebody says. `home` is whether you have just come home, and `talk` whether to tell you that you can talk to somebody before you. */
function about(home: boolean, talk: boolean): string {
  const { things, you } = sim;
  const before = things.before(you);
  const does = you.car ? (you.car.slow ? text.drive : '') : things.held(you) ? text.put : sim.boards(you) ? text.board : '';
  const what = does || (before && !you.car ? text.take(text.things[before.kind]!) : '');
  const near = talk && !what && sim.senses().others.some((o) => Math.hypot(o.at[0] - sim.body.at[0], o.at[2] - sim.body.at[2]) < CHAT);
  if (sim.heard !== null) return sim.heard || '…';
  return [what, sim.strays ? text.rewind : '', home && !does ? text.decorate : '', near ? text.talk.hint : ''].filter(Boolean).join(' · ');
}

/** The same while you decorate. */
function decorating(clicks: boolean): string {
  const { hold, see, hand } = text.decorating;
  const held = sim.things.held(sim.you);
  const before = held ? null : sim.things.before(sim.you);
  if (held) return hold(text.things[held.kind]!, hand(clicks), held.on !== 'wall');
  return before ? see(text.things[before.kind]!, hand(clicks)) : '';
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

/** The same where there is more to it than a word. */
function lastOf(what: string): unknown {
  try {
    return JSON.parse(lastTime(what) ?? 'null');
  } catch (error) {
    console.warn(`Nobody can read the ${what} of last time any more:`, error);
    return null;
  }
}

function keep(what: string, is: string): void {
  try {
    localStorage.setItem(what, is);
  } catch (error) {
    console.warn(`The ${what} is only for this visit:`, error);
  }
}
