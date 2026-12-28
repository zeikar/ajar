import { OPENING, placedAt } from '../sim/door';
import type { Sim } from '../sim/sim';
import type { Vec } from '../sim/world';
import type { View } from './view';

/** Pixels per metre, and how wide the map is. */
const SCALE = 8;
const SIZE = 260;

/** The world you are in from above, with you in the middle and -z up. For finding out what the simulation thinks. */
export class PlainMap implements View {
  private readonly pen: CanvasRenderingContext2D;

  constructor(canvas: HTMLCanvasElement) {
    canvas.width = canvas.height = SIZE;
    this.pen = canvas.getContext('2d')!;
  }

  show(sim: Sim, between: number): void {
    const { pen } = this;
    const { world, at, yaw } = sim.eye(between);
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.fillStyle = '#111';
    pen.fillRect(0, 0, SIZE, SIZE);
    pen.setTransform(SCALE, 0, 0, SCALE, SIZE / 2 - at[0] * SCALE, SIZE / 2 - at[2] * SCALE);
    // The higher the lighter, and what is over your head is only an outline.
    for (const { min, max } of [...sim.solidsOf(world), ...(sim.car?.boxesIn(world) ?? [])].sort((a, b) => a.max[1] - b.max[1])) {
      const area = [min[0], min[2], max[0] - min[0], max[2] - min[2]] as const;
      pen.fillStyle = `hsl(220 15% ${Math.min(80, Math.max(12, 40 + max[1] * 4))}%)`;
      pen.strokeStyle = '#000';
      pen.lineWidth = 1 / SCALE;
      if (min[1] < at[1]) pen.fillRect(...area);
      pen.strokeRect(...area);
    }
    pen.strokeStyle = '#ffb765';
    pen.lineWidth = 0.3;
    for (const doorway of world.doorways) {
      const [ax, , az] = placedAt(doorway, [-OPENING.width / 2, 0, 0]);
      const [bx, , bz] = placedAt(doorway, [OPENING.width / 2, 0, 0]);
      pen.beginPath();
      pen.moveTo(ax, az);
      pen.lineTo(bx, bz);
      pen.stroke();
    }
    for (const other of sim.others.map((o) => o.eye(between))) if (other.world === world) this.arrow(other.at, other.yaw, '#5ab4ff');
    this.arrow(at, yaw, '#ff5a4d');
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.fillStyle = '#fff';
    pen.font = '12px sans-serif';
    const { velocity: v } = sim.body;
    pen.fillText(`${world.name}  ${sim.body.at.map((n) => n.toFixed(1)).join(', ')}  ${Math.hypot(v[0], v[2]).toFixed(1)} m/s`, 8, 18);
  }

  private arrow([x, , z]: Vec, yaw: number, colour: string): void {
    const { pen } = this;
    pen.save();
    pen.translate(x, z);
    pen.rotate(-yaw);
    pen.fillStyle = colour;
    pen.beginPath();
    pen.moveTo(0, -0.9);
    pen.lineTo(0.45, 0.45);
    pen.lineTo(-0.45, 0.45);
    pen.fill();
    pen.restore();
  }
}
