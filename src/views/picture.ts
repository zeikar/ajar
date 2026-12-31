import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Pass } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import type { Passage, Pose } from '../sim/door';
import { carry, OPENING, placedAt, SEAM, seenFrom } from '../sim/door';
import type { Sim } from '../sim/sim';
import { BODY } from '../sim/someone';
import type { Doorway, Thing, World } from '../sim/world';
import { add, turn } from '../sim/world';
import type { Bearings } from './car';
import type { Posture } from './figure';
import type { Gait } from './gait';
import { Outside } from './outside';
import { WorldScene } from './scenes';
import { Sharpness } from './sharpness';
import type { View } from './view';

/** A body stops 0.3 m short of anything solid, and `Outside` has a distance of its own, so this doesn't cut into a wall. */
const NEAR = 0.04;
/** The most pixels drawn at once. More than that is not seen any more, only paid for. */
const MOST = 3.2e6;
/** Degrees that the view is high, and how many more it gets at full speed. */
const VIEW = { high: 75, more: 20 };
/** Seconds until a floor at another height is polished again. */
const POLISH = 0.35;

/** Part of the window, in shares of it from the left and the bottom. */
interface Part {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The same picture upside down, as a floor at that height would show it: seen from as far below. */
const below = ({ world, at: [x, y, z], yaw, pitch }: Pose, level: number): Pose => ({ world, at: [x, 2 * level - y, z], yaw, pitch: -pitch });

/**
 * What you see, drawn with Three.js.
 *
 * The world behind each door is drawn first, from where the eye would be over there. Then the world the eye is in goes on
 * top, everywhere but in the openings. All are drawn the same way at the same size, so it makes no difference to the
 * picture which of them you are in, and that is why stepping through shows nothing. What is done to the picture as a
 * whole, such as bloom, comes after all are in it.
 */
export class Picture implements View {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly composer: EffectComposer;
  private readonly camera = new THREE.PerspectiveCamera(VIEW.high, 1, NEAR, 1000);
  private readonly scenes: Map<World, WorldScene>;
  /** Cuts away what stands between the far eye and its door, and what is under the floor for the mirror. Both stay on when there is nothing to cut, because Three.js builds other shaders without them. */
  private readonly cut = new THREE.Plane(new THREE.Vector3(0, 1, 0), 1e4);
  private readonly floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 1e4);
  /** Everything as the floor mirrors it. */
  private readonly mirror = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
  });
  private readonly size = new THREE.Vector2();
  readonly sharpness = new Sharpness();
  readonly outside: Outside;
  private first = true;
  private now: { sim: Sim; between: number; eye: Pose; time: number } | null = null;
  /** The height that everything is mirrored at, over the sills of the world: that of the floor you are on, or were last. */
  private level = 0;
  private polishedAt = -Infinity;

  /** `still` is for people whom a swinging view makes ill. */
  constructor(canvas: HTMLCanvasElement, sim: Sim, still = false) {
    this.outside = new Outside(still);
    const { renderer } = (this.renderer = new THREE.WebGLRenderer({ canvas })) && this;
    // Whoever stands in a doorway is cut at the sill, see `WorldScene.place`.
    renderer.localClippingEnabled = true;
    renderer.autoClear = false;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.shadowMap.enabled = true;
    // A shadow map stays good until the leaf or somebody in its world moves. `draw` says when.
    renderer.shadowMap.autoUpdate = false;
    this.camera.rotation.order = 'YXZ';
    this.scenes = new Map(sim.worlds.map((w) => [w, new WorldScene(w, sim.waysOut(w), sim.everybody.length, renderer)]));
    renderer.clippingPlanes = [this.cut, this.floor];

    this.composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
    const worlds = new (class extends Pass {
      constructor(private readonly paint: (to: THREE.WebGLRenderTarget) => void) {
        super();
        this.needsSwap = false;
      }
      override render(_: THREE.WebGLRenderer, __: THREE.WebGLRenderTarget, to: THREE.WebGLRenderTarget): void {
        this.paint(to);
      }
    })((to) => this.worlds(to));
    this.composer.addPass(worlds);
    this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(1, 1), 0.3, 0.6, 1.0));
    this.composer.addPass(new OutputPass());
  }

  /**
   * Builds the shaders of every world before the first picture, many at once and with the page still alive. Built when
   * they are first drawn, they would wait for one another, and nothing would move for seconds.
   */
  async load(): Promise<void> {
    // Straight to the screen, they would be other shaders.
    this.renderer.setRenderTarget(this.mirror);
    const all = [...this.scenes.values()].map(({ scene }) => this.renderer.compileAsync(scene, this.camera));
    this.renderer.setRenderTarget(null);
    await Promise.all(all);
  }

  /** Waits until the graphics card is done with what `show` asked of it. */
  async drawn(): Promise<void> {
    await this.renderer.readRenderTargetPixelsAsync(this.mirror, 0, 0, 1, 1, new Uint16Array(4));
  }

  show(sim: Sim, between: number, gait: Gait, postures: readonly Posture[], car: Bearings): void {
    this.camera.fov = VIEW.high + VIEW.more * gait.rush;
    this.fit();
    const was = this.now;
    this.now = { sim, between, eye: this.outside.from(sim, between, sim.you.car ? car.lift.at : gait.lift), time: sim.timeOf(between) };
    const people = sim.everybody.map((one, i) => ({ feet: one.eye(between), posture: postures[i]! }));
    // Whoever sits in the car goes up and down with it.
    for (const [i, { feet }] of people.entries()) feet.at = add(feet.at, [0, (sim.everybody[i]!.car ? car.lift.at : 0) - BODY.eye, 0]);
    const share = 1 - Math.exp(-14 * Math.min(0.1, this.now.time - (was?.time ?? 0)));
    const chosen = sim.things.decorates(sim.you) ? (sim.things.held(sim.you) ?? sim.things.before(sim.you)) : null;
    for (const scene of this.scenes.values()) {
      scene.place(people, car);
      scene.arrange(sim.things, share, chosen);
    }
    this.stepOnto(sim);
    this.composer.render();
    this.first = false;
  }

  /** A small picture of something for your place, with nothing behind it. */
  portray(thing: Thing, to: HTMLCanvasElement): void {
    // It is far from both, but their shaders count on them.
    this.cut.set(new THREE.Vector3(0, 1, 0), 1e4);
    this.floor.constant = 1e4;
    for (const [world, scene] of this.scenes) if (world.yours) scene.portray(thing, to, this.renderer);
  }

  /** Only the neon world has polished floors at more than one height. */
  private stepOnto({ body: { world, on, at } }: Sim): void {
    // All of the road before the round is at the height of the door, and whoever is taken back to that doesn't step on any of it.
    const level = world.name !== 'neon' || at[0] < world.forever!.from ? 0 : on === 'glass' || on === 'pad' ? at[1] : this.level;
    if (level === this.level) return;
    this.level = level;
    this.polishedAt = this.now!.time;
  }

  /** All sills of a world are at the same height, and so is what a floor mirrors on both sides of one. */
  private levelIn({ doorways }: World): number {
    return doorways[0]!.at[1] + this.level;
  }

  private worlds(to: THREE.WebGLRenderTarget): void {
    const { sim, eye } = this.now!;
    this.renderer.setRenderTarget(this.mirror);
    this.renderer.clear();
    const level = this.levelIn(eye.world);
    if (this.scenes.get(eye.world)!.polished) this.both(below(eye, level), null);
    else {
      for (const way of sim.waysOut(eye.world)) {
        const part = this.scenes.get(way.world)!.polished && this.partOf(eye, way);
        // The floor mirrors what is as far above the middle of the picture as it is below.
        if (part) this.draw(below(carry(way, eye), this.levelIn(way.world)), way, { ...part, y: 1 - part.y - part.height }, null);
      }
    }
    this.renderer.setRenderTarget(to);
    this.renderer.clear();
    this.both(eye, this.mirror.texture);
  }

  /** The worlds behind the doors, and on top of them the one the eye is in. */
  private both(eye: Pose, mirror: THREE.Texture | null): void {
    const far = ({ here: { at } }: Passage): number => Math.hypot(at[0] - eye.at[0], at[2] - eye.at[2]);
    // The nearest last: on its sill the eye is so close to what keeps the others to their openings that it sees past that.
    for (const way of [...this.now!.sim.waysOut(eye.world)].sort((a, b) => far(b) - far(a))) {
      const part = this.partOf(eye, way, mirror === null);
      if (!part) continue;
      this.draw(carry(way, eye), way, part, mirror);
      this.renderer.clearDepth();
    }
    this.draw(eye, null, WHOLE, mirror);
  }

  /** `through` is the way that the eye looks in, if it isn't in that world itself. */
  private draw(eye: Pose, through: Passage | null, part: Part, mirror: THREE.Texture | null): void {
    const { sim, between, time } = this.now!;
    const world = this.scenes.get(eye.world)!;
    this.aim(eye);
    const behind: Doorway | undefined = through?.there;
    const level = this.levelIn(eye.world);
    this.floor.constant = mirror ? 1e4 : -level - 0.002;
    this.renderer.shadowMap.needsUpdate = world.ready(time, this.camera.position, !through, (door) => sim.leafOf(door, between));
    world.sift(this.sightOf(part), mirror ? -Infinity : level);
    world.lookInThrough(behind ?? null, mirror === null);
    // The floor sees all of you.
    world.lookOut(this.outside.own && mirror !== null);
    world.reflect(mirror, this.size, level, Math.min(1, (time - this.polishedAt) / POLISH));
    if (behind) this.cut.setFromNormalAndCoplanarPoint(new THREE.Vector3(...turn([0, 0, 1], behind.yaw)), new THREE.Vector3(...placedAt(behind, [0, 0, -SEAM * 0.8])));
    else this.cut.set(new THREE.Vector3(0, 1, 0), 1e4);
    const target = this.renderer.getRenderTarget()!;
    target.scissorTest = part !== WHOLE;
    target.scissor.set(part.x * target.width, part.y * target.height, part.width * target.width, part.height * target.height).round();
    this.renderer.setRenderTarget(target);
    this.renderer.render(world.scene, this.camera);
    target.scissorTest = false;
    this.renderer.setRenderTarget(target);
  }

  /** What can be seen in that part of the picture. The first time it is everything, so that everything gets loaded. */
  private sightOf({ x, y, width, height }: Part): THREE.Frustum {
    if (this.first) return new THREE.Frustum(...Array.from({ length: 6 }, () => new THREE.Plane(new THREE.Vector3(0, 1, 0), Infinity)));
    const only = new THREE.Matrix4().set(1 / width, 0, 0, (1 - 2 * x - width) / width, 0, 1 / height, 0, (1 - 2 * y - height) / height, 0, 0, 1, 0, 0, 0, 0, 1);
    return new THREE.Frustum().setFromProjectionMatrix(only.multiply(this.camera.projectionMatrix).multiply(this.camera.matrixWorldInverse));
  }

  private aim({ at, yaw, pitch }: Pose): void {
    this.camera.position.set(...at);
    this.camera.rotation.set(pitch, yaw, 0);
    this.camera.updateMatrixWorld();
  }

  /** Where in the window the opening is, a little larger, or null if it is out of sight. The first time it is everywhere, so that everything gets loaded. */
  private partOf(eye: Pose, { here }: Passage, fromBelow = false): Part | null {
    if (this.first) return WHOLE;
    this.aim(eye);
    const half = OPENING.width / 2;
    const low = fromBelow ? -OPENING.height : 0;
    const corners = [[-half, low], [half, low], [half, OPENING.height], [-half, OPENING.height]].map(([x, y]) =>
      new THREE.Vector3(...placedAt(here, [x!, y!, 0])).applyMatrix4(this.camera.matrixWorldInverse),
    );
    const [aside, , before] = seenFrom(here, eye.at);
    // The frame hides it from behind.
    if (before < 0) return null;
    // On the sill it can be all round the eye without any of its corners in front.
    if (before < 0.2 && Math.abs(aside) < OPENING.width) return WHOLE;
    if (corners.every((c) => c.z > -NEAR)) return null;
    if (corners.some((c) => c.z > -NEAR)) return WHOLE;
    const seen = corners.map((c) => c.applyMatrix4(this.camera.projectionMatrix));
    const span = (i: 0 | 1, more: number): [number, number] => {
      const on = seen.map((c) => c.getComponent(i) / 2 + 0.5);
      return [Math.max(0, Math.min(...on) - more), Math.min(1, Math.max(...on) + more)];
    };
    const [[x0, x1], [y0, y1]] = [span(0, 0.01), span(1, 0.01)];
    return x0 < x1 && y0 < y1 ? { x: x0, y: y0, width: x1 - x0, height: y1 - y0 } : null;
  }

  private fit(): void {
    const { clientWidth: w, clientHeight: h } = this.renderer.domElement;
    const ratio = Math.min(devicePixelRatio, 2, Math.sqrt(MOST / (w * h))) * this.sharpness.share;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.size.x === Math.floor(w * ratio) && this.size.y === Math.floor(h * ratio)) return;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(ratio);
    this.composer.setSize(w, h);
    this.renderer.getDrawingBufferSize(this.size);
    this.mirror.setSize(Math.ceil(this.size.x / 2), Math.ceil(this.size.y / 2));
  }
}

const WHOLE: Part = { x: 0, y: 0, width: 1, height: 1 };
