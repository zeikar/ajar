import * as THREE from 'three';
import { CAR } from '../sim/car';
import type { Someone } from '../sim/someone';
import { BODY } from '../sim/someone';
import type { World } from '../sim/world';
import { EARTH, minus, turn } from '../sim/world';
import { HELM } from './bodywork';
import type { Bearings } from './car';
import { HELD } from './car';
import { BONE, EACH, ease, JOINT, LIMB, limb, mix } from './bones';
import { Coat, Tail } from './cloth';

const { sin, cos, min, max, abs, hypot, exp, sqrt, PI, sign, floor, atan2, round } = Math;
const clamp = (x: number, low = 0, high = 1): number => min(high, max(low, x));
const wrap = (x: number): number => x - floor(x);
/** The share of the way that is gone after `dt` at that many e-foldings a second. */
const soon = (dt: number, rate: number): number => 1 - exp(-dt * rate);

const [THIGH, SHIN] = [JOINT.hip[1] - JOINT.knee[1], JOINT.knee[1] - JOINT.ankle[1]];
/** The longest a leg gets. A straight one would snap. */
const REACH = (THIGH + SHIN) * 0.997;
const [UPPER, LOWER] = [JOINT.shoulder[1] - JOINT.elbow[1], JOINT.elbow[1] - JOINT.wrist[1]];
const SOLE = JOINT.ankle[1];
/** Where the foot rolls off, behind and before the ankle. */
const [HEEL, BALL] = [0.05, JOINT.toes[2]];

/** Slower than that is standing, in metres per second. */
const STILL = 0.2;
/** How far the hips turn away from the look before the feet follow, and how far they turn towards the way of travel. */
const TWIST = 0.87;

/** Where the feet of whoever sits in the car are, told as their body is if they stood there. */
const PEDALS = { aside: 0.115, y: 0.33 + BODY.eye - CAR.eye, z: -0.64 };
/** How far they lean back, and how far round they can look without the car. */
const [BACK, NECK] = [0.13, 1.45];
/** From the wrist to what the fingers close on. */
const GRIP = 0.085;

const vector = (): THREE.Vector3 => new THREE.Vector3();
const turned = (): THREE.Quaternion => new THREE.Quaternion();
const [X, Y, Z] = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)];
const spin = turned();
/** Turns it further, about one of its own axes. */
const about = (q: THREE.Quaternion, axis: THREE.Vector3, angle: number): THREE.Quaternion => q.multiply(spin.setFromAxisAngle(axis, angle));

/** What the legs do at some speed. */
interface Pace {
  /** Steps with the same foot in a second, and the share of that time that it is on the ground. */
  rate: number;
  duty: number;
}

/** Steps grow with speed and with less weight, and what a leg can reach says how long a foot stays down: from about 4 m/s on there are moments with neither. */
function paceOf(speed: number, light: number): Pace {
  const long = (1.1 * speed ** 0.55 + 0.4 * max(0, speed - 4)) * light;
  const rate = max(speed / long, 0.8);
  const duty = (0.98 * (1 - exp(-1.02 * long))) / long;
  // Whoever runs is off again before the leg behind is at its longest.
  return { rate, duty: duty * mix(1, 0.8, ease(0.5, 0.3, duty)) };
}

/** `at` is where the foot stands or stood last, by its ankle, seen from above. */
class Foot {
  readonly at = vector();
  yaw = 0;
  /** Toes up. */
  pitch = 0;
  down = true;
  readonly ankle = vector();
  /** How a step began: where the ankle was, and how far the foot was through its round, or for how long it has been in the air on the spot. */
  readonly from = vector();
  fromYaw = 0;
  fromPitch = 0;
  begun = 0;
  part = 0;
  /** Where the ankle will be when it comes down, and how close that is, from 0 to 1. */
  readonly next = vector();
  soon = 0;
  /** What a landing left over, in metres above the ground, on its way to nothing. */
  over = 0;

  constructor(readonly side: 0 | 1) {}

  /** -1 on the left, 1 on the right. */
  get out(): number {
    return this.side * 2 - 1;
  }

  lift(begun: number): void {
    this.down = false;
    this.from.copy(this.ankle);
    [this.fromYaw, this.fromPitch, this.begun, this.part, this.soon] = [this.yaw, this.pitch, begun, 0, 0];
  }

  /** How high the ankle is over the ground with the foot turned like that, on its heel or its ball. */
  height(pitch: number): number {
    return SOLE * cos(pitch) + (pitch > 0 ? HEEL : BALL) * sin(pitch);
  }

  /** Where the ankle is with the foot on the ground at that place, on its heel or its ball if it isn't flat. */
  rolled(x: number, z: number, yaw: number, pitch: number, to: THREE.Vector3): THREE.Vector3 {
    const over = pitch > 0 ? HEEL : BALL;
    const along = over + SOLE * sin(pitch) - over * cos(pitch);
    return to.set(x + along * sin(yaw), this.height(pitch), z + along * cos(yaw));
  }
}

/**
 * How somebody holds themselves, worked out from what the simulation says: `bones`, and what the coat and the scarf do.
 *
 * Everything is told as the look sees it: x to the right of it, -z ahead, and the origin between the feet. A door turns
 * the look and what somebody moves by alike, so nothing here notices one. A foot that is down stays where it is on the ground
 * whatever the rest does, so it can't slide; a step only says when it goes up and where it comes down next.
 */
