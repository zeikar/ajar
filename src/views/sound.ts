import type { Passage, Pose } from '../sim/door';
import { carry, LEAF, seenFrom } from '../sim/door';
import type { Sim } from '../sim/sim';
import type { Box, Stuff, Vec, World } from '../sim/world';
import { minus, turn } from '../sim/world';
import type { Bearings } from './car';
import type { Posture } from './figure';
import type { Gait } from './gait';
import type { View } from './view';

const files = import.meta.glob<string>('./sounds/*.mp3', { query: '?url', import: 'default', eager: true });

/** Sounds that go round and round. They last whole seconds, and their first half second comes again after that, so that the turn can be anywhere in it. */
const ROUND = 0.25;
/** Several of a kind in one file, one after the other, each that many seconds long. */
const SPLIT = { marble: 0.5, rock: 0.5, wood: 0.5, splash: 0.6, land: 0.6, dash: 1, gate: 0.5, sail: 0.6, thud: 0.6 };
type Hit = keyof typeof SPLIT;

const footfalls: Partial<Record<Stuff, Hit>> = { rock: 'rock', ledge: 'rock', cliff: 'rock', pool: 'splash', wood: 'wood', thing: 'wood' };
/** Metres from the door at which half of the other world is heard of what is heard on the sill. */
const EARSHOT = 1.8;

/** One world as it is heard: everything in it goes through here, and is muffled if you are not in it. */
interface Room {
  loud: GainNode;
  clear: BiquadFilterNode;
  side: StereoPannerNode;
}

/** Whether the way from one place to the other leads under a beam. */
const passes = ({ min, max }: Box, a: Vec, b: Vec): boolean =>
  ([[0, 2], [2, 0]] as const).some(
    ([along, across]) => max[across] - min[across] > 1 && b[across] > min[across] && b[across] < max[across] && (a[along] - min[along]) * (b[along] - min[along]) < 0,
  );

/**
 * What you hear. All worlds sound all the time. On the sill they are as loud and as clear as each other, whichever of
 * them you are in, so stepping through is as smooth for the ear as it is for the eye.
 */
export class Sound implements View {
  private readonly context = new AudioContext();
  private readonly out = this.context.createGain();
  private readonly rooms: Record<World['name'], Room> = { plaza: this.room(), low: this.room(), neon: this.room(), home: this.room() };
  private readonly water = this.context.createGain();
  /** The air in your ears. */
  private readonly wind = this.context.createGain();
  /** The car that you sit in. */
  private readonly motor = this.context.createGain();
  private hum: AudioBufferSourceNode | null = null;
  private readonly hits = new Map<Hit, AudioBuffer>();
  private last = -1;
  private was: { eye: Pose; hurled: boolean; sailing: boolean; moves: number } | null = null;

  constructor() {
    this.out.gain.value = 0;
    this.out.gain.setTargetAtTime(0.9, this.context.currentTime + 0.1, 0.8);
    this.out.connect(this.context.destination);
    this.water.gain.value = 0;
    this.water.connect(this.rooms.plaza.loud);
    this.wind.gain.value = 0;
    this.wind.connect(this.out);
    this.motor.gain.value = 0;
    this.motor.connect(this.out);
    for (const [name, { loud }] of Object.entries(this.rooms)) void this.loop(name, loud);
    void this.loop('water', this.water);
    void this.loop('wind', this.wind);
    void this.loop('motor', this.motor).then((hum) => (this.hum = hum));
    for (const hit of Object.keys(SPLIT) as Hit[]) void this.load(hit).then((b) => b && this.hits.set(hit, b));
    document.addEventListener('visibilitychange', () => void (document.hidden ? this.context.suspend() : this.context.resume()));
  }

  /** For everything somebody does on the page. Browsers let it make sounds only after some of these, and don't agree on which. */
  wake(): void {
    if (this.context.state !== 'running') void this.context.resume();
  }

