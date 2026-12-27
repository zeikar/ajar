import * as THREE from 'three';
import type { Door, Passage } from '../sim/door';
import { FRAME, frame, LEAF, OPENING } from '../sim/door';
import type { Box, Doorway, World } from '../sim/world';
import { turn } from '../sim/world';
import { LIGHTS, skyBall, stars } from './air';
import { boxesShape } from './boxes';
import { city, crags, islands, mist, motes, trees, water } from './scenery';
import type { Look, Setting } from './surfaces';
import { surface } from './surfaces';

/** How far behind an opening its mask reaches. It only has to be more than the near plane, for an eye right on the threshold. */
const MASK = 0.3;

/** The inside of a shallow box behind the opening. It paints nothing, but whatever is behind it isn't painted either, so what was there before stays: the other world. */
function mask(): THREE.Mesh {
  // A hair smaller than the opening, so that it lies inside the bit of frame and floor that goes on past the sill.
  const geometry = new THREE.BoxGeometry(OPENING.width - 0.002, OPENING.height - 0.002, MASK);
  geometry.translate(0, OPENING.height / 2, -MASK / 2);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.BackSide }));
  mesh.renderOrder = -1;
  return mesh;
}

/** Sun or moon, with a shadow that covers so many metres each way round the middle. */
function light(of: World['name'], reach: number, middle: readonly [number, number, number]): THREE.Object3D[] {
  const { towards, colour, strength } = LIGHTS[of];
  const lamp = new THREE.DirectionalLight(colour, strength);
  lamp.target.position.set(...middle);
  lamp.position.copy(towards).multiplyScalar(90).add(lamp.target.position);
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(4096, 4096);
  Object.assign(lamp.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 180 });
  lamp.shadow.bias = -0.0004;
  lamp.shadow.normalBias = 0.03;
  return [lamp, lamp.target];
}

/** One world as Three.js draws it. */
export class WorldScene {
  readonly scene = new THREE.Scene();
  /** Whether anything in it mirrors the rest. */
  readonly polished: boolean;
  /** Goes where the eye goes, so that it never gets nearer. */
  private readonly sky = new THREE.Group();
  private readonly setting: Setting;
  private readonly looks = new Map<Look, THREE.Material>();
  /** What the mirrors are part of. It is below everything they mirror. */
  private readonly ground: THREE.Object3D[] = [];
  private readonly masks = new Map<Doorway, THREE.Mesh>();
  private readonly leaves: { door: Door; hinge: THREE.Group }[] = [];
  private shaded = false;

  constructor(world: World, [way]: readonly Passage[], renderer: THREE.WebGLRenderer) {
    const { name } = world;
    this.setting = {
      time: { value: 0 },
      mirror: { value: null },
      size: { value: new THREE.Vector2(1, 1) },
      toDoor: { value: new THREE.Matrix4() },
      beamFrom: { value: new THREE.Vector3(0, 0, 1) },
      beamWay: { value: new THREE.Vector3(0, 0, -1) },
      beamColour: { value: new THREE.Color(0) },
      opening: { value: new THREE.Vector2(OPENING.width, OPENING.height) },
      leaf: { value: new THREE.Vector4(1e3, 1e3, 0, 1) },
    };
    this.polished = world.solids.some((b) => b.of === 'paving');
    const ball = skyBall(name, this.setting.time);
    this.sky.add(ball);
    this.light(renderer, ball);
    if (name === 'low') this.sky.add(stars());
    this.scene.add(this.sky);

    // Trees are drawn as trees, not as what stands for them.
    const boxes = [...world.solids, ...world.doorways.flatMap(frame)].filter((b) => b.of !== 'bark' && b.of !== 'leaves');
    const rocks = crags(boxes, world.doorways[0]!.at);
    for (const of of new Set(boxes.map((b) => b.of))) {
      const mesh = this.add(of, boxesShape(of, boxes, of === 'rock' || of === 'ledge' || of === 'cliff' ? rocks : undefined));
      if (of === 'paving' || of === 'pool' || of === 'light') this.ground.push(mesh);
    }
    if (name === 'plaza') this.furnish(world.solids);
    else {
      this.scene.add(...light(name, 50, [-2, -3, 2]));
      this.add('cliff', islands()).castShadow = false;
      this.scene.add(motes(this.setting.time, [-13, 0.2, -9], [8, 6, 9], 260, new THREE.Color(0.7, 1.1, 2)));
    }
    if (way) this.hangDoor(way);
    // Everything is drawn once at the start, so that nothing is left to load when you turn round or step through.
    this.scene.traverse((o) => (o.frustumCulled = false));
  }