export class Bearing {
  /** For every bone three rows of four numbers: what takes a point of the body that stands straight to where it is now. */
  readonly bones = new Float32Array((LIMB.arm + 2 * EACH) * 12);
  /** How far each hand is open, from 0 to 1. */
  readonly open: [number, number] = [0, 0];
  readonly coat = new Coat();
  readonly tail = new Tail();
  /** The foot that came down since the picture before: how hard, from 0 to 1. The same for a landing. */
  footfall = 0;
  landing = 0;

  private last: { now: number; world: World; at: readonly [number, number, number]; yaw: number } | null = null;
  readonly feet: readonly [Foot, Foot] = [new Foot(0), new Foot(1)];
  /** Of the left foot, in rounds. The right one is half a round ahead. */
  private phase = 0;
  private going = false;
  private aloft = false;
  /** How much of the way it goes is ahead of the hips, from -1 to 1. */
  private heading = 1;
  private backwards = false;
  /** Whether the feet are on their way round to where the look is. */
  private following = false;
  /** How far hips and chest are turned from the look. */
  private hips = 0;
  private chest = 0;
  /** How much of a walk there is, of being in the air, of a fall, and of waving, each from 0 to 1. */
  private walks = 0;
  private flies = 0;
  private falls = 0;
  private waves = 0;
  /** Whether the arms are up, the left one and the right one. */
  lifted: readonly boolean[] = [false, false];
  /**
   * How far your own eyes take your arms along, in radians up. If those stayed where they are, looking down would show
   * that they come out of nothing. Up at a sail they do stay, or the hands would leave it.
   */
  along = 0;
  /** How far the sail is up. */
  sails = 0;
  /** How far they sit in a car. */
  private sits = 0;
  /** How fast the air goes by the sail, as the look sees it. */
  readonly air = vector();
  private wave = 0;
  private weight = 1;
  /** The speed it had a moment ago, and how it leans for that and for the one it has. */
  private readonly lagging = vector();
  private readonly sway = vector();
  private falling = 0;
  private readonly sink = { at: 0, speed: 0 };
  /** How far the hips have to come down for the legs to reach the ground. */
  private low = 0;
  time = 0;
  private readonly before = vector();

  /** Once for every picture. `car` is how the one that they may sit in holds itself. */
  follow(one: Someone, between: number, now: number, car?: Bearings): void {
    const { body } = one;
    const eye = one.eye(between);
    const v = new THREE.Vector3(...turn(body.velocity, -body.yaw));
    const last = this.last ?? { now, world: eye.world, at: eye.at, yaw: eye.yaw };
    const dt = clamp(now - last.now, 0, 0.1);
    let round_ = eye.yaw - last.yaw;
    // Doors turn whoever goes through by quarters.
    if (eye.world !== last.world) round_ -= (round(round_ / (PI / 2)) * PI) / 2;
    round_ -= round(round_ / (2 * PI)) * 2 * PI;
    // Others can push somebody aside, which only the place tells. It says nothing where a door or the way round led somewhere else.
    let moved = turn(minus(eye.at, last.at), -eye.yaw);
    if (eye.world !== last.world || hypot(moved[0] - v.x * dt, moved[2] - v.z * dt) > 0.3) moved = [v.x * dt, 0, v.z * dt];
    if (!this.last) this.stand();
    this.last = { now, world: eye.world, at: eye.at, yaw: eye.yaw };
    this.time += dt;
    this.footfall = this.landing = 0;

    if (one.car) return this.ride(one, between, eye.pitch, v, round_, dt, car);
    if (this.sits === 1) for (const foot of this.feet) foot.lift(0);
    this.sits = max(0, this.sits - dt / 0.3);

    this.pass(moved[0], moved[2], round_);
    this.sails = clamp(this.sails + (body.sailing ? dt : -dt) / 0.4);
    this.air.set(...turn(minus(body.world.wind ?? [0, 0, 0], body.velocity), -body.yaw));
    this.weight += (body.world.gravity / EARTH - this.weight) * soon(dt, 2.5);
    const speed = hypot(v.x, v.z);
    const light = sqrt(1 / this.weight);
    const pace = paceOf(max(speed, STILL), light);
    const grounded = body.on !== null;

    if (grounded && this.falling > 1 && !one.rewinding) {
      this.landing = this.falling / 3;
      this.sink.speed -= min(2.6, this.falling * 0.5);
    }
    this.falling = grounded ? 0 : max(0, -v.y);
    this.flies += ((grounded ? 0 : 1) - this.flies) * soon(dt, 9);
    this.walks += ((grounded ? clamp(speed / 1.2) : 0) - this.walks) * soon(dt, 9);
    this.lagging.lerp(v, soon(dt, 5));

    this.heading += (this.head(v, speed, grounded, dt) - this.heading) * soon(dt, 12);
    const { heading } = this;
    if (grounded && this.aloft) this.land(v, speed, pace);
    this.aloft = !grounded;
    if (!grounded) this.float(v, dt);
    else if (speed > STILL) this.walk(v, speed, pace, light, heading, dt);
    else this.settle(dt, round_);
    this.going = grounded && speed > STILL;
    this.pose(eye.pitch, v, speed, pace, body.waving, heading, dt);
    this.coat.follow(this.bones, this.legs, v, this.before, this.weight, round_, this.time, dt, this.sits);
    this.tail.follow(this.bones, v, this.before, this.weight, round_, this.time, dt);
    this.before.copy(v);
  }

