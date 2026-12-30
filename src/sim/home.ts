import { gapBehind, SEAM, wallRound } from './door';
import { plaza, tree } from './plaza';
import type { Area, Box, Doorway, Place, Stuff, Thing, Vec, World } from './world';
import { box, EARTH, without } from './world';

/** The floor, over that of the plaza: high enough to look down on it, and low enough to see it from the middle of the room, over the edge of the terrace. */
const FLOOR = 12;
/** From the edge of the terrace over the window to the wall with the doors, and from the one side wall to the other. */
const [EDGE, WINDOW, WALL] = [48.5, 54, 62.5];
const [NORTH, SOUTH] = [34.5, 45.5];
/** How high the ceiling and the window are, how thick the walls, and how deep the one with the doors is and the hollow in it. */
const [CEILING, PANE, THICK, DEEP, HOLLOW] = [4, 3.5, 0.4, 1, 0.8];
/** Higher than a jump. */
const RAIL = 1.15;

/** In the wall that the sun gets to last, so that whoever comes in has the window before them. */
export const homeDoorway: Doorway = { at: [WALL, FLOOR, 43], yaw: -Math.PI / 2 };
/** How high the ceiling is along the walls, where light comes out from over its edge, and where that edge is. */
const RIM = 3.74;
export const EDGES: Area = [55.35, 35.4, 61.55, 44.6];

/** The room itself, from corner to corner, and up to where its window goes. */
export const inside: { from: Vec; to: Vec; pane: number } = { from: [WINDOW, FLOOR, NORTH], to: [WALL, FLOOR + CEILING, SOUTH], pane: FLOOR + PANE };

/** Told from the floor up. */
const part = (of: Stuff, [x0, y0, z0]: Vec, [x1, y1, z1]: Vec): Box => box(of, [x0, FLOOR + y0, z0], [x1, FLOOR + y1, z1]);
const floor = (of: Stuff, [x0, z0, x1, z1]: Area): Box => part(of, [x0, -0.4, z0], [x1, 0, z1]);

function room(): Box[] {
  const flat: Area = [WINDOW, NORTH, WALL + SEAM, SOUTH];
  const edge = homeDoorway.at[2] - 1.5;
  return [
    ...without(flat, [gapBehind(homeDoorway, HOLLOW)]).map((a) => floor('wood', a)),
    ...wallRound(homeDoorway, 'plaster', [edge - homeDoorway.at[2], 0, -DEEP], [SOUTH - homeDoorway.at[2], CEILING, 0], HOLLOW),
    part('plaster', [WALL, -0.4, NORTH], [WALL + DEEP, CEILING, edge]),
    part('plaster', [WINDOW, -0.4, NORTH - THICK], [WALL + DEEP, CEILING, NORTH]),
    part('plaster', [WINDOW, -0.4, SOUTH], [WALL + DEEP, CEILING, SOUTH + THICK]),
    part('plaster', [WINDOW, CEILING, NORTH - THICK], [WALL + DEEP, CEILING + THICK, SOUTH + THICK]),
    part('plaster', [WINDOW, PANE, NORTH], [WINDOW + THICK, CEILING, SOUTH]),
    ...without([WINDOW + THICK, NORTH, WALL, SOUTH], [EDGES]).map(([x0, z0, x1, z1]) => part('plaster', [x0, RIM, z0], [x1, CEILING, z1])),
    // The window stands open in the middle.
    ...([[NORTH, 36.9], [43.1, SOUTH]] as const).flatMap(([z0, z1]) => [
      part('pane', [WINDOW + 0.12, 0, z0], [WINDOW + 0.16, PANE, z1]),
      ...[z0, z1 - 0.08].map((z) => part('gold', [WINDOW + 0.08, 0, z], [WINDOW + 0.2, PANE, z + 0.08])),
    ]),
  ];
}

/** Glass, so that the plaza shows through them. */
const rails: readonly Area[] = [
  [EDGE - 0.06, NORTH - 0.06, EDGE, SOUTH + 0.06],
  [EDGE, NORTH - 0.06, WINDOW, NORTH],
  [EDGE, SOUTH, WINDOW, SOUTH + 0.06],
];

