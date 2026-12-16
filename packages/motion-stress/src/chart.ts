/** A small SVG line chart: one y-axis, thin lines, markers, legend, direct labels and a hover crosshair. */

export interface Series {
  key: string;
  label: string;
  color: string;
  /** A committed baseline: drawn dashed with hollow markers, in the color of the same configuration. */
  dashed?: boolean;
  points: { x: number; y: number }[];
}

export interface ChartOptions {
  title: string;
  xLabel: string;
  series: Series[];
  logX: boolean;
  formatY: (y: number) => string;
  formatX: (x: number) => string;
  reference?: { y: number; label: string };
  yMin?: number;
}

const NS = 'http://www.w3.org/2000/svg';
/** A legend or tooltip swatch: solid for a live series, outlined for a baseline. */
const swatch = (s: Series) => `<i class="${s.dashed ? 'dashed' : ''}" style="--c:${s.color}"></i>`;
const el = <K extends keyof SVGElementTagNameMap>(name: K, attrs: Record<string, string | number> = {}) => {
  const node = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
};

function niceTicks(max: number, count = 5) {
  if (max <= 0) return [0, 1];
  const raw = max / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const ticks = [];
  for (let v = 0; v <= max + step * 0.001; v += step) ticks.push(+v.toFixed(10));
  if (ticks[ticks.length - 1] < max) ticks.push(ticks[ticks.length - 1] + step);
  return ticks;
}