  /** In a car: the body goes with that and not with the look, and the hands are on what it is steered with. */
  private ride(one: Someone, between: number, pitch: number, v: THREE.Vector3, round: number, dt: number, springs?: Bearings): void {
    const car = one.car!;
    this.sits = min(1, this.sits + dt / 0.35);
    this.walks = this.flies = this.sails = 0;
    this.going = this.aloft = false;
    this.falling = 0;
    this.weight += (one.body.world.gravity / EARTH - this.weight) * soon(dt, 2.5);
    this.waves = clamp(this.waves + (one.body.waving ? dt : -dt) / 0.3);
    this.wave = this.waves ? this.wave + dt : 0;
    this.lifted = [true, true];
    this.along = 0;
    const off = one.seat(between).yaw - one.eye(between).yaw;
    const yaw = off - Math.round(off / (2 * PI)) * 2 * PI;
    this.hips = yaw;
    /** Everything turns about the eyes. */
    const root = about(turned().setFromAxisAngle(Y, yaw), X, mix(car.before.tilt, car.tilt, between));
    const place = (x: number, y: number, z: number): THREE.Vector3 => vector().set(x, y - BODY.eye, z).applyQuaternion(root).setY(vector().set(x, y - BODY.eye, z).applyQuaternion(root).y + BODY.eye);

    const pelvis = about(root.clone(), X, BACK * 1.4);
    const at = place(0, JOINT.pelvis[1] + 0.004, -0.62 * BACK);
    // The chest turns a little of the way to where they look, and the neck the rest, if it can.
    const chest = clamp(-yaw, -0.5, 0.5);
    const spine = about(about(root.clone(), X, BACK), Y, chest * 0.6);
    const belly = pelvis.clone().slerp(spine, 0.5);
    this.set(BONE.pelvis, pelvis, at, JOINT.pelvis);
    const waist = this.from(pelvis, at, JOINT.pelvis, JOINT.belly);
    this.set(BONE.belly, belly, waist, JOINT.belly);
    const ribs = this.from(belly, waist, JOINT.belly, JOINT.chest);
    this.set(BONE.chest, spine, ribs, JOINT.chest);
    const looks = yaw + chest * 0.6;
    const skull = about(turned().setFromAxisAngle(Y, looks - clamp(looks, -NECK, NECK)), X, clamp(pitch * 0.85, -0.7, 0.75));
    const throat = this.from(spine, ribs, JOINT.chest, JOINT.neck);
    const neck = spine.clone().slerp(skull, 0.5);
    this.set(BONE.neck, neck, throat, JOINT.neck);
    this.set(BONE.head, skull, this.from(neck, throat, JOINT.neck, JOINT.head), JOINT.head);

    for (const foot of this.feet) {
      const { side, out } = foot;
      foot.down = true;
      foot.ankle.lerp(place(out * PEDALS.aside, PEDALS.y, PEDALS.z), this.sits === 1 ? 1 : soon(dt, 12));
      foot.yaw = yaw - out * 0.1;
      foot.pitch = 0.55;
      this.leg(foot, pelvis, at);
      const swings = { swings: 0, runs: 0, leaps: 0, speed: 0, breath: sin(this.time * 1.55), falls: 0 };
      this.arm(foot, spine, ribs, swings);
      const grip = this.sits * (side ? 1 - this.waves : 1);
      if (!grip) continue;
      // The hands are on both sides of the rim, a little up.
      const angle = (side ? 0.55 : PI - 0.55) + mix(car.before.steer, car.steer, between) * HELD;
      const { at: [hx, hy, hz], lean, round: rim } = HELM;
      const [u, w] = [cos(angle) * rim, sin(angle) * rim];
      const held = vector().set(hx + u, hy + w * cos(lean) + 0.01, hz - w * sin(lean) + 0.02);
      // It gives with the springs, and the eyes don't.
      if (springs) held.applyEuler(new THREE.Euler(springs.nod.at, 0, springs.roll.at)).setY(held.y + springs.lift.at);
      this.reach(side, spine, ribs, place(held.x, held.y + BODY.eye - CAR.eye, held.z), root, grip);
    }
    this.coat.follow(this.bones, this.legs, v.clone().multiplyScalar(0.12), this.before, this.weight, round, this.time, dt, this.sits);
    this.tail.follow(this.bones, v.clone().multiplyScalar(0.4), this.before, this.weight, round, this.time, dt);
    // On the way out it starts from there.
    this.lagging.copy(v);
    this.before.copy(v).multiplyScalar(0.12);
  }