function terrace(): Box[] {
  return [
    floor('paving', [EDGE, NORTH, WINDOW, SOUTH]),
    // Over the joint between the two floors, where light would show through.
    { ...part('gold', [WINDOW - 0.03, -0.3, NORTH], [WINDOW + 0.03, 0.004, SOUTH]), bare: true },
    ...rails.flatMap(([x0, z0, x1, z1]) => [part('pane', [x0, -0.4, z0], [x1, RAIL - 0.05, z1]), part('gold', [x0, RAIL - 0.05, z0], [x1, RAIL, z1])]),
    // Between the sun and the room.
    ...tree(50.4, 43.6, FLOOR),
  ];
}

/** The house that it is in, as far as somebody under a sail could bump into it. */
const house: readonly Box[] = [
  part('block', [EDGE, -70, NORTH - THICK], [WINDOW, -0.4, SOUTH + THICK]),
  part('block', [WINDOW, -70, 28], [72, -0.4, 52]),
  part('block', [WINDOW, -0.4, 28], [72, CEILING + THICK, NORTH - THICK]),
  part('block', [WINDOW, -0.4, SOUTH + THICK], [72, CEILING + THICK, 52]),
  part('block', [WALL + DEEP, -0.4, NORTH - THICK], [72, CEILING + THICK, SOUTH + THICK]),
  part('block', [WINDOW, CEILING + THICK, 28], [72, 27, 52]),
];

const solid = (...boxes: readonly (readonly [Vec, Vec])[]): readonly Box[] => boxes.map(([min, max]) => box('thing', min, max));
/** Four legs under the corners. */
const legs = (x: number, z: number, high: number, thick: number): (readonly [Vec, Vec])[] =>
  [-1, 1].flatMap((sx) => [-1, 1].map((sz) => [[sx * x - (sx > 0 ? thick : 0), 0, sz * z - (sz > 0 ? thick : 0)], [sx * x + (sx > 0 ? 0 : thick), high, sz * z + (sz > 0 ? 0 : thick)]] as const));

