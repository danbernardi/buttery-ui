import { useEffect, useId, useRef, useState } from 'react';
import { draw, type SpringSetting } from '@buttery-ui/motion';
import { autoSize, type AutoSize } from '@buttery-ui/motion/layout';
import { LINES, START_LINES, WIDTH } from './expandingPanelLayout';

export interface ExpandingPanelProps {
  /** How the panel springs to the size of its content: a Preset name, `{ duration, bounce }` or raw physics. */
  setting?: SpringSetting;
}

/**
 * The expanding panel: open it and it springs to the height of its content. Add or remove a
 * line while it is open, even while it is still opening, and it carries on from where it is,
 * at the speed it is going, toward the new height. Close it mid-flight and it turns back.
 *
 * Built only on the public API of `@buttery-ui/motion`: one `autoSize()` measures the list
 * inside the panel, which keeps its natural height, and one `draw` writes the panel's height
 * from its Spring. Opening and closing are `expand()` and `collapse()`, both Retargets, so
 * either reverses the other with no jump. Nothing runs, and nothing re-renders, at Rest.
 */
export function ExpandingPanel({ setting = 'smooth' }: ExpandingPanelProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLUListElement>(null);
  const [size, setSize] = useState<AutoSize | null>(null);
  const [open, setOpen] = useState(false);
  const [lines, setLines] = useState(START_LINES);
  const [status, setStatus] = useState('At Rest');
  const panelId = useId();

  useEffect(() => {
    const panel = panelRef.current;
    const content = contentRef.current;
    if (!panel || !content) return;
    const next = autoSize(content, undefined, { expanded: false });
    const { height } = next;
    const stop = draw(panel, { height }, ({ height }) => ({ height: `${height.value}px` }));
    const offStart = height.on('start', () => setStatus('Moving'));
    const offRest = height.on('rest', () => setStatus('At Rest'));
    setSize(next);
    return () => {
      offStart();
      offRest();
      next.dispose();
      stop();
      // Park the Spring, so nothing keeps running after unmount.
      height.jump(height.target);
    };
  }, []);

  // A new setting, in place: a panel on its way carries on from where it is, at its speed.
  useEffect(() => {
    size?.height.setSetting(setting);
  }, [size, setting]);

  const toggle = () => {
    if (!size) return;
    setOpen(!open);
    void (open ? size.collapse() : size.expand());
  };

  const button =
    'cursor-pointer rounded-full px-4 py-2 text-sm font-medium active:scale-95 bg-neutral-900 text-white disabled:cursor-not-allowed disabled:opacity-40';

  return (
    <div className="font-sans" style={{ width: WIDTH }}>
      <div className="mb-4 flex items-end justify-between gap-6">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Expanding panel</h2>
          <p className="mt-1 text-sm text-neutral-600">Open the panel, then add or remove lines while it moves.</p>
        </div>
        <p role="status" className="shrink-0 text-sm font-medium text-neutral-900">
          {status}
        </p>
      </div>

      <div className="mb-4 flex flex-wrap gap-2">
        <button type="button" className={button} onClick={() => setLines((n) => n + 1)} disabled={lines >= LINES.length}>
          Add a line
        </button>
        <button type="button" className={button} onClick={() => setLines((n) => n - 1)} disabled={lines <= 1}>
          Remove a line
        </button>
      </div>

      <div className="rounded-2xl bg-neutral-950 p-3 text-white">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={toggle}
          className="flex w-full cursor-pointer items-center justify-between rounded-xl px-3 py-2 text-left text-sm font-semibold hover:bg-white/10"
        >
          Delivery and returns
          <span aria-hidden className="text-white/60">
            {open ? '−' : '+'}
          </span>
        </button>
        <div id={panelId} ref={panelRef} role="region" aria-label="Delivery and returns" inert={!open} className="overflow-hidden" style={{ height: 0 }}>
          <ul ref={contentRef} aria-label="Lines" className="flex flex-col gap-2 px-3 pt-2 pb-1">
            {LINES.slice(0, lines).map((line) => (
              <li key={line} className="rounded-lg bg-gradient-to-br from-amber-300 to-orange-500 px-3 py-2 text-sm font-medium text-neutral-950">
                {line}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
