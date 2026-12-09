import { describe, expect, it } from 'vitest';
import { columnProfile, completeBody, depthAt, skinDistance, topOf, type BodyHead } from '../../src/core/idphoto/body';
import { eyeOf, fixRedEyes, redness, redShare, undoFix, type Eye } from '../../src/core/idphoto/redeye';

/**
 * A photo drawn by hand that ends just under the chin: a light wall, a round skin head 100 px tall with dark hair
 * on top, and a navy shirt from a little under the chin to the bottom edge. The cutout keeps the head and the
 * shirt, as the matte would.
 */
function portrait() {
  const w = 160;
  const h = 130;
  const photo = new Uint8ClampedArray(w * h * 4);
  const cut = new Uint8ClampedArray(w * h * 4);
  const head: BodyHead = { crown: [80, 10], eyes: [[62, 55], [98, 55]], chin: [80, 110], mouthY: 88 };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      let c = [214, 208, 198];
      let a = 0;
      const inHead = ((x - 80) / 38) ** 2 + ((y - 60) / 50) ** 2 <= 1;
      if (inHead) {
        c = y < 30 ? [45, 32, 24] : [205, 150, 125];
        a = 255;
      } else if (y >= 118 && Math.abs(x - 80) < 30 + (y - 118) * 3) {
        c = [32, 36, 58];
        a = 255;
      } else if (y >= 104 && Math.abs(x - 80) < 18) {
        c = [190, 136, 112];
        a = 255;
      }
      photo.set([...c, 255], i);
      cut.set([...c, a], i);
    }
  }
  return { w, h, photo, cut, head };
}

describe('the body drawn on below the chin', () => {
  it('has the shape of shoulders: a neck, then a line that drops and rounds off', () => {
    const side = { neck: 20, junction: 100, reach: 90 };
    expect(topOf(10, side, 25, 10)).toBe(-Infinity);
    expect(Math.abs(topOf(21, side, 25, 10) - 100)).toBeLessThan(1.5);
    // Down all the way along the shoulder, never up.
    let last = -Infinity;
    for (let u = 21; u <= 99; u++) {
      const t = topOf(u, side, 25, 10);
      expect(t).toBeGreaterThanOrEqual(last);
      last = t;
    }
    expect(topOf(90, side, 25, 10)).toBeCloseTo(125, 6);
    expect(topOf(101, side, 25, 10)).toBe(Infinity);
    expect(depthAt(90, 20, 90, 25, 10)).toBeCloseTo(25, 6);
  });

  it('fills a column of nobody with the nearest column that has someone, with no step', () => {
    const w = 10;
    const counts = Float32Array.from([0, 0, 0, 1, 1, 1, 1, 0, 0, 0]);
    const sums = [Float32Array.from(counts, (c) => c * 0.2), Float32Array.from(counts, (c) => c * 0.4), Float32Array.from(counts, (c) => c * 0.6)];
    const out = columnProfile(sums, counts, w, 1, [1, 1, 1]);
    for (let x = 0; x < w; x++) {
      expect(out[0][x]).toBeCloseTo(0.2, 5);
      expect(out[2][x]).toBeCloseTo(0.6, 5);
    }
    // Nobody at all: the color given.
    expect([...columnProfile(sums, new Float32Array(w), w, 1, [1, 0.5, 0])[1]]).toEqual(new Array(w).fill(0.5));
  });

  it('takes the neck in shade for skin', () => {
    const skin = [0.83, 0.62, 0.5];
    expect(skinDistance(skin, skin)).toBe(0);
    expect(skinDistance([0.83 * 0.6, 0.62 * 0.6, 0.5 * 0.6], skin)).toBeLessThan(0.02);
    expect(skinDistance([0.16, 0.18, 0.23], skin)).toBeGreaterThan(0.2);
  });

  it('draws the shirt on below and beside a photo that stops under the chin', () => {
    const { w, h, photo, cut, head } = portrait();
    const pads = { left: 40, right: 40, bottom: 60 };
    const body = completeBody(photo, cut, w, h, head, pads);
    expect([body.w, body.h, body.ox]).toEqual([w + 80, h + 60, 40]);
    expect(body.drawn).toBeGreaterThan(0);
    const at = (x: number, y: number) => [...body.rgba.subarray((y * body.w + x) * 4, (y * body.w + x) * 4 + 4)];
    // Under the middle of the photo, the shirt goes on: dark blue, solid.
    const below = at(40 + 80, h + 40);
    expect(below[3]).toBe(255);
    expect(below[2]).toBeGreaterThan(below[0]);
    expect(below[0]).toBeLessThan(90);
    // The photo itself is kept as the cutout had it, above the mouth.
    expect(at(40 + 80, 40)).toEqual([205, 150, 125, 255]);
    // Far beside the head, above the shoulders, nothing.
    expect(at(2, 40)[3]).toBe(0);
    // No column stands out under the photo: the shirt goes on smooth from left to right.
    const row = h + 20;
    let jump = 0;
    for (let x = 40 + 60; x < 40 + 100; x++) jump = Math.max(jump, Math.abs(at(x + 1, row)[0] - at(x, row)[0]));
    expect(jump).toBeLessThan(12);
  });

  it('closes the hole the matte leaves between the jaw and the shirt', () => {
    const { w, h, photo, cut, head } = portrait();
    // The matte missed the shirt beside the neck.
    for (let y = 118; y < 124; y++) for (let x = 54; x < 62; x++) cut[(y * w + x) * 4 + 3] = 0;
    const body = completeBody(photo, cut, w, h, head, { left: 0, right: 0, bottom: 20 });
    expect(body.rgba[(120 * body.w + 58) * 4 + 3]).toBeGreaterThan(200);
  });
});