/** What there is to get for it, by its kind. */
const kinds: Record<string, Omit<Thing, 'kind'>> = {
  sofa: { parts: solid([[-1.4, 0, -0.5], [1.45, 0.42, 0.5]], [[-1.4, 0.42, -0.5], [1.4, 0.87, -0.24]], [[-1.4, 0.42, -0.24], [-1.16, 0.6, 0.5]], [[1.16, 0.42, -0.24], [1.45, 0.6, 0.5]]) },
  chair: { parts: solid([[-0.36, 0, -0.38], [0.36, 0.4, 0.38]], [[-0.36, 0.4, -0.38], [0.36, 0.87, -0.2]], [[-0.36, 0.4, -0.2], [-0.29, 0.6, 0.38]], [[0.29, 0.4, -0.2], [0.36, 0.6, 0.38]]) },
  pouf: { parts: solid([[-0.28, 0, -0.28], [0.28, 0.36, 0.28]]) },
  bed: { parts: solid([[-0.85, 0, -1.08], [0.85, 0.52, 1.08]], [[-0.85, 0.52, -1.08], [0.85, 1.05, -0.96]]) },
  'dining chair': { parts: solid([[-0.23, 0, -0.25], [0.23, 0.46, 0.25]], [[-0.23, 0.46, -0.25], [0.23, 0.82, -0.17]]) },
  table: { parts: solid([[-0.65, 0.2, -0.4], [0.65, 0.36, 0.4]], ...legs(0.5, 0.28, 0.2, 0.14)) },
  'dining table': { parts: solid([[-0.8, 0.68, -0.42], [0.8, 0.74, 0.42]], ...legs(0.74, 0.36, 0.68, 0.08)) },
  stool: { parts: solid([[-0.22, 0, -0.22], [0.22, 0.45, 0.22]]) },
  workbench: { parts: solid([[-1.2, 0.8, -0.3], [1.2, 0.86, 0.3]], ...legs(1.16, 0.26, 0.8, 0.09)) },
  shelf: {
    parts: solid(
      ...[0.06, 0.5, 0.94, 1.38].map((y) => [[-0.9, y, -0.17], [0.9, y + 0.04, 0.17]] as const),
      ...[-0.9, -0.02, 0.86].map((x) => [[x, 0, -0.17], [x + 0.04, 1.42, 0.17]] as const),
    ),
  },
  cabinet: { parts: solid([[-0.6, 0, -0.22], [0.6, 0.55, 0.22]]) },
  trunk: { parts: solid([[-0.4, 0, -0.21], [0.4, 0.42, 0.21]]) },
  'map basket': { parts: solid([[-0.15, 0, -0.15], [0.15, 0.45, 0.15]]) },
  // Slats up to the ceiling, with a coat on them.
  wardrobe: { on: 'wall', parts: solid([[-0.65, 0, 0], [0.65, RIM, 0.05]], [[-0.28, 0.56, 0.05], [0.28, 1.95, 0.27]]) },
  lamp: { parts: solid([[-0.12, 0, -0.12], [0.12, 0.26, 0.12]]) },
  'desk lamp': { parts: solid([[-0.12, 0, -0.12], [0.12, 0.48, 0.12]]) },
  'floor lamp': { parts: solid([[-0.16, 0, -0.16], [0.16, 0.04, 0.16]], [[-0.03, 0.04, -0.03], [0.03, 1.3, 0.03]], [[-0.2, 1.3, -0.2], [0.2, 1.62, 0.2]]) },
  pendant: { on: 'ceiling', parts: solid([[-0.31, -1.84, -0.31], [0.31, -1.36, 0.31]], [[-0.05, -1.36, -0.05], [0.05, 0, 0.05]]) },
  neon: { on: 'wall', parts: solid([[-1.22, -0.24, 0], [1.22, 0.22, 0.07]]) },
  plant: { parts: solid([[-0.2, 0, -0.2], [0.2, 0.42, 0.2]], [[-0.12, 0.42, -0.12], [0.12, 1, 0.12]]) },
  'plant 2': { parts: solid([[-0.2, 0, -0.2], [0.2, 0.42, 0.2]], [[-0.12, 0.42, -0.12], [0.12, 1, 0.12]]) },
  palm: { parts: solid([[-0.2, 0, -0.2], [0.2, 0.42, 0.2]], [[-0.1, 0.42, -0.1], [0.1, 1.6, 0.1]]) },
  monstera: { parts: solid([[-0.19, 0, -0.19], [0.19, 0.36, 0.19]], [[-0.12, 0.36, -0.12], [0.12, 0.9, 0.12]]) },
  fern: { parts: solid([[-0.11, 0, -0.11], [0.11, 0.18, 0.11]]) },
  herbs: { parts: solid([[-0.2, 0, -0.08], [0.2, 0.24, 0.08]]) },
  succulent: { parts: solid([[-0.08, 0, -0.08], [0.08, 0.17, 0.08]]) },
  'hanging bowl': { on: 'ceiling', parts: solid([[-0.2, -1.79, -0.2], [0.2, -0.98, 0.2]], [[-0.03, -0.98, -0.03], [0.03, 0, 0.03]]) },
  'hanging pot': { on: 'ceiling', parts: solid([[-0.17, -1.79, -0.17], [0.17, -1.2, 0.17]], [[-0.1, -1.2, -0.1], [0.1, 0, 0.1]]) },
  books: { parts: solid([[-0.15, 0, -0.11], [0.15, 0.12, 0.11]]) },
  bowl: { parts: solid([[-0.15, 0, -0.15], [0.15, 0.09, 0.15]]) },
  tea: { parts: solid([[-0.22, 0, -0.15], [0.22, 0.18, 0.15]]) },
  globe: { parts: solid([[-0.15, 0, -0.15], [0.15, 0.42, 0.15]]) },
  map: { parts: solid([[-0.3, 0, -0.21], [0.3, 0.02, 0.21]]) },
  telescope: { parts: solid([[-0.27, 0, -0.12], [0.27, 0.42, 0.12]]) },
  turntable: { parts: solid([[-0.22, 0, -0.17], [0.22, 0.14, 0.17]]) },
  // From the first two worlds.
  rocks: { parts: solid([[-0.2, 0, -0.12], [0.2, 0.17, 0.12]]) },
  crystal: { parts: solid([[-0.1, 0, -0.1], [0.1, 0.32, 0.1]]) },
  // The basket and what it hangs by.
  swing: { on: 'ceiling', parts: solid([[-0.45, -3.58, -0.5], [0.45, -1.85, 0.42]], [[-0.06, -1.85, -0.06], [0.06, 0, 0.06]]) },
  rug: { on: 'floor', parts: solid([[-2.2, 0, -2.26], [2.2, 0.014, 2.26]]) },
  'round rug': { on: 'floor', parts: solid([[-1.1, 0, -1.1], [1.1, 0.014, 1.1]]) },
  mat: { on: 'floor', parts: solid([[-1.15, 0, -0.84], [1.15, 0.012, 0.84]]) },
  picture: { on: 'wall', parts: solid([[-0.6, -0.42, 0], [0.6, 0.42, 0.05]]) },
  'tall picture': { on: 'wall', parts: solid([[-0.32, -0.46, 0], [0.32, 0.46, 0.05]]) },
  // The sail, folded along its spar.
  rack: { on: 'wall', parts: solid([[-1.46, -0.34, 0], [1.46, 0.25, 0.24]]) },
  tools: { on: 'wall', parts: solid([[-0.88, -0.31, 0], [0.88, 0.31, 0.06]]) },
};
const thing = (kind: string): Thing => ({ kind, ...kinds[kind]! });

