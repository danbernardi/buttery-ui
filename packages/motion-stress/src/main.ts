import './stress.css';
import { renderLineChart, type Series } from './chart';
import { createInstrumentedScheduler, createRecorder, measureRefreshInterval } from './metrics';
import { LAYERS, createBaselineWorkload, createButteryWorkload, type Config, type Workload } from './workload';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const fmt = (n: number, d = 1) => (Number.isFinite(n) ? n.toFixed(d) : '–');

// Categorical slots in fixed order (reference palette, light mode). A series keeps its slot.
const SLOTS = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];

// ── Which code, on which machine ───────────────────────────────────────────

/** The code measured, as results name it: branch@sha, +dirty if motion's source had uncommitted changes. */
const BUILD_LABEL = `${__BUILD__.branch}@${__BUILD__.sha}${__BUILD__.dirty ? '+dirty' : ''}`;
$('build').textContent = `${__BUILD__.motionVersion} · ${BUILD_LABEL}`;

// Free text, kept between visits: numbers only compare on the same machine (and power source).
const machineInput = $<HTMLInputElement>('machine');
machineInput.value = localStorage.getItem('stress-machine') ?? '';
machineInput.addEventListener('input', () => localStorage.setItem('stress-machine', machineInput.value.trim()));

// ── Config & controls ──────────────────────────────────────────────────────

const MIN_COUNT = 10;
const MAX_COUNT = 20000;
const toCount = (v: number) => {
  const raw = MIN_COUNT * (MAX_COUNT / MIN_COUNT) ** (v / 100);
  const mag = 10 ** Math.max(0, Math.floor(Math.log10(raw)) - 1);
  return Math.round(raw / mag) * mag;
};
const toSlider = (count: number) => (100 * Math.log(count / MIN_COUNT)) / Math.log(MAX_COUNT / MIN_COUNT);

const config: Config = {
  engine: 'buttery',
  count: 1000,
  layers: 2,
  strategy: 'combined',
  output: 'transform',
  renderer: 'dom',
  motion: 'continuous',
  stormRate: 0.1,
  preset: 'smooth',
  willChange: false,
};

const countInput = $<HTMLInputElement>('count');
const layersInput = $<HTMLInputElement>('layers');
const selects = ['engine', 'renderer', 'strategy', 'output', 'motion', 'preset'] as const;

function syncControls() {
  countInput.value = String(toSlider(config.count));
  $('count-out').textContent = config.count.toLocaleString();
  layersInput.value = String(config.layers);
  $('layers-out').textContent = String(config.layers);
  for (const key of selects) $<HTMLSelectElement>(key).value = config[key];
  $<HTMLInputElement>('willChange').checked = config.willChange;
  $<HTMLInputElement>('stormRate').value = String(config.stormRate);
  $('storm-out').textContent = `${Math.round(config.stormRate * 100)}%`;
  $('storm-field').hidden = config.motion !== 'storm';
  const dom = config.renderer === 'dom';
  $<HTMLSelectElement>('strategy').disabled = !dom || config.engine === 'baseline';
  $<HTMLSelectElement>('output').disabled = !dom || config.strategy === 'perLayer';
  $<HTMLInputElement>('willChange').disabled = !dom;
  const effectNote: Record<string, string> = { stretch: 'Effect, 2 values', tilt: 'Effect', derive: 'custom derive()' };
  $('layer-list').innerHTML = LAYERS.map(
    (name, i) => `<li class="${i < config.layers ? 'on' : ''}">${name}${effectNote[name] ? ` <small>${effectNote[name]}</small>` : ' <small>Spring</small>'}</li>`,
  ).join('');
}

let applyTimer = 0;
const scheduleApply = () => {
  clearTimeout(applyTimer);
  applyTimer = window.setTimeout(apply, 150);
};

