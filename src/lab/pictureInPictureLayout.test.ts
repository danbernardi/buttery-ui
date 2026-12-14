import { describe, expect, it } from 'vitest';
import { CORNERS, nextCorner } from './pictureInPictureLayout';

describe('nextCorner', () => {
  it('goes clockwise from the corner nearest to the window', () => {
    const [topLeft, topRight, bottomRight, bottomLeft] = CORNERS;
    expect(nextCorner(topLeft)).toEqual(topRight);
    expect(nextCorner(topRight)).toEqual(bottomRight);
    expect(nextCorner(bottomRight)).toEqual(bottomLeft);
    expect(nextCorner(bottomLeft)).toEqual(topLeft);
    expect(nextCorner({ x: topLeft.x + 30, y: topLeft.y + 40 })).toEqual(topRight);
  });
});
