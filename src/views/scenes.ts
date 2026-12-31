import * as THREE from 'three';
import type { Door, Passage, Pose } from '../sim/door';
import { carry, FRAME, frame, LEAF, OPENING, seenFrom } from '../sim/door';
import type { Kept, Things } from '../sim/things';
import { boxesAt, foot, MOST } from '../sim/things';
import type { Box, Doorway, Stuff, Thing, World } from '../sim/world';
import { turn } from '../sim/world';
import { LIGHTS, skyBall, stars } from './air';
import { boxesShape } from './boxes';
import type { Bearings } from './car';
import { Carriage } from './car';
import { city } from './city';
import { decor } from './decor';
import { doneIn } from './finishes';
import { furniture } from './furniture';
import { Ghost } from './ghost';
import { Portraits } from './portrait';
import { LAMPS, lampOf, LINE_OUT, LINES } from './room';
import { beacon, blocks, crags, islands, mist, motes, outlines, skyline, trees, water } from './scenery';
import { Figure, Posture } from './figure';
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
const drawnApart: readonly Stuff[] = ['bark', 'leaves', 'tower', 'block', 'thing'];
/** What a figure shows until it is told whom: shaders are built for shapes, and these are built before anybody is there. */
const anybody = new Posture();
/** How near the sill, in metres, somebody stands who may still reach over it, with a leg or the hem of a coat. */
const OVER = 1.5;
/** The mist at a door, by the world it is in and the one behind. */
const mists: Record<string, THREE.Color> = {
  'plaza low': new THREE.Color(0.62, 0.74, 1),
  'low plaza': new THREE.Color(0.30, 0.36, 0.52),
  'plaza neon': new THREE.Color(1, 0.42, 0.78),
  'neon plaza': new THREE.Color(0.42, 0.12, 0.34),
  'plaza home': new THREE.Color(1, 0.78, 0.5),
  'home plaza': new THREE.Color(1, 0.86, 0.7),
};

/** Leaves what is before that sill, or everything. */
function cutAt(cut: THREE.Plane, sill: Doorway | null): void {
  if (sill) cut.setFromNormalAndCoplanarPoint(new THREE.Vector3(...turn([0, 0, 1], sill.yaw)), new THREE.Vector3(...sill.at));
  else cut.set(new THREE.Vector3(0, 1, 0), 1e4);
}