countInput.addEventListener('input', () => {
  config.count = toCount(Number(countInput.value));
  syncControls();
  scheduleApply();
});
layersInput.addEventListener('input', () => {
  config.layers = Number(layersInput.value);
  syncControls();
  scheduleApply();
});
for (const key of selects) {
  $<HTMLSelectElement>(key).addEventListener('change', (e) => {
    (config as unknown as Record<string, string>)[key] = (e.target as HTMLSelectElement).value;
    syncControls();
    apply();
  });
}
$<HTMLInputElement>('willChange').addEventListener('change', (e) => {
  config.willChange = (e.target as HTMLInputElement).checked;
  apply();
});
$<HTMLInputElement>('stormRate').addEventListener('input', (e) => {
  config.stormRate = Number((e.target as HTMLInputElement).value);
  syncControls();
});
const presets = $('count-presets');
for (const n of [100, 500, 1000, 2500, 5000, 10000, 20000]) {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = n >= 1000 ? `${n / 1000}k` : String(n);
  b.addEventListener('click', () => {
    config.count = n;
    syncControls();
    apply();
  });
  presets.append(b);
}

// ── Harness ────────────────────────────────────────────────────────────────

const stage = $('stage');
const canvas = $<HTMLCanvasElement>('canvas');
const ctx = canvas.getContext('2d')!;
const instrumented = createInstrumentedScheduler();
let refreshInterval = 1000 / 60;
const recorder = createRecorder(() => refreshInterval);
let workload: (Workload & { frame?: (now: number) => void }) | null = null;
let running = true;

function apply() {
  workload?.dispose();
  workload = null;
  canvas.hidden = config.renderer !== 'canvas';
  $('stage-note').hidden = config.renderer !== 'none';
  if (config.renderer === 'canvas') {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(stage.clientWidth * dpr);
    canvas.height = Math.round(stage.clientHeight * dpr);
  }
  workload = config.engine === 'buttery' ? createButteryWorkload(stage, config, instrumented.scheduler) : createBaselineWorkload(stage, config);
  instrumented.take();
  recorder.reset();
  // Refresh the readout now, so it never shows the previous workload's counts.
  updateHud();
}

let lastFrame = 0;
function tick(t: number) {
  const interval = lastFrame ? t - lastFrame : refreshInterval;
  lastFrame = t;
  let drive = 0;
  let paint = 0;
  let engine = 0;
  if (workload && running) {
    let t0 = performance.now();
    workload.drive(t0);
    drive = performance.now() - t0;
    if (workload.frame) {
      t0 = performance.now();
      workload.frame(t0);
      engine = performance.now() - t0;
    }
    if (config.renderer === 'canvas') {
      t0 = performance.now();
      workload.paint(ctx);
      paint = performance.now() - t0;
    }
  }
  // The library's frame callback runs before this one in each frame (it is requested first).
  engine += instrumented.take();
  recorder.push(t, { interval, engine, drive, paint });
  requestAnimationFrame(tick);
}

$('toggle').addEventListener('click', () => {
  running = !running;
  $('toggle').textContent = running ? 'Pause' : 'Resume';
});

// ── Live readout ───────────────────────────────────────────────────────────

function stat(label: string, value: string, unit = '', warn = false) {
  return `<div class="stat${warn ? ' warn' : ''}"><span>${label}</span><b>${value}</b><small>${unit}</small></div>`;
}
let movingNow = 0;
function updateHud() {
  if (!workload) return;
  movingNow = workload.moving();
  const s = recorder.summarize(1000);
  const budget = refreshInterval;
  $('hud').innerHTML = [
    stat('FPS', fmt(s.fps, 0), `/ ${fmt(1000 / refreshInterval, 0)}`, s.fps < (1000 / refreshInterval) * 0.9),
    stat('Frame p95', fmt(s.intervalP95, 1), 'ms', s.intervalP95 > budget * 1.5),
    stat('Dropped', fmt(s.droppedPct, 0), '%', s.droppedPct > 5),
    stat(config.engine === 'buttery' ? 'Library JS / frame' : 'Baseline JS / frame', fmt(s.engineAvg, 2), `ms (p95 ${fmt(s.engineP95, 1)})`, s.engineAvg > budget * 0.5),
    stat('Retarget JS / frame', fmt(s.driveAvg, 2), 'ms'),
    config.renderer === 'canvas' ? stat('Canvas paint / frame', fmt(s.paintAvg, 2), 'ms') : '',
    stat('Moving springs', movingNow.toLocaleString(), `/ ${workload.springCount.toLocaleString()}`),
    stat('Derived values', workload.derivedCount.toLocaleString()),
    stat('draw() subscriptions', workload.drawCount.toLocaleString()),
    recorder.loafSupported ? stat('Long frames / s', fmt(s.longFrames / Math.max(s.seconds, 0.001), 1), s.longFrames ? `render ${fmt(s.longRenderAvg, 1)}ms` : '') : '',
  ].join('');
}
setInterval(updateHud, 500);

