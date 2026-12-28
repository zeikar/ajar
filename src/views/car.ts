import * as THREE from 'three';
import type { Car } from '../sim/car';
import type { Pose } from '../sim/door';
import { bodywork, HELM, helm, HUBS, TYRE, wheel } from './bodywork';
import type { Part } from './city';
import type { Look } from './surfaces';

/** What its springs do: how stiff they are, and how soon they are still again. */
const SPRINGS = { stiff: 95, damp: 9 };
/** How far the front wheels go round, in radians, and what turns them, which takes the hands along. */
const LOCK = 0.5;
export const HELD = 0.9;
const clamp = (x: number, most: number): number => Math.min(most, Math.max(-most, x));

/**
 * How the car holds itself, worked out from what the simulation says: how it stands, how its springs give and how it
 * leans. Once for every picture, so that every world shows the same.
 */
export class Bearings {
  /** Its middle, on the ground, and which way it points. */
  pose: Pose | null = null;
  /** How far it leans back with the ground, in radians. */
  tilt = 0;
  /** How far what is on the springs goes up, leans back and leans to its left. */
  readonly lift = { at: 0, speed: 0 };
  readonly nod = { at: 0, speed: 0 };
  readonly roll = { at: 0, speed: 0 };
  steer = 0;
  rolled = 0;
  /** How fast it goes, in metres per second. */
  speed = 0;
  /** How hard it has just come down. */
  thud = 0;
  private last: { time: number; along: number; rise: number } | null = null;

  /** `still` is for people whom a swinging view makes ill. */
  constructor(private readonly still: boolean) {}

  /** Once for every picture. */
  follow(car: Car | null, between: number, time: number): void {
    if (!car) return;
    const { driver, before, yaw } = car;
    const mix = (of: 'tilt' | 'steer' | 'rolled'): number => before[of] + (car[of] - before[of]) * between;
    this.pose = driver ? driver.seat(between) : { world: car.world, at: car.at, yaw, pitch: 0 };
    this.tilt = mix('tilt');
    this.steer = mix('steer');
    this.rolled = mix('rolled');
    this.thud = 0;
    const v = driver?.body.velocity ?? [0, 0, 0];
    const along = -v[0] * Math.sin(yaw) - v[2] * Math.cos(yaw);
    this.speed = Math.abs(along);
    const { last } = this;
    this.last = { time, along, rise: v[1] };
    if (!last) return;
    const dt = Math.min(0.1, Math.max(0, time - last.time));
    if (!dt) return;
    // What the ground does to it at once goes into the springs.
    const stopped = v[1] - last.rise;
    if (driver?.body.on && last.rise < -0.8 && stopped > 0.8 && !driver.rewinding) {
      this.thud = Math.min(1.5, stopped / 4);
      this.lift.speed -= Math.min(1.6, stopped * 0.45);
    }
    if (this.still) return;
    const push = driver?.body.on ? clamp((along - last.along) / dt, 15) : 0;
    const bend = driver?.body.on ? clamp((along * along * car.steer) / 40, 12) : 0;
    for (let left = dt; left > 0; left -= 0.008) {
      const t = Math.min(left, 0.008);
      for (const [spring, to] of [[this.lift, 0], [this.nod, push * 0.005], [this.roll, -bend * 0.006]] as const) {
        spring.speed += (SPRINGS.stiff * (to - spring.at) - SPRINGS.damp * spring.speed) * t;
        spring.at += spring.speed * t;
      }
    }
    this.lift.at = clamp(this.lift.at, 0.09);
  }
}

let shapes: { body: Part[]; wheel: Part[]; helm: Part[] } | null = null;

/** The car as Three.js draws it in one world: its origin is its middle on the ground, and it points towards -z. */
export class Carriage {
  readonly object = new THREE.Group();
  /** What is on the springs. */
  private readonly body = new THREE.Group();
  private readonly helm = new THREE.Group();
  private readonly wheels: { turns: THREE.Group; rolls: THREE.Group; ahead: number; out: number }[];

  constructor(look: (of: Look) => THREE.Material) {
    shapes ??= { body: bodywork(), wheel: wheel(), helm: helm() };
    const add = (parts: readonly Part[], to: THREE.Object3D): void => {
      for (const { look: of, shape } of parts) {
        const mesh = new THREE.Mesh(shape, look(of));
        mesh.castShadow = mesh.receiveShadow = true;
        to.add(mesh);
      }
    };
    this.object.rotation.order = 'YXZ';
    add(shapes.body, this.body);
    add(shapes.helm, this.helm);
    this.helm.position.set(...HELM.at);
    this.helm.rotation.order = 'YXZ';
    this.body.add(this.helm);
    this.object.add(this.body);
    this.wheels = HUBS.map(([x, y, z]) => {
      const [turns, rolls] = [new THREE.Group(), new THREE.Group()];
      turns.position.set(x, y, z);
      add(shapes!.wheel, rolls);
      turns.add(rolls);
      this.object.add(turns);
      return { turns, rolls, ahead: z < 0 ? 1 : 0, out: Math.sign(x) };
    });
  }

  hold({ tilt, lift, nod, roll, steer, rolled }: Bearings): void {
    this.object.rotation.x = tilt;
    this.body.position.y = lift.at;
    this.body.rotation.set(nod.at, 0, roll.at);
    this.helm.rotation.set(-HELM.lean, 0, steer * HELD);
    for (const { turns, rolls, ahead, out } of this.wheels) {
      // The same wheel on both sides, turned round.
      turns.rotation.y = ahead * steer * LOCK + (out < 0 ? Math.PI : 0);
      rolls.rotation.x = (-out * rolled) / TYRE;
    }
  }
}
