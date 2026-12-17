import { describe, expect, it } from 'vitest';
import { bestOf, compare, formatChanges, type BenchRun } from './compare.js';

function run(scenarios: Record<string, number>): BenchRun {
  return {
    engine: 'test',
    machine: 'test machine',
    node: 'v22.0.0',
    createdAt: '2026-12-16T00:00:00.000Z',
    scenarios: Object.fromEntries(
      Object.entries(scenarios).map(([name, medianMs]) => [name, { medianMs, rmePct: 1, samples: 100 }]),
    ),
  };
}

describe('compare', () => {
  it('calls a scenario slower or faster only when it changed by more than the noise band', () => {
    const before = run({ a: 1, b: 1, c: 1, d: 1 });
    const after = run({ a: 1.02, b: 1.1, c: 0.8, d: 0.97 });
    expect(compare(before, after, 5)).toEqual([
      { scenario: 'a', beforeMs: 1, afterMs: 1.02, changePct: expect.closeTo(2), verdict: 'within noise' },
      { scenario: 'b', beforeMs: 1, afterMs: 1.1, changePct: expect.closeTo(10), verdict: 'slower' },
      { scenario: 'c', beforeMs: 1, afterMs: 0.8, changePct: expect.closeTo(-20), verdict: 'faster' },
      { scenario: 'd', beforeMs: 1, afterMs: 0.97, changePct: expect.closeTo(-3), verdict: 'within noise' },
    ]);
  });

  it('marks a scenario only the later run has as new, and one it lacks as missing', () => {
    const before = run({ kept: 2, dropped: 3 });
    const after = run({ kept: 2, added: 4 });
    expect(compare(before, after, 5)).toEqual([
      { scenario: 'kept', beforeMs: 2, afterMs: 2, changePct: 0, verdict: 'within noise' },
      { scenario: 'added', beforeMs: undefined, afterMs: 4, changePct: undefined, verdict: 'new' },
      { scenario: 'dropped', beforeMs: 3, afterMs: undefined, changePct: undefined, verdict: 'missing' },
    ]);
  });
});

describe('bestOf', () => {
  it('keeps the fastest round, since noise only ever adds time, and counts every sample', () => {
    expect(
      bestOf([
        { medianMs: 1.2, rmePct: 3, samples: 100 },
        { medianMs: 1.0, rmePct: 2, samples: 110 },
        { medianMs: 1.1, rmePct: 1, samples: 90 },
      ]),
    ).toEqual({ medianMs: 1.0, rmePct: 2, samples: 300 });
  });
});

describe('formatChanges', () => {
  it('prints a Markdown table to paste into a PR description, in microseconds, with slower runs in bold', () => {
    const before = { ...run({ a: 0.0123, b: 1, gone: 2 }), engine: 'feat/x@1111111' };
    const after = { ...run({ a: 0.01234, b: 1.25, fresh: 3 }), engine: 'feat/y@2222222' };
    expect(formatChanges(compare(before, after, 5), before, after, 5)).toBe(
      [
        'Benchmark: feat/y@2222222 against feat/x@1111111 on test machine, Node v22.0.0.',
        'Median time per frame; a change beyond ±5% is outside the noise band.',
        '',
        '| Scenario | Before (µs) | After (µs) | Change | Verdict |',
        '| --- | ---: | ---: | ---: | --- |',
        '| a | 12.3 | 12.3 | +0.3% | within noise |',
        '| b | 1000.0 | 1250.0 | +25.0% | **slower** |',
        '| fresh | – | 3000.0 | – | new |',
        '| gone | 2000.0 | – | – | missing |',
      ].join('\n'),
    );
  });

  it('warns when the two runs come from different machines', () => {
    const before = { ...run({ a: 1 }), machine: 'Apple M4 Pro' };
    const after = { ...run({ a: 1 }), machine: 'GitHub runner' };
    expect(formatChanges(compare(before, after, 5), before, after, 5)).toContain(
      '**Different machines** (before: Apple M4 Pro; after: GitHub runner): these numbers are not comparable.',
    );
  });
});