// ── Sweep ──────────────────────────────────────────────────────────────────

interface Result {
  /** Which code was measured: branch@sha, +dirty if motion's source had uncommitted changes. */
  build: string;
  branch: string;
  sha: string;
  dirty: boolean;
  motionVersion: string;
  /** What the Machine field said: results only compare on the same machine. */
  machine: string;
  /** When it was measured, as an ISO date-time. */
  measuredAt: string;
  engine: string;
  renderer: string;
  strategy: string;
  output: string;
  motion: string;
  preset: string;
  willChange: boolean;
  count: number;
  layers: number;
  springs: number;
  derived: number;
  draws: number;
  movingAvg: number;
  fps: number;
  refreshHz: number;
  frameP50: number;
  frameP95: number;
  frameP99: number;
  droppedPct: number;
  engineMs: number;
  engineP95Ms: number;
  usPerMovingSpring: number;
  retargetMs: number;
  paintMs: number;
  longFramesPerSec: number;
  longFrameRenderMs: number;
  longFrameStyleLayoutMs: number;
}

const results: Result[] = JSON.parse(localStorage.getItem('stress-results') ?? '[]');

/**
 * A reference run committed to `baselines/`, drawn over live results as dashed lines. A file is
 * either what "Download as baseline" saves, or a bare array of results (what "Copy JSON" gives).
 */
interface Baseline {
  name: string;
  machine: string;
  results: Result[];
}
interface BaselineFile {
  name?: string;
  machine?: string;
  createdAt?: string;
  notes?: string;
  results: Partial<Result>[];
}

/** Fills in the build fields a result from an older page or the scratchpad doesn't have. */
const normalize = (r: Partial<Result>, fallbackBuild: string, machine = ''): Result =>
  ({
    branch: '',
    sha: '',
    dirty: false,
    motionVersion: '',
    measuredAt: '',
    ...r,
    build: r.build || fallbackBuild,
    machine: r.machine || machine,
  }) as Result;

function toBaseline(fileName: string, data: BaselineFile | Partial<Result>[]): Baseline {
  const file = Array.isArray(data) ? { results: data } : data;
  const name = file.name || fileName;
  return { name, machine: file.machine ?? '', results: file.results.map((r) => normalize(r, name, file.machine)) };
}

const baselines: Baseline[] = Object.entries(
  import.meta.glob<BaselineFile | Partial<Result>[]>('../baselines/*.json', { eager: true, import: 'default' }),
)
  .map(([path, data]) => toBaseline(path.split('/').pop()!.replace(/\.json$/, ''), data))
  .sort((a, b) => a.name.localeCompare(b.name));
const shownBaselines = new Set<string>(
  (JSON.parse(localStorage.getItem('stress-baselines-shown') ?? '[]') as string[]).filter((n) => baselines.some((b) => b.name === n)),
);

/** Every result on the charts: live ones, then those of each baseline shown. */
const rows = () => [
  ...results.map((r) => ({ r, baseline: undefined as Baseline | undefined })),
  ...baselines.filter((b) => shownBaselines.has(b.name)).flatMap((b) => b.results.map((r) => ({ r, baseline: b }))),
];