  /** Closes a hand on something, with the elbow down and out, by so much of the way. */
  private reach(side: 0 | 1, spine: THREE.Quaternion, ribs: THREE.Vector3, to: THREE.Vector3, root: THREE.Quaternion, much: number): void {
    const joint = sided(JOINT.shoulder, side);
    const shoulder = this.from(spine, ribs, JOINT.chest, joint);
    const down = vector().set((side * 2 - 1) * 0.55, -1, 0.1).applyQuaternion(root);
    const [wrist, elbow, front, hand] = [to.clone(), vector(), vector(), vector()];
    // The wrist is as far before it as the hand is long, and where that is depends on the elbow.
    for (let i = 0; i < 4; i++) {
      const way = wrist.clone().sub(shoulder);
      const far = min((UPPER + LOWER) * 0.995, way.length());
      way.normalize();
      front.copy(down).addScaledVector(way, -down.dot(way)).normalize();
      const share = (UPPER * UPPER + far * far - LOWER * LOWER) / (2 * UPPER * far);
      elbow.copy(shoulder).addScaledVector(way, UPPER * share).addScaledVector(front, UPPER * sqrt(max(0, 1 - share * share)));
      wrist.copy(shoulder).addScaledVector(way, far);
      if (i < 3) wrist.copy(to).addScaledVector(hand.copy(wrist).sub(elbow).normalize(), -GRIP);
    }
    front.negate();
    const [arm, forearm] = [along(shoulder, elbow, front), along(elbow, wrist, front)];
    const was = this.held[side]!;
    const upper = was[0].slerp(arm, much);
    const lower = was[1].slerp(forearm, much);
    this.set(limb(LIMB.arm, side), upper, shoulder, joint);
    const bend = this.from(upper, shoulder, joint, sided(JOINT.elbow, side));
    this.set(limb(LIMB.elbow, side), upper.clone().slerp(lower, 0.5), bend, sided(JOINT.elbow, side));
    this.set(limb(LIMB.forearm, side), lower, bend, sided(JOINT.elbow, side));
    const end = this.from(lower, bend, sided(JOINT.elbow, side), sided(JOINT.wrist, side));
    this.set(limb(LIMB.hand, side), was[2].slerp(lower, much), end, sided(JOINT.wrist, side));
    this.open[side] *= 1 - much;
  }

  /** How each arm, forearm and hand is turned, by itself. */
  private readonly held = [0, 1].map(() => [turned(), turned(), turned()] as const);

  /** At the beginning, on both feet. */
  private stand(): void {
    for (const foot of this.feet) {
      [foot.at.x, foot.at.z, foot.yaw] = this.place(foot, 0);
      foot.rolled(foot.at.x, foot.at.z, foot.yaw, 0, foot.ankle);
    }
  }

  /** Where a foot belongs under hips that are turned so far, and how it is turned itself. */
  private place({ out }: Foot, hips: number, wide = 0.105): [number, number, number] {
    return [out * wide * cos(hips), -out * wide * sin(hips) + 0.02, hips - out * 0.16];
  }

  /** The ground goes by under somebody who moves, and round somebody who turns. */
  private pass(dx: number, dz: number, round: number): void {
    for (const { at, ankle, from, down } of this.feet) {
      for (const p of [at, ankle, from]) p.applyAxisAngle(Y, -round);
      at.x -= dx;
      at.z -= dz;
      if (!down) continue;
      ankle.x -= dx;
      ankle.z -= dz;
    }
    for (const foot of this.feet) [foot.yaw, foot.fromYaw] = [foot.yaw - round, foot.fromYaw - round];
    const most = TWIST + 0.3;
    this.hips = clamp(this.hips - round, -most, most);
    this.chest = clamp(this.chest - round, -0.7, 0.7);
  }

  /** Turns hips and chest, and says what `heading` ought to be. */
  private head(v: THREE.Vector3, speed: number, grounded: boolean, dt: number): number {
    let hips = this.hips;
    if (speed > STILL) {
      const way = atan2(-v.x, -v.z);
      if (abs(way) > 2) this.backwards = true;
      else if (abs(way) < 1.65) this.backwards = false;
      hips = clamp(this.backwards ? way - sign(way) * PI : way, -TWIST, TWIST) * (grounded ? 1 : 0.6);
      this.following = false;
    } else if (this.following || abs(hips) > TWIST) {
      this.following = abs(hips) > 0.04;
      hips = 0;
    }
    this.hips += (hips - this.hips) * soon(dt, speed > STILL ? 8 : 5);
    // On the spot the neck turns alone at first, and then the chest comes with it.
    const chest = mix(sign(this.hips) * (min(abs(this.hips), 0.25) + max(0, abs(this.hips) - 0.25) * 0.4), this.hips * 0.5, this.walks);
    this.chest += (chest - this.chest) * soon(dt, 7);
    return speed > STILL ? cos(atan2(-v.x, -v.z) - this.hips) : 1;
  }

