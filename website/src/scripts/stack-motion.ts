import { createStackScene, INTRO, type StackFrame } from './stack-scene';

class StackMotion {
  private readonly render;
  private readonly reduced = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly desktop = matchMedia('(min-width: 640px)');
  private readonly view: StackFrame = { width: 0, height: 0, time: 0 };
  private readonly weights: number[];
  private readonly anchors: HTMLElement[];
  private raf = 0;
  private last = 0;
  private active = -1;
  private hover = -1;
  private selected: number;
  private visible = false;

  constructor(
    private readonly stack: HTMLElement,
    private readonly canvas: HTMLCanvasElement,
    private readonly ctx: CanvasRenderingContext2D,
    private readonly layers: HTMLButtonElement[],
  ) {
    this.render = createStackScene(ctx);
    this.weights = layers.map(() => 0);
    this.anchors = Array.from(stack.querySelectorAll<HTMLElement>('[data-anchor]'));
    this.selected = layers.length - 1;
  }

  start() {
    this.listen();
    this.reset();
    this.stack.setAttribute('data-ready', '');
  }

  private setAnchor = (index: number, x: number, y: number) => {
    this.anchors[index].style.setProperty('--anchor-x', `${x}px`);
    this.anchors[index].style.setProperty('--anchor-y', `${y - this.view.height / 3}px`);
  };

  private updateWeights(index: number, dt: number, snap: boolean) {
    const blend = snap ? 1 : 1 - Math.exp(-dt / 145);
    let moving = this.view.time - dt < INTRO;
    for (let i = 0; i < this.weights.length; i++) {
      const delta = Number(i === index) - this.weights[i];
      if (Math.abs(delta) < 0.001) continue;
      this.weights[i] += delta * blend;
      moving = true;
    }
    return moving;
  }

  private setActive(index: number) {
    if (index === this.active) return;
    this.layers[this.active]?.setAttribute('aria-pressed', 'false');
    this.layers[index].setAttribute('aria-pressed', 'true');
    this.active = index;
  }

  private paint(dt = 0, snap = false) {
    const index = this.hover >= 0 ? this.hover : this.selected;
    this.setActive(index);
    const moving = this.updateWeights(index, dt, snap);
    if (this.view.time >= INTRO && !this.stack.hasAttribute('data-open'))
      this.stack.setAttribute('data-open', '');
    if (dt === 0 || moving)
      this.render(this.view, this.weights, this.desktop.matches ? this.setAnchor : undefined);
    return moving;
  }

  private schedule() {
    if (this.visible && !this.reduced.matches && !this.raf) {
      this.last = performance.now();
      this.raf = requestAnimationFrame(this.frame);
    }
  }

  private frame = (now: number) => {
    this.raf = 0;
    if (!this.visible || this.reduced.matches) return;
    const dt = Math.min(now - this.last, 50);
    this.view.time += dt;
    const moving = this.paint(dt);
    this.last = now;
    if (this.view.time < INTRO || moving) this.raf = requestAnimationFrame(this.frame);
  };

  private reset = () => {
    this.hover = -1;
    this.view.time = this.reduced.matches ? INTRO : 0;
    this.stack.toggleAttribute('data-open', this.view.time >= INTRO);
    this.paint(0, true);
    this.schedule();
  };

  private chooseLayer(index: number) {
    this.hover = -1;
    this.selected = index;
    this.paint(0, this.reduced.matches);
    this.schedule();
  }

  private listen() {
    this.layers.forEach((button, index) => {
      button.addEventListener('click', () => this.chooseLayer(index));
      button.addEventListener('pointerenter', (event) => {
        if (event.pointerType !== 'mouse' || this.view.time < INTRO || this.reduced.matches) return;
        this.hover = index;
        this.schedule();
      });
      button.addEventListener('pointerleave', () => {
        this.hover = -1;
        this.schedule();
      });
    });
    this.reduced.addEventListener('change', this.reset);
    new ResizeObserver(([entry]) => {
      ({ width: this.view.width, height: this.view.height } = entry.contentRect);
      const ratio = Math.min(devicePixelRatio, 2);
      this.canvas.width = Math.round(this.view.width * ratio);
      this.canvas.height = Math.round(this.view.height * ratio);
      this.ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      this.paint();
    }).observe(this.canvas);
    new IntersectionObserver(([entry]) => {
      this.visible = entry.isIntersecting;
      this.schedule();
    }).observe(this.canvas);
  }
}

function mountStack(stack: HTMLElement) {
  const canvas = stack.querySelector('canvas');
  const ctx = canvas?.getContext('2d');
  const layers = Array.from(stack.querySelectorAll<HTMLButtonElement>('[data-layer]'));
  if (!canvas || !ctx || !layers.length) return;
  new StackMotion(stack, canvas, ctx, layers).start();
}

export function mountStacks() {
  document.querySelectorAll<HTMLElement>('[data-contract-stack]').forEach(mountStack);
}