function renderBaselineControl() {
  const host = $('baselines');
  if (!baselines.length) {
    host.innerHTML = '<span class="none">None committed yet: see the README.</span>';
    return;
  }
  host.innerHTML = '';
  for (const b of baselines) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = b.name;
    button.title = `${b.results.length} results${b.machine ? ` · ${b.machine}` : ''}`;
    button.setAttribute('aria-pressed', String(shownBaselines.has(b.name)));
    button.addEventListener('click', () => {
      if (!shownBaselines.delete(b.name)) shownBaselines.add(b.name);
      localStorage.setItem('stress-baselines-shown', JSON.stringify([...shownBaselines]));
      renderBaselineControl();
      renderResults();
    });
    host.append(button);
  }
}
const seriesSlots = new Map<string, number>();
let xAxis: 'count' | 'layers' = 'count';
let stopRequested = false;
let sweeping = false;

const parseList = (s: string) =>
  s
    .split(/[,\s]+/)
    .map(Number)
    .filter((n) => Number.isFinite(n) && n > 0);

async function measureOne(overrides: Partial<Config>, warmupMs: number, measureMs: number): Promise<Result> {
  Object.assign(config, overrides);
  syncControls();
  apply();
  await sleep(warmupMs);
  recorder.reset();
  const moving: number[] = [];
  const sampler = setInterval(() => workload && moving.push(workload.moving()), 250);
  await sleep(measureMs);
  clearInterval(sampler);
  const s = recorder.summarize();
  const w = workload!;
  const movingAvg = moving.length ? moving.reduce((a, b) => a + b, 0) / moving.length : 0;
  return {
    build: BUILD_LABEL,
    branch: __BUILD__.branch,
    sha: __BUILD__.sha,
    dirty: __BUILD__.dirty,
    motionVersion: __BUILD__.motionVersion,
    machine: machineInput.value.trim(),
    measuredAt: new Date().toISOString(),
    engine: config.engine,
    renderer: config.renderer,
    strategy: config.renderer === 'dom' && config.engine === 'buttery' ? config.strategy : '–',
    output: config.renderer === 'dom' ? (config.strategy === 'perLayer' ? 'vars' : config.output) : '–',
    motion: config.motion === 'storm' ? `storm ${Math.round(config.stormRate * 100)}%` : config.motion,
    preset: config.preset,
    willChange: config.willChange,
    count: config.count,
    layers: config.layers,
    springs: w.springCount,
    derived: w.derivedCount,
    draws: w.drawCount,
    movingAvg,
    fps: s.fps,
    refreshHz: 1000 / refreshInterval,
    frameP50: s.intervalP50,
    frameP95: s.intervalP95,
    frameP99: s.intervalP99,
    droppedPct: s.droppedPct,
    engineMs: s.engineAvg,
    engineP95Ms: s.engineP95,
    usPerMovingSpring: movingAvg ? (s.engineAvg * 1000) / movingAvg : 0,
    retargetMs: s.driveAvg,
    paintMs: s.paintAvg,
    longFramesPerSec: s.longFrames / Math.max(s.seconds, 0.001),
    longFrameRenderMs: s.longRenderAvg,
    longFrameStyleLayoutMs: s.longStyleLayoutAvg,
  };
}

export interface SweepOptions {
  counts: number[];
  layers: number[];
  warmup: number; // seconds
  measure: number; // seconds
  /** Skip larger counts for a layer value once FPS falls below this. */
  floorFps?: number;
}

async function runSweep(opts: SweepOptions) {
  if (sweeping) return;
  sweeping = true;
  stopRequested = false;
  const wasRunning = running;
  running = true;
  $<HTMLButtonElement>('sweep-run').disabled = true;
  $('sweep-stop').hidden = false;
  const counts = [...opts.counts].sort((a, b) => a - b);
  const total = counts.length * opts.layers.length;
  let done = 0;
  const floor = opts.floorFps ?? 8;
  try {
    for (const layers of opts.layers) {
      let collapsed = false;
      for (const count of counts) {
        if (stopRequested) return;
        done++;
        if (collapsed) {
          $('sweep-progress').textContent = `${done}/${total}: skipped ${count.toLocaleString()} × ${layers} (already under ${floor} fps)`;
          continue;
        }
        $('sweep-progress').textContent = `${done}/${total}: ${count.toLocaleString()} elements × ${layers} layers…`;
        const r = await measureOne({ count, layers }, opts.warmup * 1000, opts.measure * 1000);
        results.push(r);
        persist();
        renderResults();
        if (r.fps < floor) collapsed = true;
      }
    }
    $('sweep-progress').textContent = `Done: ${results.length} results.`;
  } finally {
    sweeping = false;
    running = wasRunning;
    $<HTMLButtonElement>('sweep-run').disabled = false;
    $('sweep-stop').hidden = true;
    if (stopRequested) $('sweep-progress').textContent = 'Stopped.';
  }
}

