import { describe, expect, it } from 'vitest';
import { readPosition, translate } from './point';

describe('readPosition', () => {
  it('reads back what translate writes', () => {
    expect(readPosition(translate({ x: -12.5, y: 3e-7 }))).toEqual({ x: -12.5, y: 3e-7 });
  });

  it('refuses a transform translate did not write', () => {
    expect(() => readPosition('scale(2)')).toThrow('Unexpected transform: scale(2)');
  });
});