/** Where it is at first, by quarter turns and the height over the floor. */
const at = (x: number, z: number, yaw = 0, high = 0): Place => ({ at: [x, FLOOR + high, z], yaw: (yaw * Math.PI) / 2 });
/** What there is to begin with. The names stay as they are, because what is kept goes by them, and are those of its kind but for the second chair. */
const places: Record<string, Place> = {
  sofa: at(60.1, 38.4, -1),
  table: at(58, 38.4, -1),
  shelf: at(57.2, NORTH + 0.2),
  chair: at(51.4, 36.2, -1),
  'chair 2': at(51.4, 39.6, -1),
  stool: at(51.3, 37.9),
  plant: at(55, 44.9, 2),
  'plant 2': at(61.9, NORTH + 0.6),
  fern: at(58, 38.9, -1, 0.36),
  bowl: at(57.95, 38.03, -1, 0.36),
  lamp: at(56.75, NORTH + 0.2, 0, 0.98),
  books: at(57.7, NORTH + 0.2, 0, 0.54),
  // Along the wall across from the shelf, on the side of the door.
  workbench: at(57.9, SOUTH - 0.33, 2),
  trunk: at(57.45, SOUTH - 0.3, 2),
  telescope: at(57, SOUTH - 0.33, 2, 0.86),
  map: at(57.7, SOUTH - 0.33, 2, 0.86),
  herbs: at(58.3, SOUTH - 0.13, 2, 0.86),
  'desk lamp': at(58.85, SOUTH - 0.3, 2, 0.86),
  'map basket': at(59.4, SOUTH - 0.25, 2),
  cabinet: at(60.5, SOUTH - 0.25, 2),
  globe: at(60.15, SOUTH - 0.25, 2, 0.55),
  turntable: at(60.75, SOUTH - 0.25, 2, 0.55),
  palm: at(61.95, SOUTH - 0.55, 2),
  monstera: at(62.1, 41.45, -1),
  pouf: at(56.3, 40.1),
  tea: at(58, 38.42, 0, 0.36),
  rocks: at(56.7, NORTH + 0.2, 0, 0.54),
  crystal: at(57.6, NORTH + 0.2, 0, 0.98),
  succulent: at(57.75, NORTH + 0.2, 0, 1.42),
  // On the walls, from the ceiling and on the floor.
  rug: at(58.8, 38.4),
  mat: at(60.45, 43),
  pendant: at(58, 38.4, 0, CEILING),
  swing: at(55.45, 35.9, 0, CEILING),
  'hanging bowl': at(55.1, 44, 0, RIM),
  'hanging pot': at(55.9, 44.9, 0, RIM),
  rack: at(57.35, NORTH, 0, 2.62),
  wardrobe: at(59.9, NORTH),
  tools: at(57.9, SOUTH, 2, 1.61),
  neon: at(57.9, SOUTH, 2, 2.5),
  // Where the sofa has its back to them.
  picture: at(WALL, 38.9, -1, 1.75),
  'tall picture': at(WALL, 37.6, -1, 1.75),
};

/** Your own place. Its rule is that whatever you put down stays there. */
export const home: World = {
  name: 'home',
  gravity: EARTH,
  outlook: plaza,
  // Over the railing with a sail, towards the plaza or round the corner.
  rewind: { below: 0, within: [27, 22, 66, 58] },
  things: Object.entries(places).map(([name, place]) => ({ name, ...thing(name === 'chair 2' ? 'chair' : name), ...place })),
  yours: { catalogue: Object.keys(kinds).map(thing), from: inside.from, to: inside.to, finishes: { floor: ['oak', 'walnut', 'herringbone', 'stone', 'terrazzo'], wall: ['cream', 'sage', 'clay', 'navy', 'slats', 'brick'] } },
  // On the terrace, with its nose to the room and the door.
  parking: { at: [52.5, FLOOR, 41.25], yaw: -Math.PI / 2 },
  doorways: [homeDoorway],
  solids: [...room(), ...terrace(), ...house],
};
