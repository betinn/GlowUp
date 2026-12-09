/**
 * Turns the matte of the person into a cutout ready to sit on a plain background: the soft edge pulled to the
 * edges of the photo, and the old background taken out of the colors of the hair and of the edge. Plain arrays,
 * so every step can be tested.
 *
 * Without the second step, the strands at the edge keep the color of what was behind them: a dark wall leaves a
 * dark halo around the head on the white of the document.
 */

import { guidedByColor } from '../light/scene';
import { boxBlur } from '../face/mask';

/** Reach of the refinement and of the estimate of the old background, as shares of the long side. */
const REFINE_REACH = 0.004;
const REFINE_EPS = 0.0006;
const BACK_REACH = 0.03;
/** Below the first the matte is background for sure, above the second the person for sure. */
const SURE_OUT = 0.04;
const SURE_IN = 0.97;
/** Colors are taken apart only where there is enough of the person to trust the division. */
const UNMIX_FROM = 0.06;

/**
 * Pulls the matte to the edges of the photo, at the size of the photo. `rgba` is the photo, `matte` the model's
 * answer already at that size, from 0 to 1.
 */
export function refineMatte(rgba: Uint8ClampedArray | Uint8Array, matte: Float32Array, w: number, h: number): Float32Array {
  const r = Math.max(1, Math.round(Math.max(w, h) * REFINE_REACH));
  const guided = guidedByColor(rgba, matte, w, h, r, REFINE_EPS);
  const out = new Float32Array(w * h);
  for (let i = 0; i < out.length; i++) {
    // Where the model is sure, it stays: the refinement only shapes the soft edge.
    const m = matte[i];
    const a = m < SURE_OUT ? 0 : m > SURE_IN ? 1 : guided[i];
    out[i] = a < SURE_OUT ? 0 : a > SURE_IN ? 1 : a;
  }
  return out;
}

/**
 * The cutout: colors with the old background taken out, and the matte as alpha. The old background at each point
 * is the average of the photo where the matte is background, around it. The color of the person follows from
 * `photo = alpha * person + (1 - alpha) * background`.
 */
export function unmix(rgba: Uint8ClampedArray | Uint8Array, alpha: Float32Array, w: number, h: number): Uint8ClampedArray {
  const n = w * h;
  const reach = Math.max(2, Math.round(Math.max(w, h) * BACK_REACH));
  const weight = new Float32Array(n);
  for (let i = 0; i < n; i++) weight[i] = 1 - alpha[i];
  const sumW = boxBlur(weight, w, h, reach);
  const back: Float32Array[] = [];
  for (let c = 0; c < 3; c++) {
    const plane = new Float32Array(n);
    for (let i = 0; i < n; i++) plane[i] = (rgba[i * 4 + c] / 255) * weight[i];
    back.push(boxBlur(plane, w, h, reach));
  }
  const out = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) {
    const a = alpha[i];
    for (let c = 0; c < 3; c++) {
      const photo = rgba[i * 4 + c] / 255;
      let v = photo;
      if (a > UNMIX_FROM && a < 1 && sumW[i] > 1e-4) {
        const b = back[c][i] / sumW[i];
        v = (photo - (1 - a) * b) / a;
        // A strand is never brighter or darker than the photo can explain: keep it near what was seen.
        v = Math.min(1, Math.max(0, v));
      }
      out[i * 4 + c] = Math.round(v * 255);
    }
    out[i * 4 + 3] = Math.round(a * 255);
  }
  return out;
}

/** A pixel counts as the person, when looking for what is joined to the face, above this. */
const JOINED = 0.4;
/** What is kept reaches this share of the long side past the joined part, for the soft edge of hair. */
const JOINED_EDGE = 0.012;

/**
 * Keeps only what is joined to the face: a pillow or a hand in the background that the model took for part of a
 * person goes. `seed` is a point of the face, in pixels of the matte. Without one, the matte stays as it is.
 */
export function keepJoined(alpha: Float32Array, w: number, h: number, seed: { x: number; y: number } | null): Float32Array {
  if (!seed) return alpha;
  const sx = Math.round(seed.x);
  const sy = Math.round(seed.y);
  if (sx < 0 || sy < 0 || sx >= w || sy >= h) return alpha;
  const n = w * h;
  const joined = new Uint8Array(n);
  const stack = [sy * w + sx];
  // The middle of a face is a person even where the model hesitates.
  joined[sy * w + sx] = 1;
  while (stack.length) {
    const i = stack.pop()!;
    const x = i % w;
    const y = (i - x) / w;
    const next = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1];
    for (const j of next) {
      if (j < 0 || joined[j] || alpha[j] <= JOINED) continue;
      joined[j] = 1;
      stack.push(j);
    }
  }
  const reach = Math.max(1, Math.round(Math.max(w, h) * JOINED_EDGE));
  const near = boxBlur(Float32Array.from(joined), w, h, reach);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = near[i] > 0 ? alpha[i] : 0;
  return out;
}

/** The alpha of a cutout, from 0 to 255, for the search of the top of the hair. */
export function alphaOf(cut: Uint8ClampedArray): Uint8Array {
  const out = new Uint8Array(cut.length / 4);
  for (let i = 0; i < out.length; i++) out[i] = cut[i * 4 + 3];
  return out;
}