  private walk(v: THREE.Vector3, speed: number, { rate, duty }: Pace, light: number, heading: number, dt: number): void {
    const { feet } = this;
    if (!this.going) {
      // Whichever is further behind goes first, or the one that is up already. After a landing it is the one ahead that is down.
      const behind = (f: Foot): number => (f.at.x * v.x + f.at.z * v.z) / speed;
      const first = feet.find((f) => !f.down) ?? (behind(feet[0]) < behind(feet[1]) - 0.02 ? feet[0] : feet[1]);
      this.phase = wrap(duty + (first.side ? 0.5 : 0));
      if (!first.down) first.lift(duty);
    }
    const gone = rate * dt;
    this.phase = wrap(this.phase + gone);
    const [wx, wz] = [v.x / speed, v.z / speed];
    const runs = ease(0.5, 0.3, duty);
    const span = (duty / rate) * speed;
    const strike = mix(0.32, 0.06, runs) * heading;
    const off = -mix(0.75, 1, runs) * (heading > 0 ? heading : 0.15 * heading) * clamp(speed / 1.4);
    for (const foot of feet) {
      const part = wrap(this.phase + foot.side * 0.5);
      const [x, z, yaw] = this.place(foot, this.hips, mix(0.09, 0.055, ease(1, 8, speed)));
      const ahead = span * mix(0.48, 0.3, runs);
      if (!foot.down && part < gone && part < foot.part) {
        foot.down = true;
        foot.yaw = yaw + foot.out * 0.08;
        foot.at.set(x + wx * ahead - v.x * (part / rate), 0, z + wz * ahead - v.z * (part / rate));
        // Whoever has just changed their mind puts it down closer to where it is.
        const off = foot.rolled(foot.at.x, foot.at.z, foot.yaw, foot.pitch, goal).sub(foot.ankle).setY(0);
        foot.at.sub(off.multiplyScalar(max(0, 1 - (speed * dt + 0.05) / (off.length() + 1e-6))));
        this.footfall = 0.45 + 0.55 * clamp(speed / 3.6);
      }
      const late = min(part - duty, gone);
      // Whoever slows down has it further behind than the time says.
      const behind = ((x - foot.at.x) * wx + (z - foot.at.z) * wz) / (span - ahead);
      if (foot.down && (late >= 0 || behind > 1.05 || hypot(foot.at.x - x, foot.at.z - z) > 0.75)) {
        // It went up a little before this picture.
        const since = max(0, late);
        foot.at.x += v.x * (since / rate);
        foot.at.z += v.z * (since / rate);
        if (late >= 0) this.roll(foot, 1, strike, off, dt);
        foot.lift(part - since);
      }
      foot.part = part;
      if (foot.down) {
        this.roll(foot, max(part / duty, min(1, behind)), strike, off, dt);
        continue;
      }
      const s = clamp((part - foot.begun) / (1 - foot.begun));
      const to = foot.rolled(x + wx * ahead, z + wz * ahead, yaw + foot.out * 0.08, strike, foot.next);
      foot.soon = ease(0.3, 1, s);
      // It leaves the ground as fast as the ground goes by and comes down so as well, but no leg swings further than so.
      const most = min(1, 0.9 / max(1e-6, (speed * (1 - foot.begun)) / rate)) * 0.62;
      const [mx, mz] = [(-v.x * (1 - foot.begun) * most) / rate, (-v.z * (1 - foot.begun) * most) / rate];
      const high = mix(0.05, 0.33, ease(1, 9, speed)) * mix(1, 1.15, clamp(light - 1));
      const bump = sin(PI * s ** mix(0.85, 0.72, runs));
      goal.set(
        hermite(foot.from.x, mx, to.x, mx, s),
        mix(foot.from.y, to.y, ease(0, 1, s)) + high * bump * bump,
        hermite(foot.from.z, mz, to.z, mz, s),
      ).sub(foot.ankle);
      // Whoever runs into a wall is slow at once, but the foot that is up still has to get to its new place.
      foot.ankle.add(goal.clampLength(0, (2.2 * max(speed, this.lagging.length()) + 1.5) * dt));
      foot.pitch = mix(foot.fromPitch, strike, ease(0.05, 0.95, s)) - runs * 0.55 * bump * max(0, heading);
      foot.yaw = mix(foot.fromYaw, yaw + foot.out * 0.08, ease(0, 0.8, s));
      foot.ankle.y = max(foot.ankle.y, foot.height(foot.pitch));
    }
  }

  /** A foot on the ground, from the heel, flat, to the ball. `gone` says how much of its time there is over. */
  private roll(foot: Foot, gone: number, strike: number, off: number, dt: number): void {
    const pitch = strike * (1 - ease(0, 0.22, gone)) + off * clamp((gone - 0.45) / 0.55) ** 1.6;
    const most = (foot.over > 0 ? 8 : 45) * dt;
    foot.pitch += clamp(pitch - foot.pitch, -most, most);
    this.ground(foot, dt);
  }

  private ground(foot: Foot, dt: number): void {
    foot.over = foot.over < 0.002 ? 0 : foot.over * (1 - soon(dt, 28));
    foot.rolled(foot.at.x, foot.at.z, foot.yaw, foot.pitch, foot.ankle).y += foot.over;
  }

  /** On the spot: both feet come down, and then go one after the other to where they belong. */
  private settle(dt: number, round: number): void {
    const [a, b] = this.feet;
    const hips = this.following ? 0 : this.hips;
    const off = (f: Foot): number => {
      const [x, z, yaw] = this.place(f, hips);
      return hypot(f.at.x - x, f.at.z - z) + 0.2 * abs(f.yaw - yaw);
    };
    if (a.down && b.down) {
      // Of two that are about as far off, the one on the side it turns to goes first, or it would step on the other.
      const near = a.yaw + b.yaw < 0 ? a : b;
      const worse = this.following && off(near) > 0.02 && abs(off(a) - off(b)) < 0.12 ? near : off(a) > off(b) ? a : b;
      if (off(worse) > (this.following ? 0.02 : 0.07)) worse.lift(0);
    }
    for (const foot of this.feet) {
      if (foot.down) {
        foot.pitch += -foot.pitch * soon(dt, 12);
        this.ground(foot, dt);
        continue;
      }
      if (this.going) foot.lift(0);
      // Whoever turns fast steps faster, or the foot that stands would be left behind.
      foot.begun += (dt + 0.35 * abs(round)) / 0.34;
      const s = clamp(foot.begun);
      const [x, z, yaw] = this.place(foot, hips);
      const t = ease(0, 1, s);
      foot.ankle.set(mix(foot.from.x, x, t), mix(foot.from.y, SOLE, t) + 0.045 * sin(PI * s) ** 2, mix(foot.from.z, z, t));
      foot.yaw = mix(foot.fromYaw, yaw, t);
      foot.pitch = mix(foot.fromPitch, 0, t);
      foot.ankle.y = max(foot.ankle.y, foot.height(foot.pitch));
      if (s < 1) continue;
      foot.down = true;
      foot.at.set(x, 0, z);
      this.footfall = 0.1;
    }
  }