  show(sim: Sim, between: number, gait: Gait, postures: readonly Posture[], car: Bearings): void {
    const eye = sim.eye(between);
    const ways = sim.waysOut(eye.world);
    const doors = ways.map((way) => this.throughDoor(eye, way, sim.leafOf(way.door, between)));
    const nearest = Math.max(0, ...doors.map(([near]) => near));
    this.tune(this.rooms[eye.world.name], Math.sqrt(1 - nearest / 2), 1, 0);
    for (const [i, way] of ways.entries()) {
      const [near, open, side] = doors[i]!;
      this.tune(this.rooms[way.world.name], Math.sqrt(near / 2) * open, near * open, side * (1 - near));
      // What comes in over there by the other doors is heard as well, but not much of it.
      const there = carry(way, eye);
      for (const next of sim.waysOut(way.world)) {
        if (next.world === eye.world) continue;
        const [far, ajar, to] = this.throughDoor(there, next, sim.leafOf(next.door, between));
        this.tune(this.rooms[next.world.name], Math.sqrt(far / 2) * ajar * near, far * ajar * near, to * (1 - far));
      }
    }
    const plaza = sim.worlds.find((w) => w.name === 'plaza')!;
    const way = ways.find((w) => w.world === plaza);
    const { at } = way ? carry(way, eye) : eye;
    const far = Math.min(
      ...plaza.solids.filter((b) => b.of === 'pool').map(({ min, max }) => Math.hypot(Math.max(min[0] - at[0], 0, at[0] - max[0]), Math.max(min[2] - at[2], 0, at[2] - max[2]))),
    );
    this.set(this.water.gain, 0.9 / (1 + (far / 2.2) ** 2));

    this.set(this.wind.gain, 1.1 * gait.wind ** 1.3);

    // The faster, the higher and the louder it hums, and in the air there is nothing to hold it.
    this.set(this.motor.gain, sim.you.car ? 0.12 + 0.4 * (1 - Math.exp(-car.speed / 5)) : 0);
    if (this.hum) this.set(this.hum.playbackRate, 0.62 + 0.07 * Math.min(14, car.speed) + (sim.you.car && !sim.body.on ? 0.12 : 0));
    if (car.thud) this.hit('thud', 0.7 * car.thud);

    const { was } = this;
    // By a pad, or back from a fall. Both last longer than a picture.
    const hurled = sim.thrown || sim.rewinding;
    const { sailing } = sim.body;
    const { moves } = sim.things;
    this.was = { eye, hurled, sailing, moves };
    // Up it fills with air, and down there is only the cloth.
    if (was && sailing !== was.sailing) this.hit('sail', sailing ? 0.5 + 0.4 * gait.wind : 0.15);
    // Something is put down, or cleared away, or a wall is done up.
    if (was && moves > was.moves) this.hit('wood', 0.35);
    if (was?.eye.world === eye.world) {
      if (hurled && !was.hurled) this.hit('dash', 0.8);
      // Whoever has just gone round an endless road is far from where they were, but went through nothing.
      const near = Math.abs(eye.at[0] - was.eye.at[0]) < 100;
      if (near && eye.world.solids.some((b) => b.of === 'neon' && b.min[1] > eye.at[1] && passes(b, was.eye.at, eye.at))) this.hit('gate', 0.3 + 0.5 * gait.wind);
    }

    const of = footfalls[sim.body.on ?? 'paving'] ?? 'marble';
    if (gait.landing) {
      this.hit('land', 0.5 * Math.min(1.6, gait.landing));
      this.hit(of, 0.8 * Math.min(1.5, gait.landing));
    } else if (gait.footfall) this.hit(of, 0.5 * gait.footfall);

    for (const [i, { body }] of sim.others.entries()) {
      const { footfall, landing } = postures[i + 1]!;
      const loud = Math.max(footfall, landing);
      const by = ways.findIndex((w) => w.world === body.world);
      if (!loud || (body.world !== eye.world && by < 0)) continue;
      const here = by < 0 ? eye : carry(ways[by]!, eye);
      const [x, y, z] = minus(body.at, here.at);
      // What the door does to it is up to the room. How far away the door is has no say, for the steps have a distance of their own.
      const near = by < 0 ? 1 : doors[by]![0];
      // No nearer than the door either, for whoever is behind it.
      const far = Math.max(Math.hypot(x, y, z), EARSHOT * Math.sqrt(1 / near - 1));
      const side = turn([x, 0, z], -here.yaw)[0] / Math.max(1, far);
      this.hit(footfalls[body.on ?? 'paving'] ?? 'marble', (0.6 * Math.min(1.5, loud) * Math.sqrt((2 - near) / near)) / (1 + (far / 3) ** 2), side, this.rooms[body.world.name].loud);
    }
  }

