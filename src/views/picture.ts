import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Pass } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import type { Passage, Pose } from '../sim/door';
import { carry, leafAngle, OPENING, placedAt, SEAM, seenFrom } from '../sim/door';
import type { Sim } from '../sim/sim';
import type { Doorway, World } from '../sim/world';
import { add, turn } from '../sim/world';
import type { Gait } from './gait';
import { WorldScene } from './scenes';
import { Sharpness } from './sharpness';
import type { View } from './view';

/** A body stops 0.3 m short of anything solid, so this never cuts into a wall. */
const NEAR = 0.04;
/** The most pixels drawn at once. More than that is not seen any more, only paid for. */
const MOST = 3.2e6;

/** Part of the window, in shares of it from the left and the bottom. */
interface Part {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The same picture upside down, as a floor at 0 would show it: seen from as far below. */
const below = ({ world, at: [x, y, z], yaw, pitch }: Pose): Pose => ({ world, at: [x, -y, z], yaw, pitch: -pitch });

/**
 * What you see, drawn with Three.js.
 *
 * The world behind the door is drawn first, from where the eye would be over there. Then the world the eye is in goes on
 * top, everywhere but in the opening. Both are drawn the same way at the same size, so it makes no difference to the
 * picture which of them you are in, and that is why stepping through shows nothing. What is done to the picture as a
 * whole, such as bloom, comes after both are in it.
 */
export class Picture implements View {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly composer: EffectComposer;
  private readonly camera = new THREE.PerspectiveCamera(75, 1, NEAR, 1000);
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
  private first = true;
  private now: { sim: Sim; eye: Pose; time: number } | null = null;

  constructor(canvas: HTMLCanvasElement, sim: Sim) {
    const { renderer } = (this.renderer = new THREE.WebGLRenderer({ canvas })) && this;
    renderer.autoClear = false;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.shadowMap.enabled = true;
    // A shadow map stays good until the leaf in its world moves. `draw` says when.
    renderer.shadowMap.autoUpdate = false;
    this.camera.rotation.order = 'YXZ';
    this.scenes = new Map(sim.worlds.map((w) => [w, new WorldScene(w, sim.waysOut(w), renderer)]));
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

  show(sim: Sim, between: number, { lift }: Gait): void {
    this.fit();
    const eye = sim.eye(between);
    // Up is up on both sides of a door, so it doesn't matter which side this is added on.
    this.now = { sim, eye: { ...eye, at: add(eye.at, [0, lift, 0]) }, time: sim.timeOf(between) };
    this.composer.render();
    this.first = false;
  }

  private worlds(to: THREE.WebGLRenderTarget): void {
    const { sim, eye } = this.now!;
    // One door in each world so far. With more, each world behind one has to be kept to its own opening.
    const [way] = sim.waysOut(eye.world);
    const part = way ? this.partOf(eye, way) : null;
    const ahead = part && { eye: carry(way!, eye), behind: way!.there, part };
    this.renderer.setRenderTarget(this.mirror);
    this.renderer.clear();
    this.floor.constant = -0.002;
    if (this.scenes.get(eye.world)!.polished) this.both(below(eye), null);
    else if (ahead && this.scenes.get(ahead.eye.world)!.polished) {
      // The floor mirrors what is as far above the middle of the picture as it is below.
      this.draw(below(ahead.eye), ahead.behind, { ...part, y: 1 - part.y - part.height }, null);
    }
    this.floor.constant = 1e4;
    this.renderer.setRenderTarget(to);
    this.renderer.clear();
    this.both(eye, this.mirror.texture);
  }

  /** The world behind the door, and on top of it the one the eye is in. */
  private both(eye: Pose, mirror: THREE.Texture | null): void {
    const [way] = this.now!.sim.waysOut(eye.world);
    const part = way && this.partOf(eye, way);
    if (part) {
      this.draw(carry(way, eye), way.there, part, mirror);
      this.renderer.clearDepth();
    }
    this.draw(eye, null, WHOLE, mirror);
  }

  /** `behind` is the doorway that the eye looks in through, if it isn't in that world itself. */
  private draw(eye: Pose, behind: Doorway | null, part: Part, mirror: THREE.Texture | null): void {
    const { sim, time } = this.now!;
    const world = this.scenes.get(eye.world)!;
    this.aim(eye);
    const ways = sim.waysOut(eye.world);
    // The leaf goes by the real eye. The one below the floor is further from it.
    const { at } = this.now!.eye.world === eye.world ? this.now!.eye : carry(sim.waysOut(this.now!.eye.world)[0]!, this.now!.eye);
    this.renderer.shadowMap.needsUpdate = world.ready(time, this.camera.position, (door) => leafAngle(ways.find((w) => w.door === door)!.here, at));
    world.lookInThrough(behind);
    world.reflect(mirror, this.size);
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

  private aim({ at, yaw, pitch }: Pose): void {
    this.camera.position.set(...at);
    this.camera.rotation.set(pitch, yaw, 0);
    this.camera.updateMatrixWorld();
  }

  /** Where in the window the opening is, a little larger, or null if it is out of sight. The first time it is everywhere, so that everything gets loaded. */
  private partOf(eye: Pose, { here }: Passage): Part | null {
    if (this.first) return WHOLE;
    this.aim(eye);
    const half = OPENING.width / 2;
    const corners = [[-half, 0], [half, 0], [half, OPENING.height], [-half, OPENING.height]].map(([x, y]) =>
      new THREE.Vector3(...placedAt(here, [x!, y!, 0])).applyMatrix4(this.camera.matrixWorldInverse),
    );
    const before = seenFrom(here, eye.at)[2];
    // The frame hides it from behind.
    if (before < 0) return null;
    // On the sill it can be all round the eye without any of its corners in front.
    if (before < 0.2) return WHOLE;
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
    if (this.size.x === Math.floor(w * ratio) && this.size.y === Math.floor(h * ratio)) return;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(ratio);
    this.composer.setSize(w, h);
    this.renderer.getDrawingBufferSize(this.size);
    this.mirror.setSize(Math.ceil(this.size.x / 2), Math.ceil(this.size.y / 2));
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
}

const WHOLE: Part = { x: 0, y: 0, width: 1, height: 1 };
