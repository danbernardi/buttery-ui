import {
  derive,
  draw,
  spring,
  stretch,
  tilt,
  type Derived,
  type Dispose,
  type PresetName,
  type Scheduler,
  type Source,
  type Spring,
  type Stretch,
} from '@buttery-ui/motion';

/**
 * Layers stack in this order: the first five are Springs, the last three are Derived values
 * (two Effects and a custom derive) computed from those Springs' velocity.
 */
export const LAYERS = ['x', 'y', 'scale', 'rotate', 'opacity', 'stretch', 'tilt', 'derive'] as const;
const SPRING_KEYS = ['x', 'y', 'scale', 'rotate', 'opacity'] as const;
type SpringKey = (typeof SPRING_KEYS)[number];

export type Engine = 'buttery' | 'baseline';
export type Strategy = 'combined' | 'perLayer';
export type Output = 'transform' | 'vars';
export type Renderer = 'dom' | 'canvas' | 'none';
export type MotionPattern = 'continuous' | 'storm' | 'waves';

export interface Config {
  engine: Engine;
  count: number;
  layers: number; // 1..8
  strategy: Strategy; // buttery + DOM only
  output: Output; // perLayer always uses CSS variables
  renderer: Renderer;
  motion: MotionPattern;
  stormRate: number; // fraction of elements retargeted per frame in 'storm'
  preset: PresetName;
  willChange: boolean;
}

export interface Workload {
  /** Springs (or baseline tweens) driven per frame when everything moves. */
  readonly springCount: number;
  /** Derived values (Effects and derive) layered on top. */
  readonly derivedCount: number;
  /** draw() subscriptions (or baseline writers). */
  readonly drawCount: number;
  /** Retargets for this frame: the motion pattern. Returns how many elements were retargeted. */
  drive(now: number): number;
  /** Canvas renderer only: paints every element. */
  paint(ctx: CanvasRenderingContext2D): void;
  /** How many Springs are currently away from Rest (sampled, not per frame). */
  moving(): number;
  dispose(): void;
}

const SIZE = 10;
const WAVE_MS = 1500;
const rand = (min: number, max: number) => min + Math.random() * (max - min);
const COLORS = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];

interface Bounds {
  width: number;
  height: number;
}

const randomTarget = (key: SpringKey, b: Bounds) => {
  switch (key) {
    case 'x':
      return rand(0, b.width - SIZE);
    case 'y':
      return rand(0, b.height - SIZE);
    case 'scale':
      return rand(0.5, 1.8);
    case 'rotate':
      return rand(-180, 180);
    case 'opacity':
      return rand(0.25, 1);
  }
};
const restValue = (key: SpringKey, b: Bounds) => (key === 'x' || key === 'y' ? randomTarget(key, b) : key === 'opacity' ? 1 : key === 'scale' ? 1 : 0);

/** One element's values in the shape every renderer reads. */
interface Frame {
  x: number;
  y: number;
  scale: number;
  rotate: number;
  opacity: number;
  along: number;
  across: number;
  tilt: number;
  speed: number;
}

const transformOf = (f: Frame) => {
  const boost = 1 + f.speed * 0.3;
  return `translate(${f.x}px, ${f.y}px) rotate(${f.rotate + f.tilt}deg) scale(${f.scale * f.along * boost}, ${f.scale * f.across * boost})`;
};

function makeElements(stage: HTMLElement, config: Config): HTMLElement[] {
  const fragment = document.createDocumentFragment();
  const els: HTMLElement[] = [];
  const vars = config.strategy === 'perLayer' || config.output === 'vars';
  for (let i = 0; i < config.count; i++) {
    const el = document.createElement('div');
    el.className = `dot${vars ? ' vars' : ''}${config.willChange ? ' wc' : ''}`;
    el.style.background = COLORS[i % COLORS.length];
    fragment.append(el);
    els.push(el);
  }
  stage.append(fragment);
  return els;
}