/** Sun or moon, with a shadow that covers so many metres each way round the middle. */
function light(of: World['name'], reach: number, middle: readonly [number, number, number], sharp = 4096): THREE.Object3D[] {
  const { towards, colour, strength } = LIGHTS[of];
  const lamp = new THREE.DirectionalLight(colour, strength);
  lamp.target.position.set(...middle);
  lamp.position.copy(towards).multiplyScalar(90).add(lamp.target.position);
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(sharp, sharp);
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
  private readonly things = new Map<string, THREE.Group>();
  /** Your place, whether this is it or it is only seen from here, and what its things are part of. */
  private yours: { world: World; to: THREE.Object3D } | null = null;
  /** Shows what whoever decorates has in their hands or before their eyes. */
  private readonly ghost: Ghost | null = null;
  private portraits: Portraits | null = null;
  private readonly car: { carriage: Carriage; cut: THREE.Plane };
  private readonly people: { figure: Figure; cut: THREE.Plane; near: boolean }[] = [];
  /** What is left out of a picture that it isn't in, and the room it takes. */
  private readonly pieces: { object: THREE.Object3D; box: THREE.Box3 }[] = [];
  private shaded = false;
  /** Whether somebody has moved since the shadows were drawn, and whether somebody has out in the outlook, which doesn't show through a door. */
  private moved = false;
  private stirred = false;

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
      lie: { value: Array.from({ length: MOST }, () => new THREE.Vector4()) },
      foot: { value: Array.from({ length: MOST }, () => 0) },
      many: { value: 0 },
      shades: { value: Array.from({ length: LAMPS }, () => new THREE.Vector4()) },
      lines: { value: Array.from({ length: LINES }, () => new THREE.Vector4(0, -1, 0, 0)) },
      done: { value: [0, 0, 0, 0] },
    };
    this.polished = world.solids.some((b) => b.of === 'paving' || b.of === 'glass' || b.of === 'wood');
    const ball = skyBall(name, this.setting.time);
    this.sky.add(ball);
    this.light(renderer, ball);
    if (name === 'low') this.sky.add(stars());
    if (name === 'neon') this.sky.add(stars(0.3), beacon());
    this.scene.add(this.sky);

    this.raise(world);
    if (name === 'plaza') {
      this.scene.add(...light('plaza', 27, [0, 0, 4]));
      this.furnish(world);
      // And from there you see where you live.
      for (const { world: beyond } of ways) if (beyond.outlook === world) this.showHome(beyond);
    } else if (name === 'home') this.settle(world.outlook!);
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
    const { look, cut } = this.halved();
    this.car = { carriage: new Carriage(look), cut };
    this.scene.add(this.car.carriage.object);
    if (world.yours) this.scene.add((this.ghost = new Ghost()).object);
    // Everything is drawn once at the start, so that nothing is left to load when you turn round or step through.
    this.scene.traverse((o) => (o.frustumCulled = false));
  }

  /** Everything solid in a world, but for what is drawn apart. */
  private raise(world: World): void {
    const boxes = [...world.solids, ...world.doorways.flatMap(frame)].filter((b) => !drawnApart.includes(b.of));
    const rocks = crags(boxes, world.doorways[0]!.at);
    for (const of of new Set(boxes.map((b) => b.of))) {
      const mesh = this.add(of, boxesShape(of, boxes, of === 'rock' || of === 'ledge' || of === 'cliff' ? rocks : undefined));
      if (of === 'paving' || of === 'pool' || of === 'light' || of === 'glass' || of === 'wood') this.ground.push(mesh);
      if (of === 'pane') mesh.castShadow = false;
    }
  }

  /** Your place, with the plaza as it is seen from there. */
  private settle(outlook: World): void {
    // Wide enough for the shadows on the plaza.
    this.scene.add(...light('home', 46, [24, 4, 18]));
    this.raise(outlook);
    this.furnish(outlook);
    this.plant(this.world);
    // Its doors, from so far away that only their light shows.
    for (const { at: [x, y, z] } of outlook.doorways) this.add('light', new THREE.PlaneGeometry(OPENING.width, OPENING.height).translate(x, y + OPENING.height / 2, z));
    this.dress(this.world, this.scene);
  }

  /** Your place from outside, with everything where you put it. */
  private showHome(home: World): void {
    this.raise(home);
    this.plant(home);
    const all = new THREE.Group();
    this.scene.add(all);
    this.dress(home, all);
    // Too far off for a shadow.
    all.traverse((o) => (o.castShadow = false));
    const box = new THREE.Box3();
    for (const { of, min, max } of home.solids) if (of !== 'block') box.expandByPoint(new THREE.Vector3(...min)).expandByPoint(new THREE.Vector3(...max));
    this.pieces.push({ object: all, box });
  }

  private dress(home: World, to: THREE.Object3D): void {
    for (const { look, shape } of decor()) this.add(look, shape, to);
    this.yours = { world: home, to };
    // Everything there is at first, so that its looks are loaded.
    for (const thing of home.things!) this.bring(thing.name, thing);
  }

  private bring(name: string, thing: Thing): THREE.Group {
    const group = new THREE.Group();
    for (const { look, shape } of furniture(thing)) this.add(look, shape, group).castShadow = this.world.yours !== undefined && look !== 'pane';
    this.things.set(name, group);
    this.yours!.to.add(group);
    return group;
  }

  private plant({ solids }: World): void {
    const { wood, leaves } = trees(solids.filter((b) => b.of === 'bark'));
    this.add('bark', wood);
    this.add('leaves', leaves);
  }

  /** The city, and what grows and flows on the plaza. */
  private furnish(world: World): void {
    const { solids } = world;
    for (const { look, shape } of city()) {
      const mesh = this.add(look, shape);
      mesh.castShadow = mesh.receiveShadow = false;
      // Before the panes of your window, which hide what is painted after them.
      if (look === 'balustrade') mesh.renderOrder = -1;
      if (shape.boundingBox) this.pieces.push({ object: mesh, box: shape.boundingBox });
    }
    this.plant(world);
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
    this.scene.environmentIntensity = { plaza: 0.8, low: 0.75, neon: 1, home: 0.8 }[this.world.name];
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
    mesh.userData.look = of;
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
    const { through, out, ...light } = LIGHTS[beyond.name];
    const { towards, colour, strength } = out ?? light;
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

  /** Looks for what goes through doors, and what cuts it at the sill. */
  private halved(): { look: (of: Look) => THREE.Material; cut: THREE.Plane } {
    const cut = new THREE.Plane(new THREE.Vector3(0, 1, 0), 1e4);
    const looks = new Map<Look, THREE.Material>();
    const look = (of: Look): THREE.Material => {
      if (!looks.has(of)) looks.set(of, Object.assign(surface(of, this.world, this.setting), { clippingPlanes: [cut] }));
      return looks.get(of)!;
    };
    return { look, cut };
  }

  private welcome(): void {
    const { look, cut } = this.halved();
    const figure = new Figure(look);
    figure.lookOut(false);
    figure.hold(anybody, true);
    this.people.push({ figure, cut, near: false });
    this.scene.add(figure.object);
  }

  /** Where somebody stands as this world tells it, or null if nothing of them is in it. Whoever is in a doorway is in both worlds, and each shows them as far as the sill. */
  private standing(feet: Pose): { at: Pose; sill: Doorway | null; near: boolean } | null {
    const reaches = (doorway: Doorway): boolean => {
      const [x, , z] = seenFrom(doorway, feet.at);
      // Not whoever is behind the door in the same world.
      return Math.abs(x) < OPENING.width / 2 && z > -0.3 && z < OVER;
    };
    if (feet.world === this.world) return { at: feet, sill: this.world.doorways.find(reaches) ?? null, near: true };
    const way = this.ways.find(({ world, there }) => world === feet.world && reaches(there));
    if (way) return { at: carry({ ...way, here: way.there, there: way.here, world: this.world }, feet), sill: way.here, near: true };
    return feet.world === this.world.outlook ? { at: feet, sill: feet.world.doorways.find(reaches) ?? null, near: false } : null;
  }

  /** Before each picture: where everybody is, you first, and the car. */
  place(people: readonly { feet: Pose; posture: Posture }[], car: Bearings): void {
    this.drive(car);
    for (const [i, { feet, posture }] of people.entries()) {
      const one = this.people[i]!;
      const { figure, cut } = one;
      const { object } = figure;
      const here = this.standing(feet);
      if (one.near || here?.near) this.moved = true;
      else if (object.visible || here) this.stirred = true;
      one.near = here?.near ?? false;
      // The first time everybody is drawn everywhere, if only far below everything, so that nothing is left to load.
      object.visible = here !== null || !this.shaded;
      object.position.set(...(here?.at.at ?? [0, -1e3, 0]));
      figure.hold(posture, !this.shaded);
      if (!here) continue;
      object.rotation.y = here.at.yaw;
      cutAt(cut, here.sill);
    }
  }

  private drive(car: Bearings): void {
    const { carriage, cut } = this.car;
    const { object } = carriage;
    const here = car.pose && this.standing(car.pose);
    object.visible = here !== null || !this.shaded;
    const at = new THREE.Vector3(...(here?.at.at ?? [0, -1e3, 0]));
    if (!object.position.equals(at)) {
      if (here?.near ?? true) this.moved = true;
      else this.stirred = true;
    }
    object.position.copy(at);
    carriage.hold(car);
    if (!here) return;
    object.rotation.y = here.at.yaw;
    cutAt(cut, here.sill);
  }

  /**
   * Before each picture as well: what there is at your place, and where. Things take a moment to get there, `share` of
   * the way in this picture, and hang in the air a little while somebody has them. `chosen` is what whoever decorates has
   * in their hands, or else before their eyes.
   */
  arrange({ all, finishes }: Things, share: number, chosen: Kept | null): void {
    if (!this.yours) return;
    const { world } = this.yours;
    const here = all.filter((t) => t.world === world);
    let changed = !this.shaded;
    const names = new Set(here.map((t) => t.name));
    for (const [name, group] of this.things) {
      if (names.has(name)) continue;
      group.removeFromParent();
      this.things.delete(name);
      changed = true;
    }
    for (const thing of here) {
      const { at: [x, y, z], yaw, by, on } = thing;
      const known = this.things.get(thing.name);
      const group = known ?? this.bring(thing.name, thing);
      const shows = !(this.ghost && by && thing === chosen);
      if (group.visible !== shows) changed = true;
      group.visible = shows;
      const to = new THREE.Vector3(x, y + (by && !on && thing !== chosen ? 0.05 : 0), z);
      const round = Math.atan2(Math.sin(yaw - group.rotation.y), Math.cos(yaw - group.rotation.y));
      if (known && group.position.equals(to) && round === 0) continue;
      changed = true;
      group.position.lerp(to, share);
      group.rotation.y += round * share;
      if (!known || group.position.distanceTo(to) + Math.abs(round) < 0.002 || !this.shaded) {
        group.position.copy(to);
        group.rotation.y = yaw;
      }
    }
    this.setting.done.value = doneIn(finishes);
    this.ghost?.show(chosen, chosen && this.things.get(chosen.name)!);
    if (!changed || !this.world.yours) return;
    this.moved = true;
    this.shine(here);
  }

  /** What stands about and what gives light, for the light in the room. */
  private shine(here: readonly Kept[]): void {
    const { lie, foot: feet, many, shades, lines } = this.setting;
    // By name, so that at the next visit it is still the same lamps that give light if there are more than that.
    const placed = here.map((thing) => ({ thing, group: this.things.get(thing.name)! })).sort((a, b) => (a.thing.name < b.thing.name ? -1 : 1));
    const stand = placed.filter(({ thing, group }) => !thing.on && group.visible);
    many.value = stand.length;
    for (const [i, { thing, group }] of stand.entries()) {
      const [x0, z0, x1, z1] = foot(boxesAt(thing, { at: group.position.toArray(), yaw: thing.yaw }));
      lie.value[i]!.set((x0 + x1) / 2, (z0 + z1) / 2, (x1 - x0) / 2, (z1 - z0) / 2);
      feet.value[i] = group.position.y;
    }
    const lamps = placed.filter(({ thing }) => thing.kind in lampOf);
    for (const [i, lamp] of shades.value.entries()) {
      const { thing, group } = lamps[i] ?? {};
      if (thing && group) lamp.set(group.position.x, group.position.y + lampOf[thing.kind]!.up, group.position.z, lampOf[thing.kind]!.size);
      else lamp.w = 0;
    }
    const neons = placed.filter(({ thing }) => thing.kind === 'neon');
    for (const [i, line] of lines.value.entries()) {
      const { thing, group } = neons[i] ?? {};
      if (thing && group) line.set(...group.position.clone().add(new THREE.Vector3(...turn([0, 0, LINE_OUT], thing.yaw))).toArray(), thing.yaw);
      else line.y = -1;
    }
  }

  /** For the catalogue: something as it looks at your place, on its own. */
  portray(thing: Thing, to: HTMLCanvasElement, renderer: THREE.WebGLRenderer): void {
    this.portraits ??= new Portraits(renderer, this.scene.environment, light('home', 4, [0, 0, 0], 512));
    const shape = new THREE.Group();
    for (const { look, shape: form } of furniture(thing)) this.add(look, form, shape);
    this.portraits.draw(thing, shape, to);
  }

  /** Whether the picture is seen out of your own head, which hides that and nothing else: its shadow stays. */
  lookOut(own: boolean): void {
    this.people[0]!.figure.lookOut(own);
  }

  /** Before each picture: what time it is, where the eye is and whether it is in this world itself, and how far the doors are open. Says whether the shadows have to be drawn anew. */
  ready(time: number, eye: THREE.Vector3, inside: boolean, angleOf: (door: Door) => number): boolean {
    let moved = !this.shaded || this.moved || (inside && this.stirred);
    this.shaded = true;
    this.moved = false;
    if (inside) this.stirred = false;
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

  /** Before each picture as well: leaves out what is out of sight, or all of it below that height. */
  sift(sight: THREE.Frustum, above: number): void {
    for (const { object, box } of this.pieces) object.visible = box.max.y > above && sight.intersectsBox(box);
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
