import type { Sim } from '../sim/sim';
import { EARTH } from '../sim/world';

/** Metres from one footfall to the next at a walk, with the weight you know. */
const STRIDE = 1.5;
/** The most footfalls in a second. Whoever is faster takes longer strides. */
const CADENCE = 4;
/** Metres per second from where on speed is felt, and at which it is all there is. */
const RUSH = { from: 5, to: 55 };
/** How high the head swings from step to step, in metres. */
const SWING = 0.035;
/** What a landing does to the knees: how stiff they are, and how soon they are still again. */
const KNEES = { stiff: 130, damp: 17 };

/**
 * What it feels like to have a body, worked out from what the simulation says: footfalls, the swing of a walk and the
 * give of the knees. With less weight a step carries further, takes longer and swings higher. It is only for the eye and
 * the ear, so the body itself knows nothing of it. It takes no notice of doors either, and goes on through them.
 */
export class Gait {
  /** Metres to add to the height of the eye. */
  lift = 0;
  /** The feet that came down since the time before: how hard, from 0 to 1 and more. */
  footfall = 0;
  /** The same for a landing. */
  landing = 0;
  /** How fast it feels, from 0 at a walk to 1. The eye sees more to the sides for it. */
  rush = 0;
  /** The same for the ear, which nobody gets ill from, and which hears a fall too. */
  wind = 0;

  private phase = 0;
  private long = STRIDE;
  private pace = 0;
  private sink = { at: 0, speed: 0 };
  private falling = 0;
  private time = 0;

  /** `still` is for people whom a swinging view makes ill. */
  constructor(private readonly still: boolean) {}

  /** Once for every picture. */
  follow(sim: Sim, between: number): void {
    const { velocity: v, on, world } = sim.body;
    const now = sim.timeOf(between);
    const dt = Math.max(0, Math.min(0.1, now - this.time));
    this.time = now;
    this.footfall = this.landing = 0;
    const speed = Math.hypot(v[0], v[2]);
    const light = Math.sqrt(EARTH / world.gravity);
    // The next steps are as long as the new weight makes them, not at once but within a second.
    this.long += (STRIDE * light - this.long) * Math.min(1, dt * 3);
    const felt = (fast: number): number => Math.min(1, Math.max(0, (fast - RUSH.from) / (RUSH.to - RUSH.from)));
    this.wind += (felt(Math.hypot(speed, v[1])) - this.wind) * Math.min(1, dt * 6);
    this.rush = this.still ? 0 : this.rush + (felt(speed) - this.rush) * Math.min(1, dt * 4);
    this.pace += ((on ? Math.min(1, speed / 3) : 0) - this.pace) * Math.min(1, dt * 8);

    if (sim.you.car) {
      // The springs of the car do what the knees did.
      this.falling = this.pace = 0;
    } else if (on) {
      const before = Math.floor(this.phase);
      this.phase += (speed * dt) / Math.max(this.long, speed / CADENCE);
      if (Math.floor(this.phase) > before) this.footfall = 0.45 + 0.55 * Math.min(1, speed / 3.6);
      // Whoever is taken back at once never lands.
      if (this.falling > 1 && !sim.rewinding) {
        this.landing = this.falling / 3;
        this.sink.speed -= Math.min(2.2, this.falling * 0.42);
        this.phase = Math.floor(this.phase) + 0.02;
      }
    }
    this.falling = on || sim.you.car ? 0 : Math.max(0, -v[1]);

    // In small steps, or a slow picture would throw it about.
    for (let left = dt; left > 0; left -= 0.008) {
      const t = Math.min(left, 0.008);
      this.sink.speed += (-KNEES.stiff * this.sink.at - KNEES.damp * this.sink.speed) * t;
      this.sink.at += this.sink.speed * t;
    }
    // Lowest as a foot comes down, highest halfway to the next.
    const swing = (0.5 - 0.5 * Math.cos(this.phase * 2 * Math.PI)) * SWING * (this.long / STRIDE) ** 1.6;
    this.lift = this.still ? 0 : swing * this.pace + this.sink.at;
  }
}
