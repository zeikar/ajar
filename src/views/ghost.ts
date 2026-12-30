import * as THREE from 'three';
import type { Kept } from '../sim/things';
import { boxesAt, foot } from '../sim/things';
import type { Look } from './surfaces';

/** The colour of looks that don't have one in their shape. That of `timber` and `leaf` is worked out from what is there. */
const COLOURS: Partial<Record<Look, readonly [number, number, number]>> = { gold: [0.9, 0.62, 0.28], timber: [-1, 0, 0], leaf: [-2, 0, 0], marble: [0.75, 0.7, 0.62], sail: [0.66, 0.6, 0.5] };

const CORNER = /* glsl */ `
varying vec3 vTint, vPlace, vWay;
void main() {
  vTint = color;
  vec4 at = modelMatrix * vec4(position, 1.0);
  vPlace = at.xyz;
  vWay = mat3(modelMatrix) * normal;
  gl_Position = projectionMatrix * viewMatrix * at;
}`;
/** `solid` is how much of it there is to see, besides the light at its edges. */
const SKIN = /* glsl */ `
uniform vec3 colour;
uniform float solid;
varying vec3 vTint, vPlace, vWay;
void main() {
  vec3 n = normalize(vWay), view = normalize(cameraPosition - vPlace);
  vec3 is = colour.r >= 0.0 ? colour : colour.r < -2.5 ? min(vTint, vec3(1.6)) : colour.r > -1.5 ? vec3(0.32, 0.16, 0.066) * length(vTint) : mix(vec3(0.03, 0.10, 0.02), vec3(0.17, 0.33, 0.045), vTint.r);
  // The window is to the left, and light comes from above.
  float light = 0.55 + 0.35 * n.y + 0.4 * max(0.0, -n.x);
  float rim = pow(1.0 - abs(dot(n, view)), 3.0);
  gl_FragColor = vec4(is * light * solid + vec3(1.5, 1.05, 0.55) * (rim * (0.5 + 0.7 * solid) + 0.05), solid);
}`;
/** Squares on the floor or the wall round it, which fade away. */
const GRID = /* glsl */ `
uniform vec2 half_;
varying vec2 vAt;
void main() {
  vec2 cell = abs(fract(vAt / 0.25 + 0.5) - 0.5) * 0.25, wide = fwidth(vAt);
  vec2 line = smoothstep(wide * 1.2 + 0.003, wide * 0.2 + 0.001, cell);
  vec2 off = max(vec2(0.0), abs(vAt) - half_);
  float far = 1.0 - smoothstep(0.0, 0.8, length(off));
  gl_FragColor = vec4(vec3(1.3, 1.0, 0.62) * max(line.x, line.y) * far * 0.45, 0.0);
}`;

/** Adds light where its alpha is 0, and covers what is behind where that is 1. */
const over = { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const;

/** What whoever decorates has in their hands, see-through and with light at its edges, on a few squares of the floor. What they only look at gets the light alone. */
export class Ghost {
  readonly object = new THREE.Group();
  private readonly shape = new THREE.Group();
  private readonly grid: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly looks = new Map<string, THREE.ShaderMaterial>();
  /** Hides its own far side. */
  private readonly depth = new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true });
  private shown = '';

  constructor() {
    const material = new THREE.ShaderMaterial({
      ...over,
      depthWrite: false,
      uniforms: { half_: { value: new THREE.Vector2() } },
      vertexShader: 'varying vec2 vAt; void main() { vec4 at = modelMatrix * vec4(position, 1.0); vAt = position.xy; gl_Position = projectionMatrix * viewMatrix * at; }',
      fragmentShader: GRID,
    });
    this.grid = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
    this.grid.renderOrder = 4;
    this.object.add(this.shape, this.grid);
    this.object.visible = false;
  }

  /** `as` is how it is drawn otherwise, which says where it is. */
  show(thing: Kept | null, as: THREE.Group | null): void {
    this.object.visible = thing !== null;
    if (!thing || !as) return;
    const held = thing.by !== null;
    const which = `${thing.name} ${held}`;
    if (which !== this.shown) {
      this.shown = which;
      this.shape.clear();
      for (const { geometry, userData } of as.children as THREE.Mesh[]) {
        if (held) this.shape.add(Object.assign(new THREE.Mesh(geometry, this.depth), { renderOrder: 5 }));
        this.shape.add(Object.assign(new THREE.Mesh(geometry, this.lookOf(userData.look as Look, held)), { renderOrder: 6 }));
      }
    }
    this.shape.position.copy(as.position);
    this.shape.rotation.copy(as.rotation);
    this.grid.visible = held;
    if (held) this.lay(thing, as);
  }

  /** The squares under it, or behind it on the wall, or over it. */
  private lay({ parts, on, kind, name }: Kept, { position, rotation }: THREE.Group): void {
    const [x0, z0, x1, z1] = foot(boxesAt({ parts, kind }, { at: [0, 0, 0], yaw: 0 }));
    const [y0, y1] = [Math.min(...parts.map((b) => b.min[1])), Math.max(...parts.map((b) => b.max[1]))];
    const { grid } = this;
    const [wide, high] = [(x1 - x0) / 2, on === 'wall' ? (y1 - y0) / 2 : (z1 - z0) / 2];
    if (grid.name !== name) {
      grid.name = name;
      grid.geometry.dispose();
      grid.geometry = new THREE.PlaneGeometry(2 * wide + 1.6, 2 * high + 1.6);
      grid.material.uniforms.half_!.value.set(wide, high);
    }
    grid.rotation.set(on === 'wall' ? 0 : on === 'ceiling' ? Math.PI / 2 : -Math.PI / 2, rotation.y, 0, 'YXZ');
    const middle = new THREE.Vector3((x0 + x1) / 2, on === 'wall' ? (y0 + y1) / 2 : on === 'ceiling' ? -0.012 : 0.018, on === 'wall' ? 0.012 : (z0 + z1) / 2);
    grid.position.copy(middle.applyEuler(rotation).add(position));
  }

  private lookOf(look: Look, held: boolean): THREE.ShaderMaterial {
    const key = `${look} ${held}`;
    let material = this.looks.get(key);
    if (!material) {
      material = new THREE.ShaderMaterial({
        ...over,
        depthWrite: false,
        vertexColors: true,
        // In front of the thing itself, which is in the same place.
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -4,
        side: look === 'leaf' ? THREE.DoubleSide : THREE.FrontSide,
        uniforms: { colour: { value: new THREE.Vector3(...(COLOURS[look] ?? [-3, 0, 0])) }, solid: { value: held ? 0.78 : 0 } },
        vertexShader: CORNER,
        fragmentShader: SKIN,
      });
      this.looks.set(key, material);
    }
    return material;
  }
}