$('sweep-run').addEventListener('click', () =>
  void runSweep({
    counts: parseList($<HTMLInputElement>('sweep-counts').value),
    layers: parseList($<HTMLInputElement>('sweep-layers').value).filter((n) => n <= 8),
    warmup: Number($<HTMLInputElement>('sweep-warmup').value),
    measure: Number($<HTMLInputElement>('sweep-measure').value),
  }),
);
$('sweep-stop').addEventListener('click', () => (stopRequested = true));

// ── Results: table, charts, export ─────────────────────────────────────────

const persist = () => localStorage.setItem('stress-results', JSON.stringify(results));

/** A configuration's name: what was measured, in words. A series is one configuration. */
function variantOf(r: Result, extras: (keyof Result)[]) {
  let name: string;
  if (r.engine === 'baseline') name = r.renderer === 'dom' ? `Baseline · DOM, ${r.output === 'vars' ? 'CSS vars' : 'transform'}` : `Baseline · ${r.renderer}`;
  else if (r.renderer === 'none') name = 'Library · no renderer';
  else if (r.renderer === 'canvas') name = 'Library · canvas';
  else name = `Library · DOM, ${r.strategy === 'perLayer' ? 'draw() per layer' : 'one draw()'}, ${r.output === 'vars' ? 'CSS vars' : 'transform'}`;
  // Settings that only sometimes vary are named only when they do.
  for (const k of extras) name += ` · ${k === 'willChange' ? (r[k] ? 'will-change' : 'no will-change') : String(r[k])}`;
  return name;
}

/** The slice shown: a layer count when x is elements, an element count when x is layers. */
let slice: number | undefined;

function sliceValues() {
  return [...new Set(rows().map(({ r }) => (xAxis === 'count' ? r.layers : r.count)))].sort((a, b) => a - b);
}

function buildSeries(metric: (r: Result) => number): Series[] {
  const all = rows();
  const extraKeys: (keyof Result)[] = ['motion', 'preset', 'willChange'];
  const extras = extraKeys.filter((k) => new Set(all.map(({ r }) => r[k])).size > 1);
  // Live results from more than one build are told apart by build; a baseline always is, by its name.
  const liveBuilds = new Set(results.map((r) => r.build)).size > 1;
  const groups = new Map<string, { slot: string; dashed: boolean; points: { x: number; y: number }[] }>();
  for (const { r, baseline } of all) {
    if ((xAxis === 'count' ? r.layers : r.count) !== slice) continue;
    const variant = variantOf(r, extras);
    // The color follows the configuration, so a baseline shares the color of the live series it compares with.
    const slot = !baseline && liveBuilds ? `${variant} · ${r.build}` : variant;
    const key = baseline ? `${variant} · ${baseline.name}` : slot;
    const x = xAxis === 'count' ? r.count : r.layers;
    const group = groups.get(key) ?? { slot, dashed: !!baseline, points: [] };
    // A repeated measurement replaces the earlier one at the same x.
    group.points = group.points.filter((p) => p.x !== x);
    group.points.push({ x, y: metric(r) });
    groups.set(key, group);
  }
  // A configuration keeps its color slot for good, whatever the slice or filter: color follows the entity.
  for (const { slot } of groups.values()) if (!seriesSlots.has(slot) && seriesSlots.size < SLOTS.length) seriesSlots.set(slot, seriesSlots.size);
  return [...groups.entries()]
    .filter(([, g]) => seriesSlots.has(g.slot))
    .sort(([ka, a], [kb, b]) => seriesSlots.get(a.slot)! - seriesSlots.get(b.slot)! || Number(a.dashed) - Number(b.dashed) || ka.localeCompare(kb))
    .map(([key, g]) => ({ key, label: key, color: SLOTS[seriesSlots.get(g.slot)!], dashed: g.dashed, points: g.points }));
}

