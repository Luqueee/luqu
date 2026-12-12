export type StackFrame = { width: number; height: number; time: number };

export const INTRO = 1300;

const RESOURCE_LAYER = 2;
const THICKNESS = 19;
const ELEVATIONS = [76, 13, -50];
const marks = [
  new Path2D('M-28-21h56v42h-56z M-17-10h13m-13 9h10m-9 10h8 M4 3l7 7 11-14'),
  new Path2D('M-12-18h-8v13l-6 5 6 5v13h8 M12-18h8v13l6 5-6 5v13h-8 M-6 0H6'),
  new Path2D(
    'M-20-13a20 8 0 1 1 40 0a20 8 0 1 1-40 0v26a20 8 0 0 0 40 0v-26 M-20 0a20 8 0 0 0 40 0',
  ),
];
const rim = Array.from({ length: 28 }, (_, i) => {
  const corner = Math.floor(i / 7);
  const angle = ((corner + (i % 7) / 6) * Math.PI) / 2;
  return {
    x: (corner === 0 || corner === 3 ? 83 : -83) + 10 * Math.cos(angle),
    y: (corner < 2 ? 83 : -83) + 10 * Math.sin(angle),
  };
});

function ease(value: number) {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
}

class StackScene {
  private readonly theme = getComputedStyle(document.documentElement);
  private readonly contourColor = this.theme.getPropertyValue('--stack-line').trim();
  private readonly sideColor = this.theme.getPropertyValue('--stack-side').trim();
  private readonly topColor = this.theme.getPropertyValue('--stack-top').trim();
  private readonly colors = ['mint', 'coral', 'orange'].map((name) =>
    this.theme.getPropertyValue(`--color-brand-${name}`).trim(),
  );
  private readonly bands: CanvasGradient[];
  private readonly points = rim.map(() => ({ x: 0, y: 0 }));
  private readonly dash = [0, 0];
  private readonly noDash: number[] = [];
  private previousYaw = NaN;
  private previousPitch = NaN;
  private a = 0;
  private b = 0;
  private flatten = 0;
  private tilt = 0;
  private left = 0;
  private right = 0;
  private end = 0;
  private topLength = 0;
  private sideLength = 0;

  constructor(private readonly ctx: CanvasRenderingContext2D) {
    this.bands = this.colors.map((color) => {
      const band = ctx.createLinearGradient(-130, 0, 130, 0);
      band.addColorStop(0, color);
      band.addColorStop(0.35, '#ffffff70');
      band.addColorStop(0.54, color);
      band.addColorStop(0.69, color);
      band.addColorStop(0.72, '#fff8ed');
      band.addColorStop(0.78, color);
      band.addColorStop(1, color);
      return band;
    });
  }

  private orient(yaw: number, pitch: number) {
    if (yaw === this.previousYaw && pitch === this.previousPitch) return;
    this.previousYaw = yaw;
    this.previousPitch = pitch;
    const y = ((45 + yaw) * Math.PI) / 180;
    const p = ((56 + pitch) * Math.PI) / 180;
    this.a = Math.cos(y);
    this.b = Math.sin(y);
    this.tilt = Math.sin(p);
    this.flatten = Math.cos(p);
    this.left = 0;
    this.right = 0;
    for (let i = 0; i < rim.length; i++) {
      this.points[i].x = this.a * rim[i].x - this.b * rim[i].y;
      this.points[i].y = (this.b * rim[i].x + this.a * rim[i].y) * this.flatten;
      if (this.points[i].x <= this.points[this.left].x) this.left = i;
      if (this.points[i].x >= this.points[this.right].x) this.right = i;
    }
    this.end = this.left < this.right ? this.left + this.points.length : this.left;
    if (yaw || pitch || this.topLength) return;
    this.measureContour();
  }

  private measureContour() {
    this.topLength = 0;
    this.sideLength = 2 * THICKNESS * this.tilt;
    for (let i = 0; i < this.points.length; i++) {
      const current = this.points[i];
      const next = this.points[(i + 1) % this.points.length];
      this.topLength += Math.hypot(next.x - current.x, next.y - current.y);
    }
    for (let i = this.right; i < this.end; i++) {
      const current = this.points[i % this.points.length];
      const next = this.points[(i + 1) % this.points.length];
      this.sideLength += 2 * Math.hypot(next.x - current.x, next.y - current.y);
    }
  }