/** A pattern-driven retarget schedule shared by both engines. */
function createDriver(count: number, config: Config, retarget: (i: number) => void) {
  const next = new Float64Array(count);
  const start = performance.now();
  for (let i = 0; i < count; i++) next[i] = start + rand(0, 900);
  let nextWave = start;
  return (now: number) => {
    let n = 0;
    if (config.motion === 'continuous') {
      for (let i = 0; i < count; i++) {
        if (now >= next[i]) {
          retarget(i);
          next[i] = now + rand(400, 1200);
          n++;
        }
      }
    } else if (config.motion === 'storm') {
      // Interrupt storm: a share of elements gets a new Target every frame, mostly mid-flight.
      n = Math.max(1, Math.round(count * config.stormRate));
      for (let k = 0; k < n; k++) retarget((Math.random() * count) | 0);
    } else if (now >= nextWave) {
      for (let i = 0; i < count; i++) retarget(i);
      nextWave = now + WAVE_MS;
      n = count;
    }
    return n;
  };
}

// ── @buttery-ui/motion ─────────────────────────────────────────────────────

interface Item {
  springs: Partial<Record<SpringKey, Spring>>;
  y0: number;
  stretch?: Stretch;
  tilt?: Derived;
  speed?: Derived;
}

export function createButteryWorkload(stage: HTMLElement, config: Config, scheduler: Scheduler): Workload {
  const bounds: Bounds = { width: stage.clientWidth, height: stage.clientHeight };
  const layerNames = LAYERS.slice(0, config.layers);
  const springKeys = SPRING_KEYS.filter((k) => layerNames.includes(k));
  const els = config.renderer === 'dom' ? makeElements(stage, config) : [];
  const stops: Dispose[] = [];

  const items: Item[] = [];
  for (let i = 0; i < config.count; i++) {
    const springs: Item['springs'] = {};
    for (const key of springKeys) springs[key] = spring(restValue(key, bounds), config.preset, { scheduler, reducedMotion: 'keep' });
    const item: Item = { springs, y0: rand(0, bounds.height - SIZE) };
    const x = springs.x!;
    if (layerNames.includes('stretch')) item.stretch = stretch(x, { max: 0.35, speed: 1500 });
    if (layerNames.includes('tilt')) item.tilt = tilt(x, { max: 25, speed: 1200 });
    if (layerNames.includes('derive')) {
      const y = springs.y ?? x;
      item.speed = derive({ x, y }, ({ x, y }) => Math.min(Math.hypot(x.velocity, y.velocity) / 2500, 1));
    }
    items.push(item);
  }

  /** Every source of an item, by short name: what draw() subscribes to. */
  const sourcesOf = (item: Item) => {
    const s: Record<string, Source> = {};
    for (const key of springKeys) s[key] = item.springs[key]!;
    if (item.stretch) {
      s.along = item.stretch.along;
      s.across = item.stretch.across;
    }
    if (item.tilt) s.tilt = item.tilt;
    if (item.speed) s.speed = item.speed;
    return s;
  };

  let drawCount = 0;
  if (config.renderer === 'dom') {
    items.forEach((item, i) => {
      const el = els[i];
      const sources = sourcesOf(item);
      const vars = config.strategy === 'perLayer' || config.output === 'vars';
      if (vars && !item.springs.y) el.style.setProperty('--y', String(item.y0));
      if (config.strategy === 'combined') {
        drawCount++;
        stops.push(
          draw(el, sources, (s) => {
            const f: Frame = {
              x: s.x.value,
              y: s.y ? s.y.value : item.y0,
              scale: s.scale ? s.scale.value : 1,
              rotate: s.rotate ? s.rotate.value : 0,
              opacity: s.opacity ? s.opacity.value : 1,
              along: s.along ? s.along.value : 1,
              across: s.across ? s.across.value : 1,
              tilt: s.tilt ? s.tilt.value : 0,
              speed: s.speed ? s.speed.value : 0,
            };
            if (config.output === 'transform') return { transform: transformOf(f), opacity: s.opacity ? f.opacity : undefined };
            return {
              '--x': f.x,
              '--y': f.y,
              '--s': s.scale ? f.scale : undefined,
              '--r': s.rotate ? f.rotate : undefined,
              '--o': s.opacity ? f.opacity : undefined,
              '--sa': s.along ? f.along : undefined,
              '--sc': s.across ? f.across : undefined,
              '--t': s.tilt ? f.tilt : undefined,
              '--d': s.speed ? f.speed : undefined,
            };
          }),
        );
      } else {
        // One draw() per layer, each writing its own CSS variable on the same element.
        const VAR: Record<string, string> = { x: '--x', y: '--y', scale: '--s', rotate: '--r', opacity: '--o', tilt: '--t', speed: '--d' };
        for (const [key, source] of Object.entries(sources)) {
          if (key === 'across') continue; // drawn with along: one Effect, one layer
          drawCount++;
          if (key === 'along') {
            stops.push(draw(el, { a: source, c: sources.across }, ({ a, c }) => ({ '--sa': a.value, '--sc': c.value })));
          } else {
            const name = VAR[key];
            stops.push(draw(el, { v: source }, ({ v }) => ({ [name]: v.value })));
          }
        }
      }
    });
  }

  const retarget = (i: number) => {
    const { springs } = items[i];
    for (const key of springKeys) void springs[key]!.setTarget(randomTarget(key, bounds));
  };
  const drive = createDriver(config.count, config, retarget);

  const springCount = config.count * springKeys.length;
  const derivedCount = config.count * ((layerNames.includes('stretch') ? 2 : 0) + (layerNames.includes('tilt') ? 1 : 0) + (layerNames.includes('derive') ? 1 : 0));

  return {
    springCount,
    derivedCount,
    drawCount,
    drive,
    paint(ctx) {
      paintAll(ctx, bounds, config.count, (i) => {
        const item = items[i];
        const s = item.springs;
        return {
          x: s.x!.value,
          y: s.y ? s.y.value : item.y0,
          scale: s.scale ? s.scale.value : 1,
          rotate: s.rotate ? s.rotate.value : 0,
          opacity: s.opacity ? s.opacity.value : 1,
          along: item.stretch ? item.stretch.along.value : 1,
          across: item.stretch ? item.stretch.across.value : 1,
          tilt: item.tilt ? item.tilt.value : 0,
          speed: item.speed ? item.speed.value : 0,
        };
      });
    },
    moving() {
      let n = 0;
      for (const { springs } of items) for (const key of springKeys) if (springs[key]!.velocity !== 0) n++;
      return n;
    },
    dispose() {
      for (const stop of stops) stop();
      for (const item of items) {
        item.stretch?.dispose();
        item.tilt?.dispose();
        item.speed?.dispose();
        // A Jump to where it is brings each Spring to Rest, so it leaves the frame loop.
        for (const key of springKeys) item.springs[key]!.jump(item.springs[key]!.value);
      }
      for (const el of els) el.remove();
    },
  };
}