  /** In the air the legs draw up a little and then reach for the ground. The faster it goes, the more it is a leap. */
  private float(v: THREE.Vector3, dt: number): void {
    const far = clamp(hypot(v.x, v.z) / 14);
    const reaching = ease(0.5, 3, -v.y);
    const leading = this.feet[0].ankle.z < this.feet[1].ankle.z ? 0 : 1;
    for (const foot of this.feet) {
      foot.down = false;
      foot.soon = 0;
      const ahead = foot.side === leading;
      const tread = sin(this.time * 2.1 + foot.side * PI) * 0.03;
      const along = (ahead ? mix(0.16, 0.5, far) : -mix(0.14, 0.52, far)) * mix(1, 0.7, reaching) + tread;
      const [x, z, yaw] = this.place(foot, this.hips, 0.1);
      const back = this.backwards ? -0.4 : 1;
      const up = mix(ahead ? 0.24 : 0.16, 0.035, reaching) + (ahead ? 0.05 : 0.1) * far;
      goal.set(x - sin(this.hips) * along * back, SOLE + up, z - cos(this.hips) * along * back);
      const t = soon(dt, 8);
      foot.ankle.lerp(goal, t);
      foot.pitch = mix(foot.pitch, mix(ahead ? -0.25 : -0.75, -0.3, reaching), t);
      foot.yaw = mix(foot.yaw, yaw, t);
      foot.ankle.y = max(foot.ankle.y, foot.height(foot.pitch));
      // Where it comes down if the ground is there now.
      foot.at.set(foot.ankle.x, 0, foot.ankle.z);
      foot.over = max(0.003, foot.ankle.y - SOLE);
      foot.part = 0;
    }
  }

  /** Where the feet are, there they stand. Whoever goes on running does so from the foot that is ahead. */
  private land(v: THREE.Vector3, speed: number, { duty }: Pace): void {
    for (const foot of this.feet) foot.down = true;
    if (speed <= STILL) return;
    const [a, b] = this.feet;
    const ahead = (a.at.x - b.at.x) * v.x + (a.at.z - b.at.z) * v.z > 0 ? a : b;
    this.phase = wrap(0.02 + ahead.side * 0.5);
    this.going = true;
    for (const foot of this.feet) foot.part = wrap(this.phase + foot.side * 0.5);
    const other = ahead === a ? b : a;
    if (other.part > duty) other.lift(other.part);
  }

  private pose(pitch: number, v: THREE.Vector3, speed: number, { rate, duty }: Pace, waving: boolean, heading: number, dt: number): void {
    const { time, walks, flies, feet, sink } = this;
    const runs = ease(2.5, 8, speed) * walks;
    const leaps = ease(15, 40, speed);
    const idle = 1 - walks;
    /** Of the right foot, from when it comes down. */
    const right = 2 * PI * (this.phase + 0.5);
    const middle = right - PI * duty;

    for (let left = dt; left > 0; left -= 0.008) {
      const t = min(left, 0.008);
      sink.speed += (-110 * sink.at - 15 * sink.speed) * t;
      sink.at += sink.speed * t;
    }
    // Between two steps of a run nothing holds it up, and it goes as high as its weight lets it.
    const rise = min(0.3, (this.weight * EARTH * (max(0, 0.5 - duty) / rate) ** 2) / 8);
    const swing = mix(0.018, -0.02 - rise / 2, ease(0.52, 0.42, duty)) * cos(2 * middle) + rise / 2;
    this.falls += (ease(1, 9, -v.y) - this.falls) * soon(dt, 8);
    const breath = sin(time * 1.55);
    const shift = sin(time * 0.43) * 0.7 + sin(time * 0.27 + 2) * 0.5;

    const [ls, lw] = [this.lagging, this.sway];
    const lean = (0.42 * speed) / (speed + 10) / max(speed, 1e-6);
    goal.set(v.x * lean + clamp((v.x - ls.x) * 0.035, -0.16, 0.16), 0, v.z * lean + clamp((v.z - ls.z) * 0.035, -0.16, 0.16));
    if (this.backwards) goal.multiplyScalar(0.4);
    lw.lerp(goal.multiplyScalar(1 - 0.35 * flies), soon(dt, 9));
    const bent = lw.length() + 1e-6;
    /** The way it leans, by so much of it. */
    const leaning = (q: THREE.Quaternion, share: number): THREE.Quaternion => q.setFromAxisAngle(axis.set(lw.z / bent, 0, -lw.x / bent), bent * share);
    const give = clamp(-sink.at * 2.2, -0.1, 0.5);

    const across = walks * mix(0.016, 0.008, runs) * cos(middle) + idle * 0.022 * shift;
    const twist = walks * mix(0.1, 0.16, runs) * heading * cos(right);
    const pelvis = about(about(leaning(turned(), 0.5), Y, this.hips + twist), Z, walks * 0.04 * cos(middle) - idle * 0.03 * shift);
    about(pelvis, X, -give * 0.4);
    const at = vector().set(across * cos(this.hips), JOINT.pelvis[1] - 0.014 * idle - walks * mix(0.012, 0.035, runs) + walks * swing + sink.at + idle * 0.002 * breath, -across * sin(this.hips));
    at.z += give * 0.12;
    this.lower(at, pelvis, dt);

    const spine = leaning(turned(), 1);
    about(spine, Y, this.chest - twist * 0.9 + idle * 0.03 * sin(time * 0.31));
    about(spine, X, idle * 0.012 * breath + 0.12 * pitch - give * 0.9 - runs * 0.04);
    about(spine, Z, idle * 0.02 * shift - walks * 0.015 * cos(middle));
    const belly = pelvis.clone().slerp(spine, 0.45);
    this.set(BONE.pelvis, pelvis, at, JOINT.pelvis);
    const waist = this.from(pelvis, at, JOINT.pelvis, JOINT.belly);
    this.set(BONE.belly, belly, waist, JOINT.belly);
    const ribs = this.from(belly, waist, JOINT.belly, JOINT.chest);
    this.set(BONE.chest, spine, ribs, JOINT.chest);
    const skull = about(about(turned(), Y, idle * 0.02 * sin(time * 0.37 + 1)), X, clamp(pitch * 0.85, -0.7, 0.75) - lw.length() * 0.12);
    const neck = spine.clone().slerp(skull, 0.5);
    const throat = this.from(spine, ribs, JOINT.chest, JOINT.neck);
    this.set(BONE.neck, neck, throat, JOINT.neck);
    this.set(BONE.head, skull, this.from(neck, throat, JOINT.neck, JOINT.head), JOINT.head);

    this.waves = clamp(this.waves + (waving ? dt : -dt) / 0.3);
    this.wave = this.waves ? this.wave + dt : 0;
    this.lifted = [this.sails > 0, this.sails > 0 || this.waves > 0];
    this.along = mix(pitch, min(0, pitch), ease(0, 0.6, this.sails));
    for (const foot of feet) {
      this.leg(foot, pelvis, at);
      this.arm(foot, spine, ribs, { swings: cos(right + foot.side * PI) * heading, runs, leaps, speed, breath, falls: this.falls });
    }
  }