function renderSliceControl() {
  const values = sliceValues();
  if (slice === undefined || !values.includes(slice)) slice = values[0];
  const host = $('slice');
  $('slice-label').textContent = xAxis === 'count' ? 'Layers per element' : 'Elements';
  host.innerHTML = values
    .map((v) => `<button type="button" data-value="${v}" aria-pressed="${v === slice}">${xAxis === 'count' ? v : v.toLocaleString()}</button>`)
    .join('');
  for (const b of host.querySelectorAll<HTMLButtonElement>('button')) {
    b.addEventListener('click', () => {
      slice = Number(b.dataset.value);
      renderResults();
    });
  }
}

function renderResults() {
  renderSliceControl();
  const sliceText = xAxis === 'count' ? `${slice} layer${slice === 1 ? '' : 's'} per element` : `${slice?.toLocaleString()} elements`;
  const xLabel = (xAxis === 'count' ? 'Animating elements (log scale)' : 'Layers per element') + ` · at ${sliceText}`;
  const formatX = xAxis === 'count' ? (x: number) => (x >= 1000 ? `${x / 1000}k` : String(x)) : (x: number) => String(x);
  const logX = xAxis === 'count';
  const hz = 1000 / refreshInterval;
  renderLineChart($('chart-fps'), {
    title: 'Frames per second',
    xLabel,
    logX,
    formatX,
    formatY: (y) => fmt(y, 0),
    series: buildSeries((r) => r.fps),
    reference: { y: hz, label: `display ${fmt(hz, 0)} Hz` },
  });
  renderLineChart($('chart-engine'), {
    title: 'Animation JS per frame (ms): library or baseline',
    xLabel,
    logX,
    formatX,
    formatY: (y) => fmt(y, y < 10 ? 1 : 0),
    series: buildSeries((r) => r.engineMs),
    reference: { y: refreshInterval, label: `frame budget ${fmt(refreshInterval, 1)}ms` },
  });
  renderLineChart($('chart-per-spring'), {
    title: 'JS per moving Spring per frame (µs): flat = linear scaling',
    xLabel,
    logX,
    formatX,
    formatY: (y) => fmt(y, 2),
    series: buildSeries((r) => r.usPerMovingSpring),
  });
  renderLineChart($('chart-dropped'), {
    title: 'Dropped frames (%)',
    xLabel,
    logX,
    formatX,
    formatY: (y) => fmt(y, 0),
    series: buildSeries((r) => r.droppedPct),
  });

  const cols: [string, (r: Result) => string, (r: Result) => boolean][] = [
    ['build', (r) => r.build, () => false],
    ['machine', (r) => r.machine || '–', () => false],
    ['engine', (r) => r.engine, () => false],
    ['renderer', (r) => r.renderer, () => false],
    ['draw()', (r) => r.strategy, () => false],
    ['output', (r) => r.output, () => false],
    ['motion', (r) => r.motion, () => false],
    ['elements', (r) => r.count.toLocaleString(), () => false],
    ['layers', (r) => String(r.layers), () => false],
    ['springs', (r) => r.springs.toLocaleString(), () => false],
    ['derived', (r) => r.derived.toLocaleString(), () => false],
    ['moving avg', (r) => Math.round(r.movingAvg).toLocaleString(), () => false],
    ['fps', (r) => fmt(r.fps, 0), (r) => r.fps < r.refreshHz * 0.9],
    ['frame p95 ms', (r) => fmt(r.frameP95, 1), (r) => r.frameP95 > (1000 / r.refreshHz) * 1.5],
    ['dropped %', (r) => fmt(r.droppedPct, 0), (r) => r.droppedPct > 5],
    ['anim JS ms', (r) => fmt(r.engineMs, 2), (r) => r.engineMs > 1000 / r.refreshHz / 2],
    ['anim p95 ms', (r) => fmt(r.engineP95Ms, 2), () => false],
    ['µs / moving spring', (r) => fmt(r.usPerMovingSpring, 2), () => false],
    ['retarget ms', (r) => fmt(r.retargetMs, 2), () => false],
    ['long frames/s', (r) => fmt(r.longFramesPerSec, 1), () => false],
    ['long-frame render ms', (r) => (r.longFramesPerSec ? fmt(r.longFrameRenderMs, 1) : '–'), () => false],
  ];
  $('results').innerHTML =
    `<thead><tr>${cols.map(([h]) => `<th>${h}</th>`).join('')}</tr></thead>` +
    `<tbody>${results.map((r) => `<tr>${cols.map(([, f, bad]) => `<td class="${bad(r) ? 'bad' : ''}">${f(r)}</td>`).join('')}</tr>`).join('')}</tbody>`;
}

