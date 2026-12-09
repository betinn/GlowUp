/**
 * Red eye in a document photo: the flash lights the back of the eye and the pupil comes out red. An office
 * refuses that. The pupil is found from the iris the landmark model gives, so only the pupil is read and fixed,
 * never the iris around it, which can be brown or amber. Plain numbers, so it can be tested.
 */

import type { Pt } from './frame';

/** A pupil: its middle and the radius of the iris around it, in pixels of a picture. */
export interface Eye {
  c: Pt;
  r: number;
}

/** Share of the iris radius read for red: the middle of the pupil, red in every red eye however open it is. */
export const PUPIL_SHARE = 0.22;
/** Share of the iris radius a fix may reach: a pupil opened wide, a little off the middle the model gives. Only red pixels change there. */
export const FIX_SHARE = 0.85;
/** Share of the middle of the pupil that must be red for the eye to read as red. */
export const RED_SHARE = 0.35;

/** The eye of the points of an iris, in pixels: their middle, and their distance from it, without a point there. */
export function eyeOf(points: readonly Pt[]): Eye {
  const c: Pt = [points.reduce((s, p) => s + p[0], 0) / points.length, points.reduce((s, p) => s + p[1], 0) / points.length];
  const d = points.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1]));
  const far = d.filter((v) => v > Math.max(...d) * 0.25);
  return { c, r: far.length ? far.reduce((s, v) => s + v, 0) / far.length : 1 };
}

/**
 * How red a color is, from 0 to 1, as a pupil lit by a flash: red well above both green and blue. A brown iris
 * is about 1.7 times as red as green, a red eye three times and more.
 */
export function redness(r: number, g: number, b: number): number {
  if (r < 0.25) return 0;
  const k = (lo: number, hi: number, v: number) => Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
  return k(1.9, 2.6, r / Math.max(g, 0.02)) * k(1.6, 2.2, r / Math.max(b, 0.02));
}

/** Share of the pupil of `eye` that is red. `rgba` is a picture `w` pixels wide. */
export function redShare(rgba: ArrayLike<number>, w: number, h: number, eye: Eye): number {
  const rp = Math.max(1, eye.r * PUPIL_SHARE);
  let red = 0;
  let all = 0;
  for (let y = Math.floor(eye.c[1] - rp); y <= Math.ceil(eye.c[1] + rp); y++) {
    for (let x = Math.floor(eye.c[0] - rp); x <= Math.ceil(eye.c[0] + rp); x++) {
      if (x < 0 || y < 0 || x >= w || y >= h || Math.hypot(x - eye.c[0], y - eye.c[1]) > rp) continue;
      const i = (y * w + x) * 4;
      all++;
      if (redness(rgba[i] / 255, rgba[i + 1] / 255, rgba[i + 2] / 255) > 0.5) red++;
    }
  }
  return all ? red / all : 0;
}

/** The eyes whose pupil is red. */
export const redEyes = (rgba: ArrayLike<number>, w: number, h: number, eyes: readonly Eye[]): Eye[] => eyes.filter((e) => redShare(rgba, w, h, e) >= RED_SHARE);

/** Pixels as they were before a fix, to undo it. */
export interface Patch {
  x: number;
  y: number;
  w: number;
  h: number;
  before: Uint8ClampedArray;
}

/**
 * Takes the red out of the pupils: the red turns to the gray of the green and blue beside it, a little darker,
 * as a pupil is. Only red pixels change, with a soft edge. Returns what it changed, for `undoFix`.
 */
export function fixRedEyes(rgba: Uint8ClampedArray, w: number, h: number, eyes: readonly Eye[]): Patch[] {
  const patches: Patch[] = [];
  for (const eye of eyes) {
    const rp = Math.max(1, eye.r * FIX_SHARE);
    const x0 = Math.max(0, Math.floor(eye.c[0] - rp - 1));
    const y0 = Math.max(0, Math.floor(eye.c[1] - rp - 1));
    const x1 = Math.min(w, Math.ceil(eye.c[0] + rp + 1));
    const y1 = Math.min(h, Math.ceil(eye.c[1] + rp + 1));
    if (x1 <= x0 || y1 <= y0) continue;
    const before = new Uint8ClampedArray((x1 - x0) * (y1 - y0) * 4);
    for (let y = y0; y < y1; y++) before.set(rgba.subarray((y * w + x0) * 4, (y * w + x1) * 4), (y - y0) * (x1 - x0) * 4);
    patches.push({ x: x0, y: y0, w: x1 - x0, h: y1 - y0, before });
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const d = Math.hypot(x - eye.c[0], y - eye.c[1]);
        const edge = Math.min(1, Math.max(0, (rp - d) / Math.max(1, rp * 0.1)));
        if (edge <= 0) continue;
        const i = (y * w + x) * 4;
        const r = rgba[i] / 255;
        const g = rgba[i + 1] / 255;
        const b = rgba[i + 2] / 255;
        const k = edge * redness(r, g, b);
        if (k <= 0) continue;
        const rest = (g + b) / 2;
        const dark = 1 - k * 0.4;
        rgba[i] = Math.round((r + (rest - r) * k) * dark * 255);
        rgba[i + 1] = Math.round(g * dark * 255);
        rgba[i + 2] = Math.round(b * dark * 255);
      }
    }
  }
  return patches;
}

/** Puts back the pixels a fix changed. */
export function undoFix(rgba: Uint8ClampedArray, w: number, patches: readonly Patch[]): void {
  for (const p of patches) {
    for (let y = 0; y < p.h; y++) rgba.set(p.before.subarray(y * p.w * 4, (y + 1) * p.w * 4), ((p.y + y) * w + p.x) * 4);
  }
}