  /** The hips come down as far as the legs need them to, also the one that is about to come down, and up again a little later, so that nothing jumps when a foot leaves the ground. */
  private lower(at: THREE.Vector3, pelvis: THREE.Quaternion, dt: number): void {
    let much = this.low * exp(-12 * dt);
    for (const { side, down, ankle, next, soon: close } of this.feet) {
      const hip = this.from(pelvis, at, JOINT.pelvis, sided(JOINT.hip, side));
      const to = down ? ankle : next;
      const off = min(0.95 * REACH, hypot(hip.x - to.x, hip.z - to.z));
      much = max(much, (hip.y - to.y - sqrt(REACH * REACH - off * off)) * (down ? 1 : close));
    }
    // At once would be a jolt when somebody turns on their heel. Until then the leg is a little too short.
    this.low = min(much, this.low + 1.9 * dt);
    at.y -= this.low;
  }

  private leg(foot: Foot, pelvis: THREE.Quaternion, at: THREE.Vector3): void {
    const { side, ankle, out } = foot;
    const hip = this.from(pelvis, at, JOINT.pelvis, sided(JOINT.hip, side));
    const down = ankle.clone().sub(hip);
    const far = min(REACH, max(0.25, down.length()));
    down.normalize();
    ankle.copy(hip).addScaledVector(down, far);
    // Knees point between where the hips do and where the foot does.
    const facing = mix(this.hips, foot.yaw, 0.5) - out * 0.03;
    const ahead = vector().set(-sin(facing), 0, -cos(facing));
    ahead.addScaledVector(down, -ahead.dot(down)).normalize();
    const bend = (THIGH * THIGH + far * far - SHIN * SHIN) / (2 * THIGH * far);
    const knee = hip.clone().addScaledVector(down, THIGH * bend).addScaledVector(ahead, THIGH * sqrt(max(0, 1 - bend * bend)));
    const [thigh, shin] = [along(hip, knee, ahead), along(knee, ankle, ahead)];
    this.set(limb(LIMB.thigh, side), thigh, hip, sided(JOINT.hip, side));
    this.set(limb(LIMB.knee, side), thigh.clone().slerp(shin, 0.5), knee, sided(JOINT.knee, side));
    this.set(limb(LIMB.shin, side), shin, knee, sided(JOINT.knee, side));
    const sole = about(turned().setFromAxisAngle(Y, foot.yaw), X, foot.pitch);
    this.set(limb(LIMB.foot, side), sole, ankle, sided(JOINT.ankle, side));
    const ball = this.from(sole, ankle, sided(JOINT.ankle, side), sided(JOINT.toes, side));
    // The toes stay flat on the ground as long as the heel is up over them, and hang down no further than there is room.
    const toes = foot.pitch < 0 ? max(foot.pitch * 0.65, -Math.asin(clamp((ball.y - JOINT.toes[1]) / 0.1))) : foot.pitch;
    this.set(limb(LIMB.toes, side), about(sole.clone(), X, toes - foot.pitch), ball, sided(JOINT.toes, side));
    this.legs[side].set([hip.x, hip.y, hip.z, knee.x, knee.y, knee.z, ankle.x, ankle.y, ankle.z]);
  }

  /** Hip, knee and ankle of each leg, for what must not go through them. */
  readonly legs: readonly [Float32Array, Float32Array] = [new Float32Array(9), new Float32Array(9)];