  private furnish(solids: readonly Box[]): void {
    const { towers, gardens, bridges } = city();
    this.scene.add(...light('plaza', 27, [0, 0, 4]));
    for (const mesh of [this.add('city', towers), this.add('hedge', gardens), this.add('marble', bridges)]) mesh.castShadow = mesh.receiveShadow = false;
    const { wood, leaves } = trees(solids.filter((b) => b.of === 'bark'));
    this.add('bark', wood);
    this.add('leaves', leaves);
    for (const pool of solids.filter((b) => b.of === 'pool')) {
      const mesh = this.add('water', water(pool));
      mesh.castShadow = false;
      this.ground.push(mesh);
    }
    this.scene.add(motes(this.setting.time, [-9, 0.3, 0.4], [9, 4, 14], 220, new THREE.Color(1.6, 1.2, 0.7)));
  }

  /** What comes from the sky all round, taken from the sky itself, without the sun, which has a light of its own. */
  private light(renderer: THREE.WebGLRenderer, ball: ReturnType<typeof skyBall>): void {
    const from = new THREE.PMREMGenerator(renderer);
    const { disc } = ball.material.uniforms as { disc: THREE.IUniform<number> };
    const alone = new THREE.Scene();
    disc.value = 0;
    alone.add(ball);
    this.scene.environment = from.fromScene(alone, 0.02, 1, 1000).texture;
    this.scene.environmentIntensity = this.polished ? 0.8 : 0.75;
    disc.value = 1;
    this.sky.add(ball);
    from.dispose();
  }

  private look(of: Look, world: World['name']): THREE.Material {
    let look = this.looks.get(of);
    if (!look) this.looks.set(of, (look = surface(of, world, this.setting)));
    return look;
  }

  private add(of: Look, shape: THREE.BufferGeometry, to: THREE.Object3D = this.scene): THREE.Mesh {
    const mesh = new THREE.Mesh(shape, this.look(of, this.polished ? 'plaza' : 'low'));
    mesh.castShadow = mesh.receiveShadow = true;
    to.add(mesh);
    return mesh;
  }

  private hangDoor({ door, here, there, world: beyond }: Passage): void {
    const side = new THREE.Group();
    side.position.set(...here.at);
    side.rotation.y = here.yaw;
    side.updateMatrixWorld();
    const hole = mask();
    this.masks.set(here, hole);
    side.add(hole, mist(this.setting.time, here === door.inner ? 1 : -1, beyond.name === 'low' ? new THREE.Color(0.62, 0.74, 1) : new THREE.Color(0.30, 0.36, 0.52)));
    this.scene.add(side);

    // The other world's light, told as this side of the door would.
    const { towards, colour, strength, through } = LIGHTS[beyond.name];
    const round = there.yaw - here.yaw + Math.PI;
    const from = turn(towards.toArray(), -round);
    this.setting.toDoor.value.copy(side.matrixWorld).invert();
    this.setting.beamFrom.value.set(...from);
    this.setting.beamWay.value.set(...turn(from, -here.yaw));
    this.setting.beamColour.value.copy(colour).multiplyScalar(strength * through);

    const hinge = new THREE.Group();
    this.leaves.push({ door, hinge });
    if (here === door.outer) return;
    hinge.position.set(-OPENING.width / 2, 0, FRAME.depth);
    this.add('door', new THREE.BoxGeometry(OPENING.width, OPENING.height, LEAF.thickness).translate(OPENING.width / 2, OPENING.height / 2, LEAF.thickness / 2), hinge);
    this.add('gold', new THREE.BoxGeometry(0.05, 0.42, LEAF.thickness + 0.16).translate(OPENING.width - 0.13, 1.1, LEAF.thickness / 2), hinge);
    side.add(hinge);
  }

  /** Before each picture: what time it is, where the eye is, and how far the doors are open. Says whether the shadows have to be drawn anew. */
  ready(time: number, eye: THREE.Vector3, angleOf: (door: Door) => number): boolean {
    let moved = !this.shaded;
    this.shaded = true;
    this.setting.time.value = time;
    this.sky.position.copy(eye);
    for (const { door, hinge } of this.leaves) {
      const angle = angleOf(door);
      // Three.js turns +x towards -z. In the outer world nothing hangs on it.
      if (hinge.children.length && hinge.rotation.y !== -angle) moved = true;
      hinge.rotation.y = -angle;
      // The leaf is in the inner world. Seen from the outer one it stands behind the opening, half a turn round.
      const s = this.masks.has(door.inner) ? 1 : -1;
      this.setting.leaf.value.set((-s * OPENING.width) / 2, s * FRAME.depth, s * Math.cos(angle) * OPENING.width, s * Math.sin(angle) * OPENING.width);
    }
    return moved;
  }

  /** What the polished floor shows, and the size of the picture it is part of. Without one, the ground is left out. */
  reflect(mirror: THREE.Texture | null, size: THREE.Vector2): void {
    this.setting.mirror.value = mirror;
    this.setting.size.value.copy(size);
    for (const part of this.ground) part.visible = mirror !== null;
  }

  /** Through that doorway you look into this world, so nothing is cut out there. */
  lookInThrough(doorway: Doorway | null): void {
    for (const [d, hole] of this.masks) hole.visible = d !== doorway;
  }
}
