import type { Pose } from '../sim/door';
import { carry, leafAngle, LEAF, seenFrom } from '../sim/door';
import type { Sim } from '../sim/sim';
import type { Stuff, World } from '../sim/world';
import type { Gait } from './gait';
import type { View } from './view';

const files = import.meta.glob<string>('./sounds/*.mp3', { query: '?url', import: 'default', eager: true });

/** Sounds that go round and round. They last whole seconds, and their first half second comes again after that, so that the turn can be anywhere in it. */
const ROUND = 0.25;
/** Several of a kind in one file, one after the other, each that many seconds long. */
const SPLIT = { marble: 0.5, rock: 0.5, splash: 0.6, land: 0.6 };
type Hit = keyof typeof SPLIT;

const footfalls: Partial<Record<Stuff, Hit>> = { rock: 'rock', ledge: 'rock', cliff: 'rock', pool: 'splash' };
/** Metres from the door at which half of the other world is heard of what is heard on the sill. */
const EARSHOT = 1.8;

/** One world as it is heard: everything in it goes through here, and is muffled if you are not in it. */
interface Room {
  loud: GainNode;
  clear: BiquadFilterNode;
  side: StereoPannerNode;
}

/**
 * What you hear. Both worlds sound all the time. On the sill they are as loud and as clear as each other, whichever of
 * them you are in, so stepping through is as smooth for the ear as it is for the eye.
 */
export class Sound implements View {
  private readonly context = new AudioContext();
  private readonly out = this.context.createGain();
  private readonly rooms: Record<World['name'], Room> = { plaza: this.room(), low: this.room() };
  private readonly water = this.context.createGain();
  private readonly hits = new Map<Hit, AudioBuffer>();
  private last = -1;

  constructor() {
    this.out.gain.value = 0;
    this.out.gain.setTargetAtTime(0.9, this.context.currentTime + 0.1, 0.8);
    this.out.connect(this.context.destination);
    this.water.gain.value = 0;
    this.water.connect(this.rooms.plaza.loud);
    void this.loop('plaza', this.rooms.plaza.loud);
    void this.loop('low', this.rooms.low.loud);
    void this.loop('water', this.water);
    for (const hit of Object.keys(SPLIT) as Hit[]) void this.load(hit).then((b) => b && this.hits.set(hit, b));
    document.addEventListener('visibilitychange', () => void (document.hidden ? this.context.suspend() : this.context.resume()));
  }

  /** For everything somebody does on the page. Browsers let it make sounds only after some of these, and don't agree on which. */
  wake(): void {
    if (this.context.state !== 'running') void this.context.resume();
  }

  show(sim: Sim, between: number, gait: Gait): void {
    const eye = sim.eye(between);
    const [way] = sim.waysOut(eye.world);
    for (const world of sim.worlds) {
      const [near, open, side] = way ? this.throughDoor(eye, way.here) : [0, 0, 0];
      const here = world === eye.world;
      this.tune(this.rooms[world.name], here ? Math.sqrt(1 - near / 2) : Math.sqrt(near / 2) * open, here ? 1 : near * open, here ? 0 : side * (1 - near));
    }
    const plaza = sim.worlds.find((w) => w.name === 'plaza')!;
    const at = eye.world === plaza || !way ? eye.at : carry(way, eye).at;
    const far = Math.min(
      ...plaza.solids.filter((b) => b.of === 'pool').map(({ min, max }) => Math.hypot(Math.max(min[0] - at[0], 0, at[0] - max[0]), Math.max(min[2] - at[2], 0, at[2] - max[2]))),
    );
    this.set(this.water.gain, 0.9 / (1 + (far / 2.2) ** 2));

    const of = footfalls[sim.body.on ?? 'paving'] ?? 'marble';
    if (gait.landing) {
      this.hit('land', 0.5 * Math.min(1.6, gait.landing));
      this.hit(of, 0.8 * Math.min(1.5, gait.landing));
    } else if (gait.footfall) this.hit(of, 0.5 * gait.footfall);
  }

  /** How near the sill is, how much the leaf lets through, and to which side it is, each up to 1. */
  private throughDoor(eye: Pose, here: World['doorways'][number]): [number, number, number] {
    const [x, , z] = seenFrom(here, eye.at);
    const far = Math.hypot(x, z);
    // From behind there is only what comes round the edges.
    const front = Math.min(1, Math.max(0.15, 1 + z));
    const to = Math.atan2(eye.at[0] - here.at[0], eye.at[2] - here.at[2]) - eye.yaw;
    return [1 / (1 + (far / EARSHOT) ** 2), (leafAngle(here, eye.at) / LEAF.open) ** 1.5 * front, -Math.sin(to)];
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

  private hit(of: Hit, loud: number): void {
    const buffer = this.hits.get(of);
    // While it is silent they would pile up, and all come at once when it isn't.
    if (!buffer || this.context.state !== 'running') return;
    const count = Math.round(buffer.duration / SPLIT[of]);
    // Any but the last one, so that it never sounds like a machine.
    let which = Math.floor(Math.random() * count);
    if (which === this.last) which = (which + 1) % count;
    if (of !== 'land') this.last = which;
    const source = new AudioBufferSourceNode(this.context, { buffer, playbackRate: 0.94 + Math.random() * 0.12 });
    source.connect(new GainNode(this.context, { gain: loud * (0.85 + Math.random() * 0.3) })).connect(this.out);
    source.start(0, which * SPLIT[of], SPLIT[of]);
  }

  private async loop(name: string, to: AudioNode): Promise<void> {
    const buffer = await this.load(name);
    if (!buffer) return;
    const source = new AudioBufferSourceNode(this.context, { buffer, loop: true, loopStart: ROUND, loopEnd: Math.floor(buffer.duration) + ROUND });
    source.connect(to);
    source.start(0, ROUND);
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
