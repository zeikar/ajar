import * as THREE from 'three';
import { boxesAt } from '../sim/things';
import type { Thing } from '../sim/world';

/** Far above everything, where none of the light that belongs to a room gets to. */
const AWAY = new THREE.Vector3(0, 400, 0);
/** The view from a little above and to the right, in radians, and how high up it is from what lies flat. */
const FROM = { round: 0.6, up: 0.36, flat: 0.8, high: 0.42 };

/** Small pictures of single things with nothing behind them, made with the looks and the kind of light they have at home, so that no shader has to be built for it. */
export class Portraits {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera((FROM.high * 180) / Math.PI, 1, 0.05, 60);
  private readonly target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    environment: THREE.Texture | null,
    lights: readonly THREE.Object3D[],
  ) {
    this.scene.environment = environment;
    this.scene.environmentIntensity = 0.7;
    for (const light of lights) light.position.add(AWAY);
    this.scene.add(...lights);
  }

  /** `shape` is the thing as it is drawn there. */
  draw(thing: Thing, shape: THREE.Group, to: HTMLCanvasElement): void {
    const { renderer, camera, scene, target } = this;
    const { width, height } = to;
    // The rope of what hangs is as good as nothing.
    const parts = thing.on === 'ceiling' ? thing.parts.slice(0, 1) : thing.parts;
    const box = new THREE.Box3();
    for (const { min, max } of boxesAt({ ...thing, parts }, { at: [0, 0, 0], yaw: 0 })) box.expandByPoint(new THREE.Vector3(...min)).expandByPoint(new THREE.Vector3(...max));
    const middle = box.getCenter(new THREE.Vector3()).add(AWAY);
    const up = thing.on === 'floor' ? FROM.flat : thing.on === 'wall' ? 0.05 : FROM.up;
    const way = new THREE.Vector3(Math.sin(FROM.round) * Math.cos(up), Math.sin(up), Math.cos(FROM.round) * Math.cos(up));
    camera.aspect = width / height;
    camera.position.copy(middle).add(way);
    camera.lookAt(middle);
    camera.updateMatrixWorld();
    // As near as every corner allows.
    const [tall, wide] = [Math.tan(FROM.high / 2) * 0.92, Math.tan(FROM.high / 2) * 0.92 * camera.aspect];
    let far = 0;
    for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
      const p = new THREE.Vector3(x, y, z).add(AWAY).applyMatrix4(camera.matrixWorldInverse);
      far = Math.max(far, 1 + p.z + Math.max(Math.abs(p.x) / wide, Math.abs(p.y) / tall));
    }
    camera.position.copy(middle).addScaledVector(way, far);
    camera.updateProjectionMatrix();

    shape.position.copy(AWAY);
    scene.add(shape);
    target.setSize(width, height);
    const clear = [renderer.getClearColor(new THREE.Color()), renderer.getClearAlpha()] as const;
    renderer.setClearColor(0, 0);
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.shadowMap.needsUpdate = true;
    renderer.render(scene, camera);
    const seen = new Uint16Array(4 * width * height);
    renderer.readRenderTargetPixels(target, 0, 0, width, height, seen);
    renderer.setRenderTarget(null);
    renderer.setClearColor(...clear);
    shape.removeFromParent();

    const pen = to.getContext('2d')!;
    const image = pen.createImageData(width, height);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const [from, at] = [4 * ((height - 1 - y) * width + x), 4 * (y * width + x)];
        const alpha = THREE.DataUtils.fromHalfFloat(seen[from + 3]!);
        if (!alpha) continue;
        for (const i of [0, 1, 2]) image.data[at + i] = 255 * toned(THREE.DataUtils.fromHalfFloat(seen[from + i]!) / alpha);
        image.data[at + 3] = 255 * alpha;
      }
    }
    pen.putImageData(image, 0, 0);
  }
}

/** Much like the tone mapping of the whole picture, and as the screen wants it. */
function toned(c: number): number {
  const x = c * 0.9;
  return Math.min(1, (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14)) ** (1 / 2.2);
}