describe('red eye', () => {
  /** An eye 40 px wide: a brown iris of radius 10 and a pupil of radius 4, red or black. */
  function eye(red: boolean) {
    const w = 40;
    const rgba = new Uint8ClampedArray(w * w * 4);
    for (let y = 0; y < w; y++) {
      for (let x = 0; x < w; x++) {
        const d = Math.hypot(x - 20, y - 20);
        const c = d <= 4 ? (red ? [190, 30, 25] : [12, 10, 10]) : d <= 10 ? [110, 70, 40] : [235, 230, 225];
        rgba.set([...c, 255], (y * w + x) * 4);
      }
    }
    return { rgba, w, eye: { c: [20, 20], r: 10 } as Eye };
  }

  it('reads red pupils and leaves brown irises alone', () => {
    expect(redness(190 / 255, 30 / 255, 25 / 255)).toBe(1);
    expect(redness(110 / 255, 70 / 255, 40 / 255)).toBe(0);
    expect(redness(0.05, 0.04, 0.04)).toBe(0);
    const red = eye(true);
    expect(redShare(red.rgba, red.w, red.w, red.eye)).toBeGreaterThan(0.9);
    const dark = eye(false);
    expect(redShare(dark.rgba, dark.w, dark.w, dark.eye)).toBe(0);
  });

  it('finds the pupil from the points of the iris, the middle one left out of the radius', () => {
    const e = eyeOf([[20, 20], [30, 20], [10, 20], [20, 30], [20, 10]]);
    expect(e.c).toEqual([20, 20]);
    expect(e.r).toBe(10);
  });

  it('takes the red out of the pupil, keeps the iris, and undoes exactly', () => {
    const { rgba, w, eye: e } = eye(true);
    const before = rgba.slice();
    const patches = fixRedEyes(rgba, w, w, [e]);
    expect(redShare(rgba, w, w, e)).toBe(0);
    const mid = [...rgba.subarray((20 * w + 20) * 4, (20 * w + 20) * 4 + 3)];
    expect(Math.max(...mid) - Math.min(...mid)).toBeLessThan(20);
    // The brown iris is untouched.
    expect([...rgba.subarray((20 * w + 28) * 4, (20 * w + 28) * 4 + 4)]).toEqual([110, 70, 40, 255]);
    undoFix(rgba, w, patches);
    expect(rgba).toEqual(before);
  });
});
