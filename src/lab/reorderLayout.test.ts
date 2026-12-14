import { describe, expect, it } from 'vitest';
import { reverse, rotate, shuffle } from './reorderLayout';

describe('rotate', () => {
  it('moves the first item to the end', () => {
    expect(rotate(['a', 'b', 'c'])).toEqual(['b', 'c', 'a']);
  });
});

describe('reverse', () => {
  it('reverses the order, leaving the one it was given alone', () => {
    const order = ['a', 'b', 'c'];
    expect(reverse(order)).toEqual(['c', 'b', 'a']);
    expect(order).toEqual(['a', 'b', 'c']);
  });
});

describe('shuffle', () => {
  it('reorders the items, from the random numbers it is given', () => {
    // Fisher-Yates from the end: c swaps with a (0 → index 0), then b stays put (0.99 → index 1).
    const draws = [0, 0.99];
    expect(shuffle(['a', 'b', 'c'], () => draws.shift()!)).toEqual(['c', 'b', 'a']);
  });

  it('never gives back the same order, so every shuffle moves something', () => {
    expect(shuffle(['a', 'b', 'c'], () => 0.99)).not.toEqual(['a', 'b', 'c']);
  });
});