export function renderLineChart(host: HTMLElement, o: ChartOptions) {
  host.innerHTML = '';
  host.classList.add('chart-host');
  const title = document.createElement('h3');
  title.className = 'chart-title';
  title.textContent = o.title;
  host.append(title);

  const visible = o.series.filter((s) => s.points.length);
  if (!visible.length) {
    const empty = document.createElement('p');
    empty.className = 'chart-empty';
    empty.textContent = 'No results yet: run a sweep.';
    host.append(empty);
    return;
  }

  // Legend: always present for ≥ 2 series, in series order.
  if (visible.length > 1) {
    const legend = document.createElement('div');
    legend.className = 'chart-legend';
    legend.innerHTML = visible.map((s) => `<span>${swatch(s)}${s.label}</span>`).join('');
    host.append(legend);
  }

  const width = Math.max(320, host.clientWidth);
  const height = 260;
  // Direct labels at line ends, in a right margin: for ≤ 4 series, and not with a baseline shown,
  // whose names are too long for the margin (the legend names every series anyway).
  const direct = visible.length <= 4 && !visible.some((s) => s.dashed);
  const m = { top: 14, right: direct ? 118 : 24, bottom: 40, left: 52 };
  const xs = [...new Set(visible.flatMap((s) => s.points.map((p) => p.x)))].sort((a, b) => a - b);
  const yMaxData = Math.max(...visible.flatMap((s) => s.points.map((p) => p.y)), o.reference?.y ?? 0);
  const yTicks = niceTicks(yMaxData * 1.05);
  const yMax = yTicks[yTicks.length - 1];
  const yMin = o.yMin ?? 0;

  const tx = (x: number) => {
    const [a, b] = [xs[0], xs[xs.length - 1]];
    if (a === b) return m.left + (width - m.left - m.right) / 2;
    const f = o.logX ? (Math.log(x) - Math.log(a)) / (Math.log(b) - Math.log(a)) : (x - a) / (b - a);
    return m.left + f * (width - m.left - m.right);
  };
  const ty = (y: number) => m.top + (1 - (y - yMin) / (yMax - yMin)) * (height - m.top - m.bottom);

  const svg = el('svg', { width, height, viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': o.title });
  host.append(svg);

  // Recessive grid and axes.
  for (const t of yTicks) {
    svg.append(el('line', { x1: m.left, x2: width - m.right, y1: ty(t), y2: ty(t), class: 'grid' }));
    const label = el('text', { x: m.left - 8, y: ty(t) + 4, 'text-anchor': 'end', class: 'tick' });
    label.textContent = o.formatY(t);
    svg.append(label);
  }
  for (const x of xs) {
    const label = el('text', { x: tx(x), y: height - m.bottom + 18, 'text-anchor': 'middle', class: 'tick' });
    label.textContent = o.formatX(x);
    svg.append(label);
  }
  const xl = el('text', { x: m.left + (width - m.left - m.right) / 2, y: height - 4, 'text-anchor': 'middle', class: 'axis-label' });
  xl.textContent = o.xLabel;
  svg.append(xl);

  if (o.reference) {
    svg.append(el('line', { x1: m.left, x2: width - m.right, y1: ty(o.reference.y), y2: ty(o.reference.y), class: 'reference' }));
    const r = el('text', { x: m.left + 6, y: ty(o.reference.y) - 6, class: 'reference-label' });
    r.textContent = o.reference.label;
    svg.append(r);
  }

  for (const s of visible) {
    const pts = [...s.points].sort((a, b) => a.x - b.x);
    const d = pts.map((p, i) => `${i ? 'L' : 'M'}${tx(p.x)},${ty(p.y)}`).join('');
    svg.append(el('path', { d, class: s.dashed ? 'line dashed' : 'line', stroke: s.color }));
    for (const p of pts) {
      // A baseline's marker is hollow: outlined in its color (inline, over the stylesheet's white ring).
      const fill: Record<string, string> = s.dashed ? { fill: 'var(--surface)', style: `stroke:${s.color}` } : { fill: s.color };
      svg.append(el('circle', { cx: tx(p.x), cy: ty(p.y), r: 4, class: 'marker', ...fill }));
    }
  }

  // Direct labels at each line's end, nudged apart so they never collide.
  if (direct) {
    const ends = visible
      .map((s) => {
        const last = [...s.points].sort((a, b) => a.x - b.x).at(-1)!;
        return { s, x: tx(last.x), y: ty(last.y) };
      })
      .sort((a, b) => a.y - b.y);
    for (let i = 1; i < ends.length; i++) ends[i].y = Math.max(ends[i].y, ends[i - 1].y + 14);
    for (const e of ends) {
      const t = el('text', { x: e.x + 8, y: e.y + 4, class: 'direct-label' });
      t.textContent = e.s.label;
      svg.append(t);
    }
  }

  // Hover: a crosshair snapped to the nearest x, and one tooltip listing every series there.
  const cross = el('line', { y1: m.top, y2: height - m.bottom, class: 'crosshair', visibility: 'hidden' });
  svg.append(cross);
  const tip = document.createElement('div');
  tip.className = 'chart-tip';
  tip.hidden = true;
  host.append(tip);
  const hit = el('rect', { x: m.left, y: m.top, width: width - m.left - m.right, height: height - m.top - m.bottom, fill: 'transparent' });
  svg.append(hit);
  hit.addEventListener('pointermove', (e) => {
    const box = svg.getBoundingClientRect();
    const px = e.clientX - box.left;
    const x = xs.reduce((best, v) => (Math.abs(tx(v) - px) < Math.abs(tx(best) - px) ? v : best), xs[0]);
    cross.setAttribute('x1', String(tx(x)));
    cross.setAttribute('x2', String(tx(x)));
    cross.setAttribute('visibility', 'visible');
    const rows = visible
      .map((s) => ({ s, p: s.points.find((p) => p.x === x) }))
      .filter((r) => r.p)
      .sort((a, b) => b.p!.y - a.p!.y);
    tip.innerHTML = `<strong>${o.formatX(x)}</strong>` + rows.map((r) => `<div>${swatch(r.s)}${r.s.label}<b>${o.formatY(r.p!.y)}</b></div>`).join('');
    tip.hidden = false;
    const left = Math.min(tx(x) + 12, width - 200);
    tip.style.left = `${left}px`;
    tip.style.top = `${m.top + 40}px`;
  });
  hit.addEventListener('pointerleave', () => {
    cross.setAttribute('visibility', 'hidden');
    tip.hidden = true;
  });
}