// ── Baseline: the least a hand-written tween can do ────────────────────────

const DURATION = 700;
const easeOut = (t: number) => 1 - (1 - t) ** 3;
const easeOutSlope = (t: number) => 3 * (1 - t) ** 2;

/**
 * A minimal tween per value: from, to, start time, a fixed-duration ease. No interruption
 * physics (a retarget restarts from the current value), no Rest detection, no subscriptions.
 * It makes the same DOM writes, so the gap between it and the library is the library's cost.
 */
export function createBaselineWorkload(stage: HTMLElement, config: Config): Workload & { frame(now: number): void } {
  const bounds: Bounds = { width: stage.clientWidth, height: stage.clientHeight };
  const layerNames = LAYERS.slice(0, config.layers);
  const springKeys = SPRING_KEYS.filter((k) => layerNames.includes(k));
  const keyCount = springKeys.length;
  const n = config.count;
  const els = config.renderer === 'dom' ? makeElements(stage, config) : [];
  const vars = config.strategy === 'perLayer' || config.output === 'vars';
  // Struct-of-arrays: from, to, start per value.
  const from = new Float64Array(n * keyCount);
  const to = new Float64Array(n * keyCount);
  const start = new Float64Array(n * keyCount).fill(-Infinity);
  const value = new Float64Array(n * keyCount);
  const velocity = new Float64Array(n * keyCount);
  const done = new Uint8Array(n).fill(1);
  const y0 = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    y0[i] = rand(0, bounds.height - SIZE);
    springKeys.forEach((key, k) => (from[i * keyCount + k] = to[i * keyCount + k] = value[i * keyCount + k] = restValue(key, bounds)));
    if (vars && !springKeys.includes('y')) els[i]?.style.setProperty('--y', String(y0[i]));
  }
  const has = (name: string) => layerNames.includes(name as (typeof LAYERS)[number]);
  const idx = (key: SpringKey) => springKeys.indexOf(key);
  const ix = idx('x');
  const iy = idx('y');
  const isc = idx('scale');
  const ir = idx('rotate');
  const io = idx('opacity');

  const frameOf = (i: number): Frame => {
    const b = i * keyCount;
    const vx = velocity[b + ix];
    const vy = iy >= 0 ? velocity[b + iy] : 0;
    // The same Effects, computed from velocity, as cheaply as possible.
    const st = has('stretch') ? Math.tanh(Math.abs(vx) / 1500) * 0.35 : 0;
    return {
      x: value[b + ix],
      y: iy >= 0 ? value[b + iy] : y0[i],
      scale: isc >= 0 ? value[b + isc] : 1,
      rotate: ir >= 0 ? value[b + ir] : 0,
      opacity: io >= 0 ? value[b + io] : 1,
      along: 1 + st,
      across: 1 / (1 + st),
      tilt: has('tilt') ? Math.tanh(vx / 1200) * 25 : 0,
      speed: has('derive') ? Math.min(Math.hypot(vx, vy) / 2500, 1) : 0,
    };
  };

  const retarget = (i: number) => {
    const now = performance.now();
    for (let k = 0; k < keyCount; k++) {
      const j = i * keyCount + k;
      from[j] = value[j];
      to[j] = randomTarget(springKeys[k], bounds);
      start[j] = now;
    }
    done[i] = 0;
  };
  const drive = createDriver(n, config, retarget);

  return {
    springCount: n * keyCount,
    derivedCount: n * ((has('stretch') ? 2 : 0) + (has('tilt') ? 1 : 0) + (has('derive') ? 1 : 0)),
    drawCount: config.renderer === 'dom' ? n : 0,
    drive,
    /** Advances every tween and writes the moving elements: the baseline's whole frame. */
    frame(now: number) {
      for (let i = 0; i < n; i++) {
        if (done[i]) continue;
        let finished = true;
        for (let k = 0; k < keyCount; k++) {
          const j = i * keyCount + k;
          const t = Math.min(1, (now - start[j]) / DURATION);
          if (t < 1) finished = false;
          value[j] = from[j] + (to[j] - from[j]) * easeOut(t);
          velocity[j] = t < 1 ? ((to[j] - from[j]) * easeOutSlope(t) * 1000) / DURATION : 0;
        }
        if (finished) done[i] = 1;
        const el = els[i];
        if (!el) continue;
        const f = frameOf(i);
        if (!vars) {
          el.style.transform = transformOf(f);
          if (io >= 0) el.style.opacity = String(f.opacity);
        } else {
          const s = el.style;
          s.setProperty('--x', String(f.x));
          s.setProperty('--y', String(f.y));
          if (isc >= 0) s.setProperty('--s', String(f.scale));
          if (ir >= 0) s.setProperty('--r', String(f.rotate));
          if (io >= 0) s.setProperty('--o', String(f.opacity));
          if (has('stretch')) {
            s.setProperty('--sa', String(f.along));
            s.setProperty('--sc', String(f.across));
          }
          if (has('tilt')) s.setProperty('--t', String(f.tilt));
          if (has('derive')) s.setProperty('--d', String(f.speed));
        }
      }
    },
    paint(ctx) {
      paintAll(ctx, bounds, n, frameOf);
    },
    moving() {
      let m = 0;
      for (let j = 0; j < velocity.length; j++) if (velocity[j] !== 0) m++;
      return m;
    },
    dispose() {
      for (const el of els) el.remove();
    },
  };
}

// ── Canvas ─────────────────────────────────────────────────────────────────

function paintAll(ctx: CanvasRenderingContext2D, b: Bounds, count: number, frameOf: (i: number) => Frame) {
  const dpr = ctx.canvas.width / b.width;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  for (let i = 0; i < count; i++) {
    const f = frameOf(i);
    const boost = 1 + f.speed * 0.3;
    const rad = ((f.rotate + f.tilt) * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const sx = f.scale * f.along * boost;
    const sy = f.scale * f.across * boost;
    // translate · rotate · scale, about the element's centre as the DOM's transform-origin is.
    const cx = f.x + SIZE / 2;
    const cy = f.y + SIZE / 2;
    ctx.setTransform(dpr * cos * sx, dpr * sin * sx, -dpr * sin * sy, dpr * cos * sy, dpr * cx, dpr * cy);
    ctx.globalAlpha = f.opacity;
    ctx.fillStyle = COLORS[i % COLORS.length];
    ctx.fillRect(-SIZE / 2, -SIZE / 2, SIZE, SIZE);
  }
  ctx.globalAlpha = 1;
}