  /** How near the sill is, how much the leaf lets through, and to which side it is, each up to 1. */
  private throughDoor(eye: Pose, { here }: Passage, leaf: number): [number, number, number] {
    const [x, , z] = seenFrom(here, eye.at);
    const far = Math.hypot(x, z);
    // From behind there is only what comes round the edges.
    const front = Math.min(1, Math.max(0.15, 1 + z));
    const to = Math.atan2(eye.at[0] - here.at[0], eye.at[2] - here.at[2]) - eye.yaw;
    return [1 / (1 + (far / EARSHOT) ** 2), (leaf / LEAF.open) ** 1.5 * front, -Math.sin(to)];
  }

  private room(): Room {
    const [loud, clear, side] = [this.context.createGain(), this.context.createBiquadFilter(), this.context.createStereoPanner()];
    loud.gain.value = 0;
    loud.connect(clear).connect(side).connect(this.out);
    return { loud, clear, side };
  }

  private tune({ loud, clear, side }: Room, much: number, clearly: number, to: number): void {
    this.set(loud.gain, much);
    this.set(clear.frequency, 500 * 40 ** clearly);
    this.set(side.pan, to);
  }

  /** Not at once, or it would crackle. */
  private set(what: AudioParam, to: number): void {
    what.setTargetAtTime(to, this.context.currentTime, 0.05);
  }

  private hit(of: Hit, loud: number, side?: number, to: AudioNode = this.out): void {
    const buffer = this.hits.get(of);
    // While it is silent they would pile up, and all come at once when it isn't.
    if (!buffer || this.context.state !== 'running') return;
    const count = Math.round(buffer.duration / SPLIT[of]);
    // Any but the last one, so that it never sounds like a machine.
    let which = Math.floor(Math.random() * count);
    if (which === this.last) which = (which + 1) % count;
    if (of !== 'land') this.last = which;
    const source = new AudioBufferSourceNode(this.context, { buffer, playbackRate: 0.94 + Math.random() * 0.12 });
    const heard = source.connect(new GainNode(this.context, { gain: loud * (0.85 + Math.random() * 0.3) }));
    // Even in the middle a panner takes some of it away, so what is your own goes past it.
    (side === undefined ? heard : heard.connect(new StereoPannerNode(this.context, { pan: side }))).connect(to);
    source.start(0, which * SPLIT[of], SPLIT[of]);
  }

  private async loop(name: string, to: AudioNode): Promise<AudioBufferSourceNode | null> {
    const buffer = await this.load(name);
    if (!buffer) return null;
    const source = new AudioBufferSourceNode(this.context, { buffer, loop: true, loopStart: ROUND, loopEnd: Math.floor(buffer.duration) + ROUND });
    source.connect(to);
    source.start(0, ROUND);
    return source;
  }

  /** Without a sound the rest goes on. */
  private async load(name: string): Promise<AudioBuffer | null> {
    try {
      const answer = await fetch(files[`./sounds/${name}.mp3`]!);
      if (!answer.ok) throw new Error(`${name}: ${answer.status}`);
      return await this.context.decodeAudioData(await answer.arrayBuffer());
    } catch (error) {
      console.warn('No sound:', error);
      return null;
    }
  }
}
