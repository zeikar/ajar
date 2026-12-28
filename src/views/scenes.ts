import * as THREE from 'three';
import type { Door, Passage, Pose } from '../sim/door';
import { carry, FRAME, frame, LEAF, OPENING, seenFrom } from '../sim/door';
import type { Box, Doorway, Stuff, World } from '../sim/world';
import { turn } from '../sim/world';
import { LIGHTS, skyBall, stars } from './air';
import { boxesShape } from './boxes';
import { beacon, blocks, city, crags, islands, mist, motes, outlines, skyline, trees, water } from './scenery';
import type { Posture } from './figure';
import { Figure } from './figure';
import type { Look, Setting } from './surfaces';
import { surface } from './surfaces';

/** How far behind an opening its mask reaches. It only has to be more than the near plane, for an eye right on the threshold. */
const MASK = 0.3;

/** Paints nothing and hides what is behind it. Nothing cuts it, not even the floor when everything is seen from below. */
const unseen = (side: THREE.Side): THREE.Material =>
  new THREE.ShaderMaterial({
    colorWrite: false,
    side,
    vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'void main() { gl_FragColor = vec4(1.0); }',
  });

/** The inside of a shallow box behind the opening. It paints nothing, but whatever is behind it isn't painted either, so what was there before stays: the other world. */
function mask(): THREE.Mesh {
  // A hair smaller than the opening, so that it lies inside the bit of frame and floor that goes on past the sill.
  const geometry = new THREE.BoxGeometry(OPENING.width - 0.002, OPENING.height - 0.002, MASK);
  geometry.translate(0, OPENING.height / 2, -MASK / 2);
  const mesh = new THREE.Mesh(geometry, unseen(THREE.BackSide));
  mesh.renderOrder = -1;
  return mesh;
}

/** Everything round an opening. It paints nothing either, and nothing behind it is painted: through a door you see its own world and no other's. */
function blind(): THREE.Mesh {
  // A little larger than the opening, so that the frame covers its edge.
  const [half, top, far] = [OPENING.width / 2 + 0.03, OPENING.height + 0.03, 500];
  const hole = new THREE.Path([[-half, -0.03], [half, -0.03], [half, top], [-half, top]].map(([x, y]) => new THREE.Vector2(x, y)));
  const shape = new THREE.Shape([[-far, -far], [far, -far], [far, far], [-far, far]].map(([x, y]) => new THREE.Vector2(x, y)));
  shape.holes.push(hole);
  const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape), unseen(THREE.DoubleSide));
  mesh.renderOrder = -1;
  return mesh;
}