  private arm(
    { side, out }: Foot,
    spine: THREE.Quaternion,
    ribs: THREE.Vector3,
    { swings, runs, leaps, speed, breath, falls }: { swings: number; runs: number; leaps: number; speed: number; breath: number; falls: number },
  ): void {
    const { walks, flies, time } = this;
    const own = time * 0.7 + side * 2;
    const wide = mix(0.12, 0.34, ease(0, 1.6, speed)) + 0.4 * runs;
    let ahead = 0.02 + 0.03 * sin(own * 0.8) * (1 - walks) + walks * (swings * wide + 0.02 - 0.1 * runs);
    let aside = 0.15 + 0.01 * breath * (1 - walks) + 0.06 * runs + 0.3 * leaps;
    let inward = 0.12 + 0.3 * runs;
    let bend = 0.24 + 0.02 * sin(own) + walks * (0.12 + 0.16 * swings) + runs * (1.05 - 0.5 * leaps);
    let wrist = 0.06;
    let twist = 0;
    ahead = mix(ahead, 0.15 - 0.55 * leaps + 0.12 * sin(own * 2) + out * 0.12, flies);
    aside = mix(aside, 0.62 + 0.5 * falls + 0.3 * leaps + 0.06 * sin(own * 2.3), flies);
    inward = mix(inward, -0.2, flies);
    bend = mix(bend, 0.5 - 0.2 * falls, flies);
    this.open[side] = mix(mix(0.35, 0.05, runs), 0.8, flies);
    if (side === 1 && this.waves) {
      const w = ease(0, 1, this.waves);
      const beat = this.wave * 2 * PI * 2;
      // Out in front, where it is before your own eyes too.
      ahead = mix(ahead, 1.62, w);
      aside = mix(aside, 0.88, w);
      inward = mix(inward, 0.5, w);
      bend = mix(bend, 1.36 + 0.25 * sin(beat), w);
      wrist = mix(wrist, 0.2 * sin(beat - 0.8), w);
      twist = 0.6 * w;
      this.open[1] = mix(this.open[1], 1, w);
    }
    // Both hands up on the straps.
    const s = ease(0, 0.6, this.sails);
    [ahead, aside, inward, bend, wrist, twist] = [mix(ahead, 2.45, s), mix(aside, 0.38, s), mix(inward, 0, s), mix(bend, 0.3, s), mix(wrist, 0, s), mix(twist, 0, s)];
    this.open[side] *= 1 - s;
    const joint = sided(JOINT.shoulder, side);
    const shoulder = this.from(spine, ribs, JOINT.chest, joint);
    shoulder.y += 0.035 * ease(0.4, 1.3, aside) + 0.003 * breath * (1 - walks) + 0.03 * s;
    const arm = about(about(about(spine.clone(), X, ahead), Z, out * aside), Y, out * inward);
    this.set(limb(LIMB.arm, side), arm, shoulder, joint);
    const elbow = this.from(arm, shoulder, joint, sided(JOINT.elbow, side));
    this.set(limb(LIMB.elbow, side), about(arm.clone(), X, bend / 2), elbow, sided(JOINT.elbow, side));
    const [upper, lower, palm] = this.held[side]!;
    upper.copy(arm);
    const forearm = about(arm, X, bend);
    lower.copy(forearm);
    this.set(limb(LIMB.forearm, side), forearm, elbow, sided(JOINT.elbow, side));
    const hand = this.from(forearm, elbow, sided(JOINT.elbow, side), sided(JOINT.wrist, side));
    this.set(limb(LIMB.hand, side), palm.copy(about(about(forearm, X, wrist), Y, out * twist)), hand, sided(JOINT.wrist, side));
  }

  /** Where a joint is, given how the bone before it is turned and where that begins. */
  private from(q: THREE.Quaternion, at: THREE.Vector3, joint: readonly number[], next: readonly number[]): THREE.Vector3 {
    return vector().set(next[0]! - joint[0]!, next[1]! - joint[1]!, next[2]! - joint[2]!).applyQuaternion(q).add(at);
  }

  private set(bone: number, q: THREE.Quaternion, at: THREE.Vector3, [x, y, z]: readonly [number, number, number]): void {
    const e = matrix.makeRotationFromQuaternion(q).elements;
    for (let row = 0; row < 3; row++) {
      const [a, b, c] = [e[row]!, e[row + 4]!, e[row + 8]!];
      this.bones.set([a, b, c, at.getComponent(row) - a * x - b * y - c * z], bone * 12 + row * 4);
    }
  }
}

const goal = vector();
const axis = vector();
const matrix = new THREE.Matrix4();
/** The same joint on the left. */
const sided = ([x, y, z]: readonly [number, number, number], side: number): readonly [number, number, number] => [side ? x : -x, y, z];

const hermite = (a: number, ma: number, b: number, mb: number, t: number): number =>
  a * (1 + 2 * t) * (1 - t) ** 2 + ma * t * (1 - t) ** 2 + b * t * t * (3 - 2 * t) + mb * t * t * (t - 1);

/** How a bone is turned that hangs straight down at rest, and whose front faces `ahead`. */
function along(from: THREE.Vector3, to: THREE.Vector3, ahead: THREE.Vector3): THREE.Quaternion {
  const up = vector().subVectors(from, to).normalize();
  const back = ahead.clone().negate();
  back.addScaledVector(up, -back.dot(up)).normalize();
  return turned().setFromRotationMatrix(matrix.makeBasis(vector().crossVectors(up, back), up, back));
}
