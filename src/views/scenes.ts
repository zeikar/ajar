import * as THREE from 'three';
import type { Door, Passage } from '../sim/door';
import { FRAME, frame, LEAF, OPENING } from '../sim/door';
import type { Box, Doorway, Stuff, World } from '../sim/world';

const colours: Record<Stuff, number> = {
  plaster: 0xd6cbb6,
  boards: 0x8f6f52,
  carpet: 0x9a3b34,
  wood: 0xb98a55,
  frame: 0xe9dfca,
  rock: 0x93a3c2,
  ledge: 0xb39ac6,
  cliff: 0x66759a,
};

/** What each world glows with, as the other one sees it through a door. */
const glows: Record<World['name'], { colour: number; strength: number }> = {
  hall: { colour: 0xffb765, strength: 45 },
  low: { colour: 0x8fb4ff, strength: 110 },
};

/** How far behind an opening its mask reaches. It only has to be more than the near plane, for an eye right on the threshold. */
const MASK = 0.3;

/** Squares a metre wide, faint, so that you can tell how fast you go over a plain colour. */
function squares(): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const pen = canvas.getContext('2d')!;
  pen.fillStyle = '#fff';
  pen.fillRect(0, 0, 128, 128);
  pen.fillStyle = '#f0f0f0';
  pen.fillRect(0, 0, 64, 64);
  pen.fillRect(64, 64, 64, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

const texture = squares();
const paints = new Map<Stuff, THREE.Material>();
function paint(of: Stuff): THREE.Material {
  let material = paints.get(of);
  if (!material) paints.set(of, (material = new THREE.MeshStandardMaterial({ color: colours[of], map: texture, roughness: 0.95, shadowSide: THREE.DoubleSide })));
  return material;
}

/**
 * All boxes of one stuff as one mesh, without the parts of their sides that are buried in other boxes: where two boxes
 * meet, those would show as a line. Every side is cut along the edges of all boxes, so that sides that meet share their
 * corners; without that, pixels between them stay open and the other world shows through. The squares are lined up to the world and not to the box.
 */
function boxesMesh(of: Stuff, all: readonly Box[]): THREE.Mesh {
  const [points, normals, uvs]: [number[], number[], number[]] = [[], [], []];
  for (const b of all) {
    if (b.of !== of) continue;
    for (const [axis, u, v] of [[0, 1, 2], [1, 2, 0], [2, 0, 1]] as const) {
      for (const side of [b.min, b.max]) {
        const at = side[axis];
        const out = side === b.max ? 1 : -1;
        const over = all.filter(
          (o) =>
            o !== b &&
            (out > 0 ? o.min[axis] <= at && o.max[axis] > at : o.min[axis] < at && o.max[axis] >= at) &&
            [u, v].every((i) => o.min[i]! < b.max[i]! && o.max[i]! > b.min[i]!),
        );
        const cuts = (i: 0 | 1 | 2): number[] =>
          [...new Set(all.flatMap((o) => [o.min[i], o.max[i]]))].filter((c) => c >= b.min[i] && c <= b.max[i]).sort((p, q) => p - q);
        const [us, vs] = [cuts(u), cuts(v)];
        for (let i = 1; i < us.length; i++) {
          for (let j = 1; j < vs.length; j++) {
            const [u0, u1, v0, v1] = [us[i - 1]!, us[i]!, vs[j - 1]!, vs[j]!];
            const [um, vm] = [(u0 + u1) / 2, (v0 + v1) / 2];
            if (over.some((o) => o.min[u] < um && o.max[u] > um && o.min[v] < vm && o.max[v] > vm)) continue;
            const corners = [[u0, v0], [u1, v0], [u1, v1], [u0, v0], [u1, v1], [u0, v1]] as [number, number][];
            for (const [cu, cv] of out > 0 ? corners : corners.reverse()) {
              const p = [0, 0, 0];
              [p[axis], p[u], p[v]] = [at, cu, cv];
              points.push(...p);
              normals.push(...[0, 1, 2].map((k) => (k === axis ? out : 0)));
              // Seen from above by x and z, from the side by whichever runs along it and up.
              uvs.push((axis === 0 ? p[2]! : p[0]!) / 2, (axis === 1 ? p[2]! : p[1]!) / 2);
            }
          }
        }
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  const mesh = new THREE.Mesh(geometry, paint(of));
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/** The inside of a shallow box behind the opening. It paints nothing, but whatever is behind it isn't painted either, so what was there before stays: the other world. */
function mask(): THREE.Mesh {
  // A hair smaller than the opening, so that it lies inside the bit of frame and floor that goes on past the sill.
  const geometry = new THREE.BoxGeometry(OPENING.width - 0.002, OPENING.height - 0.002, MASK);
  geometry.translate(0, OPENING.height / 2, -MASK / 2);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.BackSide }));
  mesh.renderOrder = -1;
  return mesh;
}

/** Light that comes through the opening from the world behind. */
function glow(from: World['name']): THREE.SpotLight {
  const { colour, strength } = glows[from];
  const light = new THREE.SpotLight(colour, strength, 14, 1.2, 0.4);
  // To the side the leaf opens on, or a door that is ajar would let nothing through.
  light.position.set(from === 'low' ? -0.35 : -0.1, 2.4, -1.1);
  light.target.position.set(0, 0.2, 2);
  light.castShadow = true;
  light.shadow.mapSize.set(1024, 1024);
  light.shadow.camera.near = 0.05;
  light.shadow.bias = -0.002;
  light.shadow.normalBias = 0.02;
  light.add(light.target);
  light.target.position.sub(light.position);
  return light;
}

function sky(): THREE.Group {
  const group = new THREE.Group();
  const dome = new THREE.SphereGeometry(150, 32, 24);
  const top = new THREE.Color(0x070b1c);
  const low = new THREE.Color(0x2b3a6b);
  const { position } = dome.attributes as { position: THREE.BufferAttribute };
  const shades = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) low.clone().lerp(top, Math.min(1, Math.max(0, position.getY(i) / 80))).toArray(shades, i * 3);
  dome.setAttribute('color', new THREE.BufferAttribute(shades, 3));
  group.add(new THREE.Mesh(dome, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));

  const stars = new Float32Array(900 * 3);
  // Even round the sky, then shaken, the same every time.
  for (let i = 0; i < 900; i++) {
    const shake = (k: number): number => ((Math.sin(i * k) * 43758.5453) % 1) * 0.12;
    const y = 1 - (i + 0.5) / 900;
    const round = i * 2.39996 + shake(12.9898);
    const flat = Math.sqrt(1 - y * y);
    new THREE.Vector3(Math.cos(round) * flat + shake(78.233), y, Math.sin(round) * flat + shake(37.719)).setLength(145).toArray(stars, i * 3);
  }
  const points = new THREE.BufferGeometry();
  points.setAttribute('position', new THREE.BufferAttribute(stars, 3));
  group.add(new THREE.Points(points, new THREE.PointsMaterial({ color: 0xdfe8ff, size: 1.6, sizeAttenuation: false })));

  const moon = new THREE.Mesh(new THREE.CircleGeometry(9, 48), new THREE.MeshBasicMaterial({ color: 0xf4f0dd }));
  moon.position.copy(MOON).setLength(140);
  moon.lookAt(0, 0, 0);
  group.add(moon);
  return group;
}

/** Which way the moon is: ahead and a little to the left of whoever steps out of the door. */
const MOON = new THREE.Vector3(1, 0.5, -0.42);

function lights(of: World['name']): THREE.Object3D[] {
  if (of === 'hall') {
    const lamp = new THREE.SpotLight(0xffe9c9, 120, 0, 1.25, 0.6);
    lamp.position.set(0, 4.1, 1.5);
    lamp.target.position.set(0, 0, 1);
    lamp.castShadow = true;
    lamp.shadow.mapSize.set(2048, 2048);
    lamp.shadow.camera.near = 0.2;
    lamp.shadow.bias = -0.001;
    return [new THREE.HemisphereLight(0xfff3e2, 0xb09a84, 1.7), lamp, lamp.target];
  }
  const moonlight = new THREE.DirectionalLight(0xbfd0ff, 2.6);
  moonlight.position.copy(MOON).setLength(80);
  moonlight.castShadow = true;
  moonlight.shadow.mapSize.set(2048, 2048);
  Object.assign(moonlight.shadow.camera, { left: -48, right: 48, top: 48, bottom: -48, near: 1, far: 160 });
  moonlight.shadow.bias = -0.0005;
  moonlight.shadow.normalBias = 0.05;
  return [new THREE.HemisphereLight(0x8a9cd8, 0x4a5688, 1.6), moonlight];
}

/** One world as Three.js draws it. */
export class WorldScene {
  readonly scene = new THREE.Scene();
  /** Goes where the eye goes, so that it never gets nearer. */
  readonly sky: THREE.Group | null;
  private readonly masks = new Map<Doorway, THREE.Mesh>();
  private readonly leaves: { door: Door; hinge: THREE.Group }[] = [];

  constructor(world: World, ways: readonly Passage[]) {
    this.scene.add(...lights(world.name));
    this.sky = world.name === 'low' ? sky() : null;
    if (this.sky) this.scene.add(this.sky);
    const boxes = [...world.solids, ...world.doorways.flatMap(frame)];
    for (const of of new Set(boxes.map((b) => b.of))) this.scene.add(boxesMesh(of, boxes));
    for (const { door, here, world: beyond } of ways) {
      const side = new THREE.Group();
      side.position.set(...here.at);
      side.rotation.y = here.yaw;
      const hole = mask();
      this.masks.set(here, hole);
      side.add(hole, glow(beyond.name));
      this.scene.add(side);
      this.hangLeaf(door, here);
    }
    // Everything is drawn once at the start, so that nothing is left to load when you turn round or step through.
    this.scene.traverse((o) => (o.frustumCulled = false));
  }

  /** The leaf is in the inner world. The outer one gets only its shadow, where its glow passes the leaf on the way in. */
  private hangLeaf(door: Door, here: Doorway): void {
    const hinge = new THREE.Group();
    hinge.position.set(-OPENING.width / 2, 0, FRAME.depth);
    const leaf = new THREE.Mesh(
      new THREE.BoxGeometry(OPENING.width, OPENING.height, LEAF.thickness).translate(OPENING.width / 2, OPENING.height / 2, LEAF.thickness / 2),
      paint('wood'),
    );
    leaf.castShadow = leaf.receiveShadow = true;
    const side = new THREE.Group();
    side.position.set(...here.at);
    side.rotation.y = here.yaw;
    if (here === door.outer) {
      leaf.material = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
      side.rotation.y += Math.PI;
    } else {
      const knob = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, LEAF.thickness + 0.14).translate(OPENING.width - 0.1, 1.02, LEAF.thickness / 2), paint('frame'));
      hinge.add(knob);
    }
    hinge.add(leaf);
    side.add(hinge);
    this.scene.add(side);
    this.leaves.push({ door, hinge });
  }

  /** Through that doorway you look into this world, so nothing is cut out there. */
  lookInThrough(doorway: Doorway | null): void {
    for (const [d, hole] of this.masks) hole.visible = d !== doorway;
  }

  swing(angleOf: (door: Door) => number): void {
    // Three.js turns +x towards -z.
    for (const { door, hinge } of this.leaves) hinge.rotation.y = -angleOf(door);
  }
}