/** What is drawn in another way than as the boxes that stand for it. */
const drawnApart: readonly Stuff[] = ['bark', 'leaves', 'tower'];
/** How near the sill, in metres, somebody stands who may still reach over it, with a leg or the hem of a coat. */
const OVER = 1.5;
/** The mist at a door, by the world it is in and the one behind. */
const mists: Record<string, THREE.Color> = {
  'plaza low': new THREE.Color(0.62, 0.74, 1),
  'low plaza': new THREE.Color(0.30, 0.36, 0.52),
  'plaza neon': new THREE.Color(1, 0.42, 0.78),
  'neon plaza': new THREE.Color(0.42, 0.12, 0.34),
};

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
  private readonly masks = new Map<Doorway, { hole: THREE.Mesh; blind: THREE.Mesh }>();
  private readonly leaves: { door: Door; hinge: THREE.Group }[] = [];
  private readonly people: { figure: Figure; cut: THREE.Plane }[] = [];
  private shaded = false;
  /** Whether somebody has moved since the shadows were drawn. */
  private moved = false;

  constructor(private readonly world: World, private readonly ways: readonly Passage[], people: number, renderer: THREE.WebGLRenderer) {
    const { name } = world;
    this.setting = {
      time: { value: 0 },
      mirror: { value: null },
      size: { value: new THREE.Vector2(1, 1) },
      level: { value: 0 },
      polish: { value: 1 },
      toDoor: { value: [] },
      beamFrom: { value: [] },
      beamWay: { value: [] },
      beamColour: { value: [] },
      leaf: { value: [] },
      opening: { value: new THREE.Vector2(OPENING.width, OPENING.height) },
    };
    this.polished = world.solids.some((b) => b.of === 'paving' || b.of === 'glass');
    const ball = skyBall(name, this.setting.time);
    this.sky.add(ball);
    this.light(renderer, ball);
    if (name === 'low') this.sky.add(stars());
    if (name === 'neon') this.sky.add(stars(0.3), beacon());
    this.scene.add(this.sky);

    const boxes = [...world.solids, ...world.doorways.flatMap(frame)].filter((b) => !drawnApart.includes(b.of));
    const rocks = crags(boxes, world.doorways[0]!.at);
    for (const of of new Set(boxes.map((b) => b.of))) {
      const mesh = this.add(of, boxesShape(of, boxes, of === 'rock' || of === 'ledge' || of === 'cliff' ? rocks : undefined));
      if (of === 'paving' || of === 'pool' || of === 'light' || of === 'glass') this.ground.push(mesh);
    }
    if (name === 'plaza') this.furnish(world.solids);
    else if (name === 'neon') this.build(world.solids.filter((b) => b.of === 'tower'));
    else {
      this.scene.add(...light(name, 50, [-2, -3, 2]));
      this.add('cliff', islands()).castShadow = false;
      this.scene.add(motes(this.setting.time, [-13, 0.2, -9], [8, 6, 9], 260, new THREE.Color(0.7, 1.1, 2)));
      // Over the island that only a sail gets to, or nobody would see it against the cliffs.
      this.scene.add(motes(this.setting.time, [24.3, 0.8, -12.2], [5.9, 5, 5.4], 160, new THREE.Color(3.2, 1.7, 0.5)));
    }
    for (const way of ways) this.hangDoor(way);
    for (let i = 0; i < people; i++) this.welcome();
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

  private build(near: readonly Box[]): void {
    const { towards, colour, strength } = LIGHTS.neon;
    // Without a shadow: it is a wide light, and what it falls on is black.
    const lamp = new THREE.DirectionalLight(colour, strength);
    lamp.position.copy(towards);
    const all = [...near, ...skyline()];
    this.add('tower', blocks(all));
    this.add('neon', outlines(all));
    this.scene.add(lamp, motes(this.setting.time, [0, 0.2, -5], [90, 7, 5], 420, new THREE.Color(2.4, 0.5, 1.5)));
  }

  /** What comes from the sky all round, taken from the sky itself, without the sun, which has a light of its own. */
  private light(renderer: THREE.WebGLRenderer, ball: ReturnType<typeof skyBall>): void {
    const from = new THREE.PMREMGenerator(renderer);
    const { disc } = ball.material.uniforms as { disc: THREE.IUniform<number> };
    const alone = new THREE.Scene();
    disc.value = 0;
    alone.add(ball);
    this.scene.environment = from.fromScene(alone, 0.02, 1, 1000).texture;
    this.scene.environmentIntensity = { plaza: 0.8, low: 0.75, neon: 1 }[this.world.name];
    disc.value = 1;
    this.sky.add(ball);
    from.dispose();
  }

  private look(of: Look): THREE.Material {
    let look = this.looks.get(of);
    if (!look) this.looks.set(of, (look = surface(of, this.world, this.setting)));
    return look;
  }

  private add(of: Look, shape: THREE.BufferGeometry, to: THREE.Object3D = this.scene): THREE.Mesh {
    const mesh = new THREE.Mesh(shape, this.look(of));
    mesh.castShadow = mesh.receiveShadow = true;
    to.add(mesh);
    return mesh;
  }

  private hangDoor({ door, here, there, world: beyond }: Passage): void {
    const side = new THREE.Group();
    side.position.set(...here.at);
    side.rotation.y = here.yaw;
    side.updateMatrixWorld();
    const cover = { hole: mask(), blind: blind() };
    this.masks.set(here, cover);
    side.add(cover.hole, cover.blind, mist(this.setting.time, here === door.inner ? 1 : -1, mists[`${this.world.name} ${beyond.name}`]!));
    this.scene.add(side);

    // The other world's light, told as this side of the door would.
    const { towards, colour, strength, through } = LIGHTS[beyond.name];
    const round = there.yaw - here.yaw + Math.PI;
    const from = turn(towards.toArray(), -round);
    this.setting.toDoor.value.push(side.matrixWorld.clone().invert());
    this.setting.beamFrom.value.push(new THREE.Vector3(...from));
    this.setting.beamWay.value.push(new THREE.Vector3(...turn(from, -here.yaw)));
    this.setting.beamColour.value.push(colour.clone().multiplyScalar(strength * through));
    this.setting.leaf.value.push(new THREE.Vector4());

    const hinge = new THREE.Group();
    this.leaves.push({ door, hinge });
    if (here === door.outer) return;
    hinge.position.set(-OPENING.width / 2, 0, FRAME.depth);
    this.add('door', new THREE.BoxGeometry(OPENING.width, OPENING.height, LEAF.thickness).translate(OPENING.width / 2, OPENING.height / 2, LEAF.thickness / 2), hinge);
    this.add('gold', new THREE.BoxGeometry(0.05, 0.42, LEAF.thickness + 0.16).translate(OPENING.width - 0.13, 1.1, LEAF.thickness / 2), hinge);
    side.add(hinge);
  }

  private welcome(): void {
    const cut = new THREE.Plane(new THREE.Vector3(0, 1, 0), 1e4);
    const looks = new Map<Look, THREE.Material>();
    const figure = new Figure((of) => {
      if (!looks.has(of)) looks.set(of, Object.assign(surface(of, this.world, this.setting), { clippingPlanes: [cut] }));
      return looks.get(of)!;
    });
    figure.lookOut(false);
    this.people.push({ figure, cut });
    this.scene.add(figure.object);
  }

  /** Where somebody stands as this world tells it, or null if nothing of them is in it. Whoever is in a doorway is in both worlds, and each shows them as far as the sill. */
  private standing(feet: Pose): { at: Pose; sill: Doorway | null } | null {
    const reaches = (doorway: Doorway): boolean => {
      const [x, , z] = seenFrom(doorway, feet.at);
      // Not whoever is behind the door in the same world.
      return Math.abs(x) < OPENING.width / 2 && z > -0.3 && z < OVER;
    };
    if (feet.world === this.world) return { at: feet, sill: this.world.doorways.find(reaches) ?? null };
    const way = this.ways.find(({ world, there }) => world === feet.world && reaches(there));
    return way ? { at: carry({ ...way, here: way.there, there: way.here, world: this.world }, feet), sill: way.here } : null;
  }

  /** Before each picture: where everybody is, you first. */
  place(people: readonly { feet: Pose; posture: Posture }[]): void {
    for (const [i, { feet, posture }] of people.entries()) {
      const { figure, cut } = this.people[i]!;
      const { object } = figure;
      const here = this.standing(feet);
      if (object.visible || here) this.moved = true;
      // The first time everybody is drawn everywhere, if only far below everything, so that nothing is left to load.
      object.visible = here !== null || !this.shaded;
      object.position.set(...(here?.at.at ?? [0, -1e3, 0]));
      figure.hold(posture, !this.shaded);
      if (!here) continue;
      object.rotation.y = here.at.yaw;
      if (here.sill) cut.setFromNormalAndCoplanarPoint(new THREE.Vector3(...turn([0, 0, 1], here.sill.yaw)), new THREE.Vector3(...here.sill.at));
      else cut.set(new THREE.Vector3(0, 1, 0), 1e4);
    }
  }

  /** Whether the picture is seen out of your own head, which hides that and nothing else: its shadow stays. */
  lookOut(own: boolean): void {
    this.people[0]!.figure.lookOut(own);
  }

  /** Before each picture: what time it is, where the eye is, and how far the doors are open. Says whether the shadows have to be drawn anew. */
  ready(time: number, eye: THREE.Vector3, angleOf: (door: Door) => number): boolean {
    let moved = !this.shaded || this.moved;
    this.shaded = true;
    this.moved = false;
    this.setting.time.value = time;
    this.sky.position.copy(eye);
    for (const [i, { door, hinge }] of this.leaves.entries()) {
      const angle = angleOf(door);
      // Three.js turns +x towards -z. In the outer world nothing hangs on it.
      if (hinge.children.length && hinge.rotation.y !== -angle) moved = true;
      hinge.rotation.y = -angle;
      // The leaf is in the inner world. Seen from the outer one it stands behind the opening, half a turn round.
      const s = this.masks.has(door.inner) ? 1 : -1;
      this.setting.leaf.value[i]!.set((-s * OPENING.width) / 2, s * FRAME.depth, s * Math.cos(angle) * OPENING.width, s * Math.sin(angle) * OPENING.width);
    }
    return moved;
  }

  /** What the polished floor shows, and the size of the picture it is part of. Without one, the ground is left out. */
  reflect(mirror: THREE.Texture | null, size: THREE.Vector2, level: number, polish: number): void {
    this.setting.level.value = level;
    this.setting.polish.value = polish;
    this.setting.mirror.value = mirror;
    this.setting.size.value.copy(size);
    for (const part of this.ground) part.visible = mirror !== null;
  }

  /**
   * Through that doorway you look into this world, so nothing is cut out there, but everything round it is. In the
   * picture from below the floor every opening goes on as far down as it goes up: what a floor behind a door mirrors is
   * seen past under its sill.
   */
  lookInThrough(doorway: Doorway | null, fromBelow: boolean): void {
    for (const [d, { hole, blind }] of this.masks) {
      hole.visible = !(blind.visible = d === doorway);
      for (const mesh of [hole, blind]) {
        mesh.scale.y = fromBelow ? 2 : 1;
        mesh.position.y = fromBelow ? -OPENING.height : 0;
      }
    }
  }
}