  private rimTo(i: number, offset: number) {
    const point = this.points[i % this.points.length];
    this.ctx.lineTo(point.x, point.y - offset);
  }

  private strokeContour(progress: number, length: number) {
    if (!progress) return;
    if (progress === 1) {
      this.ctx.stroke();
      return;
    }
    this.dash[0] = progress * length;
    this.dash[1] = length;
    this.ctx.setLineDash(this.dash);
    this.ctx.stroke();
    this.ctx.setLineDash(this.noDash);
  }

  private drawPlate(index: number, emphasis: number, contour: number, fill: number) {
    const ctx = this.ctx;
    const offset = ELEVATIONS[index] * this.tilt;
    const depth = THICKNESS * this.tilt;
    ctx.beginPath();
    for (let i = this.right; i <= this.end; i++) this.rimTo(i, offset);
    for (let i = this.end; i >= this.right; i--) this.rimTo(i, offset - depth);
    ctx.closePath();
    if (fill) {
      ctx.save();
      ctx.globalAlpha *= fill;
      ctx.fillStyle = this.sideColor;
      ctx.fill();
      if (emphasis > 0.001) {
        ctx.globalAlpha *= emphasis;
        ctx.fillStyle = this.bands[index];
        ctx.fill();
      }
      ctx.restore();
    }
    this.strokeContour(contour, this.sideLength);
    ctx.beginPath();
    for (let i = 0; i < this.points.length; i++) this.rimTo(i, offset);
    ctx.closePath();
    if (fill) {
      ctx.save();
      ctx.globalAlpha *= fill;
      ctx.fillStyle = this.topColor;
      ctx.fill();
      ctx.restore();
    }
    this.strokeContour(contour, this.topLength);
    if (!fill) return;
    ctx.save();
    ctx.globalAlpha *= fill * (0.25 + 0.75 * emphasis);
    ctx.transform(this.a, this.b * this.flatten, -this.b, this.a * this.flatten, 0, -offset);
    ctx.strokeStyle = index === RESOURCE_LAYER ? this.contourColor : this.colors[index];
    ctx.lineWidth = 2.4;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke(marks[index]);
    ctx.restore();
  }

  render = (
    { time, width, height }: StackFrame,
    weights: readonly number[],
    setAnchor?: (index: number, x: number, y: number) => void,
  ) => {
    const ctx = this.ctx;
    this.orient(0, 0);
    const drawingHeight = (height * 2) / 3;
    const zoom = Math.min(width / 395, drawingHeight / 330);
    const centerX = width / 2;
    const centerY = height / 3 + drawingHeight / 2 - 8;
    ctx.clearRect(0, 0, width, height);
    ctx.save();
    ctx.translate(centerX, centerY);
    ctx.scale(zoom, zoom);
    ctx.lineWidth = 1.05;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = this.contourColor;
    let foreground = 0;
    for (let i = 2; i >= 0; i--) {
      const emphasis = weights[i];
      const age = time - (2 - i) * 260;
      const t = Math.max(0, Math.min(1, age / 780));
      const x = 0;
      const y =
        t < 0.72 ? -92 * (1 - (t / 0.72) ** 2) : -8 * Math.sin(((t - 0.72) * Math.PI) / 0.28);
      ctx.save();
      ctx.globalAlpha = (1 - 0.6 * foreground) * ease(t / 0.18);
      ctx.translate(x, y);
      if (setAnchor) {
        const edge = this.points[i === 1 ? this.right : this.left];
        const wallCenter = edge.y - (ELEVATIONS[i] - THICKNESS / 2) * this.tilt;
        setAnchor(i, centerX + (x + edge.x) * zoom, centerY + (y + wallCenter) * zoom);
      }
      this.drawPlate(i, emphasis, 1, 1);
      ctx.restore();
      foreground += emphasis;
    }
    ctx.restore();
  };
}

export function createStackScene(ctx: CanvasRenderingContext2D) {
  return new StackScene(ctx).render;
}
