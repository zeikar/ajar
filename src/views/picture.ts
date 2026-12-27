import * as THREE from 'three';
import type { Pose } from '../sim/door';
import { carry, leafAngle, placedAt, SEAM } from '../sim/door';
import type { Sim } from '../sim/sim';
import type { Doorway, World } from '../sim/world';
import { turn } from '../sim/world';
import type { View } from './view';
import { WorldScene } from './scenes';

/** A body stops 0.3 m short of anything solid, so this never cuts into a wall. */
const NEAR = 0.02;

/**
 * What you see, drawn with Three.js.
 *
 * The world behind the door is drawn first, over the whole window, from where the eye would be over there. Then the world
 * the eye is in goes on top, everywhere but in the opening. Both are drawn the same way at the same size, so it makes no
 * difference to the picture which of them you are in, and that is why stepping through shows nothing.
 */
export class Picture implements View {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly camera = new THREE.PerspectiveCamera(75, 1, NEAR, 400);
  private readonly scenes: Map<World, WorldScene>;
  /** Cuts away what stands between the far eye and its door. Kept on for the near world too, doing nothing, because Three.js builds other shaders without it. */
  private readonly cut = new THREE.Plane();

  constructor(canvas: HTMLCanvasElement, sim: Sim) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.autoClear = false;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.clippingPlanes = [this.cut];
    this.camera.rotation.order = 'YXZ';
    this.scenes = new Map(sim.worlds.map((w) => [w, new WorldScene(w, sim.waysOut(w))]));
  }

  show(sim: Sim, between: number): void {
    this.fit();
    const eye = sim.eye(between);
    // One door in each world so far. With more, each world behind one has to be kept to its own opening.
    const [way] = sim.waysOut(eye.world);
    this.renderer.clear();
    if (way) {
      this.draw(sim, carry(way, eye), way.there);
      this.renderer.clearDepth();
    }
    this.draw(sim, eye, null);
  }

  /** `behind` is the doorway that the eye looks in through, if it isn't in that world itself. */
  private draw(sim: Sim, eye: Pose, behind: Doorway | null): void {
    const world = this.scenes.get(eye.world)!;
    this.camera.position.set(...eye.at);
    this.camera.rotation.set(eye.pitch, eye.yaw, 0);
    world.sky?.position.copy(this.camera.position);
    const ways = sim.waysOut(eye.world);
    world.swing((door) => leafAngle(ways.find((w) => w.door === door)!.here, eye.at));
    world.lookInThrough(behind);
    if (behind) this.cut.setFromNormalAndCoplanarPoint(new THREE.Vector3(...turn([0, 0, 1], behind.yaw)), new THREE.Vector3(...placedAt(behind, [0, 0, -SEAM * 0.8])));
    else this.cut.set(THREE.Object3D.DEFAULT_UP, 1e4);
    this.renderer.render(world.scene, this.camera);
  }

  private fit(): void {
    const { clientWidth: w, clientHeight: h } = this.renderer.domElement;
    const ratio = Math.min(devicePixelRatio, 2);
    const size = this.renderer.getSize(new THREE.Vector2());
    if (size.x === w && size.y === h && this.renderer.getPixelRatio() === ratio) return;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
}