for (const b of document.querySelectorAll<HTMLButtonElement>('#x-axis button')) {
  b.addEventListener('click', () => {
    xAxis = b.dataset.value as 'count' | 'layers';
    // Default slice: the middle-ish value, so the first view is a meaningful one.
    const values = sliceValues();
    slice = values[Math.floor((values.length - 1) / 2)];
    for (const other of document.querySelectorAll('#x-axis button')) other.setAttribute('aria-pressed', String(other === b));
    renderResults();
  });
}
$('clear').addEventListener('click', () => {
  results.length = 0;
  seriesSlots.clear();
  persist();
  renderResults();
});
$('copy-json').addEventListener('click', async () => {
  await navigator.clipboard.writeText(JSON.stringify(results, null, 2));
  $('copy-json').textContent = 'Copied';
  setTimeout(() => ($('copy-json').textContent = 'Copy JSON'), 1200);
});
$('export-csv').addEventListener('click', () => {
  if (!results.length) return;
  const keys = Object.keys(results[0]) as (keyof Result)[];
  // Quoted where needed: a machine name such as "M4 Pro, battery" has a comma.
  const cell = (v: unknown) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  const csv = [keys.join(','), ...results.map((r) => keys.map((k) => cell(r[k])).join(','))].join('\n');
  download('buttery-motion-stress.csv', 'text/csv', csv);
});
const download = (name: string, type: string, text: string) => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
};

/** The live results as a baseline file, ready to commit to `baselines/`. */
function exportBaseline(name = `${__BUILD__.motionVersion}-${__BUILD__.sha}`): BaselineFile {
  return { name, machine: machineInput.value.trim(), createdAt: new Date().toISOString(), results };
}
$('export-baseline').addEventListener('click', () => {
  if (!results.length) return;
  const file = exportBaseline();
  download(`${file.name}.json`, 'application/json', JSON.stringify(file, null, 2) + '\n');
});
// Adds the results of a file (a baseline, or a bare array from Copy JSON) to the live ones.
$<HTMLInputElement>('import-json').addEventListener('change', async (e) => {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  try {
    const imported = toBaseline(file.name.replace(/\.json$/, ''), JSON.parse(await file.text()));
    results.push(...imported.results);
    persist();
    renderResults();
    $('sweep-progress').textContent = `Imported ${imported.results.length} results from ${file.name}.`;
  } catch (error) {
    $('sweep-progress').textContent = `Couldn't import ${file.name}: ${(error as Error).message}`;
  }
});
new ResizeObserver(() => renderResults()).observe($('chart-fps'));

// ── Start ──────────────────────────────────────────────────────────────────

/** For driving sweeps from the console or automation: window.stress.runSweep({...}). */
Object.assign(window, {
  stress: { runSweep, results, baselines, exportBaseline, config, apply, summarize: (ms?: number) => recorder.summarize(ms) },
});

(async () => {
  syncControls();
  refreshInterval = await measureRefreshInterval();
  renderBaselineControl();
  const env = `${fmt(1000 / refreshInterval, 0)} Hz display · DPR ${window.devicePixelRatio} · ${import.meta.env.DEV ? 'dev server' : 'production build'}`;
  $('env').textContent = env + (recorder.loafSupported ? ' · long-animation-frame ✓' : '');
  apply();
  requestAnimationFrame(tick);
  renderResults();
})();

