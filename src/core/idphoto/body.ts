/**
 * The body below a photo that ends close under the chin. The frame of a document photo goes down to the
 * shoulders, further than many selfies: what the photo does not show is drawn here, a neck and shoulders of the
 * size of the head, in the colors and the grain of the clothes the photo shows, joined to it without a seam. Plain
 * arrays, so every step can be tested.
 *
 * The matte of the person is least sure on the clothes, which are often as dark as the wall behind them. So below
 * the mouth the shape of the shoulders decides too: inside it, what looks like the clothes is the person, and the
 * holes beside the neck close; outside it, what looks like the clothes and the matte was not sure of goes.
 */

import { boxBlur } from '../face/mask';
import type { Pt } from './frame';

/** The head as the body is drawn from it, in pixels of the picture. */
export interface BodyHead {
  chin: Pt;
  eyes: readonly [Pt, Pt];
  crown: Pt;
  /** The middle of the mouth, down the picture. Below it, the shape of the shoulders decides. */
  mouthY: number;
}

/** Room added around the picture, in its pixels, where the frame of a format needs more than the photo has. */
export interface Pads {
  left: number;
  right: number;
  bottom: number;
}

/** One side of the shoulders, in pixels of the picture. */
export interface Side {
  /** Neck: half its width. */
  neck: number;
  /** Where the line of the shoulder leaves the neck, down the picture. */
  junction: number;
  /** Half the width where the line of the shoulder stops going down, before it rounds into the arm. */
  reach: number;
}

export interface Shoulders {
  /** The middle of the body, across. */
  cx: number;
  /** From the junction to the end of the line of the shoulder, down. */
  drop: number;
  /** Radius of the round of the shoulder into the arm. */
  round: number;
  left: Side;
  right: Side;
}

/**
 * Sizes of a body as shares of the head, chin to the top of the hair, from proportions of adults: a neck about 11
 * cm wide, shoulders about 40 cm across with clothes, on a head of about 23 cm. The shoulder leaves the neck a fifth
 * of a head below the chin and goes down a quarter of a head.
 */
export const NECK = 0.24;
export const JUNCTION = 0.2;
export const DROP = 0.25;
export const REACH = 0.92;
export const ROUND = 0.1;
/** The shoulders may rise to fit what the photo shows, but not above this share of the head over the chin. */
const HIGHEST = 0.15;
/** Nor drop below this one. */
const LOWEST = 0.32;
/** Narrowest and widest neck and shoulders the fit allows, as shares of the head. */
const NECK_MIN = 0.15;
const NECK_MAX = 0.3;
const REACH_MAX = 1.3;

/** The matte is sure of the person above this. */
const SURE = 0.85;
/** Softness of the outline of the drawn body, as a share of the head: round corners, a clean edge. */
const OUTLINE_SOFT = 0.02;
/** Depth over which a color under the chin, a neck for instance, turns into the color of the clothes. */
const TO_CLOTHES = 0.25;
/** Width of the band of the photo whose grain carries on past its edge, as a share of the head. */
const SEAM = 0.035;
/** How far the neckline dips below the junction in the middle, as a share of the head. */
const NECKLINE = 0.12;
/** Height of the band at the bottom of the photo the colors of the clothes are read from. */
const BAND = 0.08;
/** Grain of the clothes, as the spread of brightness: at least a little, never coarse. */
const GRAIN_MIN = 0.004;
const GRAIN_MAX = 0.035;
/** A body without clothes in the photo gets a dark grey top. */
export const PLAIN_TOP: readonly [number, number, number] = [0.19, 0.2, 0.22];

/** Height of the top of the body at `u` pixels from its middle, on one side. -Infinity on the neck, Infinity past the arm. */
export function topOf(u: number, side: Side, drop: number, round: number): number {
  if (u <= side.neck) return -Infinity;
  if (u <= side.reach) {
    const v = (u - side.neck) / Math.max(1, side.reach - side.neck);
    return side.junction + drop * (1 - (1 - v) ** 2);
  }
  const k = (u - side.reach) / Math.max(1, round);
  if (k < 1) return side.junction + drop + round * (1 - Math.sqrt(1 - k * k));
  return Infinity;
}

/** How far below the junction the top of the body is `u` pixels from the middle. Infinity past the arm. */
export function depthAt(u: number, neck: number, reach: number, drop: number, round: number): number {
  return topOf(u, { neck, junction: 0, reach }, drop, round);
}

type Rgb = [number, number, number];

const dist = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** The middle color of a set, channel by channel, and how far the colors spread around it. */
export function medianColor(colors: readonly Rgb[]): { color: Rgb; spread: number } | null {
  if (!colors.length) return null;
  const color: Rgb = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    const values = colors.map((v) => v[c]).sort((a, b) => a - b);
    color[c] = values[values.length >> 1];
  }
  const spreads = colors.map((v) => dist(v, color)).sort((a, b) => a - b);
  return { color, spread: spreads[spreads.length >> 1] };
}

/** Colors of a picture inside a disc, where the matte is sure, as 0 to 1. At most `limit`, evenly picked. */
function sample(rgba: ArrayLike<number>, alpha: ArrayLike<number>, w: number, h: number, at: Pt, r: number, limit = 2000): Rgb[] {
  const out: Rgb[] = [];
  const x0 = Math.max(0, Math.floor(at[0] - r));
  const x1 = Math.min(w - 1, Math.ceil(at[0] + r));
  const y0 = Math.max(0, Math.floor(at[1] - r));
  const y1 = Math.min(h - 1, Math.ceil(at[1] + r));
  const step = Math.max(1, Math.round(Math.sqrt(((x1 - x0 + 1) * (y1 - y0 + 1)) / limit)));
  for (let y = y0; y <= y1; y += step) {
    for (let x = x0; x <= x1; x += step) {
      if ((x - at[0]) ** 2 + (y - at[1]) ** 2 > r * r) continue;
      const i = y * w + x;
      if (alpha[i] < SURE) continue;
      out.push([rgba[i * 4] / 255, rgba[i * 4 + 1] / 255, rgba[i * 4 + 2] / 255]);
    }
  }
  return out;
}

/** What the body is made of: skin, hair and clothes, with how far a color may be from each and still count. */
export interface Palette {
  skin: Rgb | null;
  hair: Rgb | null;
  cloth: Rgb;
  /** Distance in RGB, from 0 to 1, within which a color is the clothes. Zero when the photo shows no clothes. */
  clothTol: number;
}

const SKIN_TOL = 0.1;
const HAIR_TOL = 0.09;

/** Reads skin on the cheeks, hair near the top of the head and the clothes below the chin. */
export function paletteOf(rgba: ArrayLike<number>, alpha: ArrayLike<number>, w: number, h: number, head: BodyHead, size: number): Palette {
  const [l, r] = head.eyes;
  const cheek = (eye: Pt): Pt => [eye[0] + (head.chin[0] - eye[0]) * 0.45, eye[1] + (head.chin[1] - eye[1]) * 0.45];
  const skin = medianColor([...sample(rgba, alpha, w, h, cheek(l), size * 0.03), ...sample(rgba, alpha, w, h, cheek(r), size * 0.03)]);
  const middle: Pt = [(l[0] + r[0]) / 2, (l[1] + r[1]) / 2];
  const hairAt: Pt = [head.crown[0] + (middle[0] - head.crown[0]) * 0.12, head.crown[1] + (middle[1] - head.crown[1]) * 0.12];
  const hair = medianColor(sample(rgba, alpha, w, h, hairAt, size * 0.04));
  // The clothes: what the matte is sure of below the chin, that is not skin.
  const clothes: Rgb[] = [];
  const top = Math.max(0, Math.round(head.chin[1] + size * 0.03));
  const step = Math.max(1, Math.round(size / 300));
  for (let y = top; y < h; y += step) {
    for (let x = Math.max(0, Math.round(head.chin[0] - size * 1.2)); x < Math.min(w, head.chin[0] + size * 1.2); x += step) {
      const i = y * w + x;
      if (alpha[i] < 0.9) continue;
      const c: Rgb = [rgba[i * 4] / 255, rgba[i * 4 + 1] / 255, rgba[i * 4 + 2] / 255];
      if (skin && skinDistance(c, skin.color) < SKIN_TOL * 1.2) continue;
      clothes.push(c);
    }
  }
  const cloth = clothes.length >= 40 ? medianColor(clothes) : null;
  return {
    skin: skin?.color ?? null,
    hair: hair?.color ?? null,
    cloth: cloth?.color ?? [...PLAIN_TOP],
    clothTol: cloth ? clamp(cloth.spread * 2.5, 0.06, 0.16) : 0,
  };
}

/** How much a color reads as the clothes, from 0 to 1. `reach` widens the tolerance. */
export function clothLike(c: readonly number[], p: Palette, reach = 1): number {
  if (!p.clothTol) return 0;
  const t = p.clothTol * reach;
  return 1 - smooth(t, t * 1.6, dist(c, p.cloth));
}

/**
 * Distance from a color to the skin, lit or in shade: the neck under the chin is often a darker version of the
 * cheeks, the same color times less light.
 */
export function skinDistance(c: readonly number[], skin: readonly number[]): number {
  const k = (c[0] * skin[0] + c[1] * skin[1] + c[2] * skin[2]) / Math.max(1e-6, skin[0] ** 2 + skin[1] ** 2 + skin[2] ** 2);
  const shade = clamp(k, 0.45, 1.15);
  return Math.min(dist(c, skin), dist(c, [skin[0] * shade, skin[1] * shade, skin[2] * shade]) * 1.4);
}

const skinLike = (c: readonly number[], p: Palette) => (p.skin ? 1 - smooth(SKIN_TOL, SKIN_TOL * 1.6, skinDistance(c, p.skin)) : 0);

/** Hair that the clothes could not be told from counts as the clothes. */
function hairLike(c: readonly number[], p: Palette): number {
  if (!p.hair || (p.clothTol && dist(p.hair, p.cloth) < p.clothTol * 1.5)) return 0;
  return 1 - smooth(HAIR_TOL, HAIR_TOL * 1.6, dist(c, p.hair));
}

/** How far the clothes go to one side of the middle of a row, and whether the body may go on past that. */
export interface Reach {
  /** Pixels from the middle to the last pixel of the clothes. -1 without clothes. */
  far: number;
  /** Pixels from the middle to the last pixel of the person, skin included. */
  edge: number;
  /** The row ends at the side of the photo there, or what comes next is not clearly background. */
  open: boolean;
}

/**
 * Row by row, how far the clothes go to each side of `cx`, following the person outward from the middle: through
 * what the matte is sure of, the clothes and the skin of the neck. `size` is the head, for how much background
 * must follow before the body counts as ended.
 */
export function clothesReach(rgba: ArrayLike<number>, alpha: ArrayLike<number>, w: number, y: number, cx: number, p: Palette, size: number): { left: Reach; right: Reach } {
  const color = (x: number): Rgb => {
    const i = (y * w + x) * 4;
    return [rgba[i] / 255, rgba[i + 1] / 255, rgba[i + 2] / 255];
  };
  const clear = Math.max(3, Math.round(size * 0.04));
  const walk = (dir: -1 | 1): Reach => {
    let far = -1;
    let edge = 0;
    let gap = 0;
    let x = Math.round(cx);
    for (; x >= 0 && x < w; x += dir) {
      const c = color(x);
      const a = alpha[y * w + x];
      const cl = clothLike(c, p) > 0.5;
      if (a >= SURE || cl || skinLike(c, p) > 0.5) {
        gap = 0;
        edge = Math.abs(x - cx);
        if (cl && hairLike(c, p) < 0.5) far = edge;
      } else if (++gap > 2) break;
    }
    if (x < 0 || x >= w) return { far, edge, open: true };
    // The body ended only if background, by the matte and by the color, follows for a while.
    let background = 0;
    let seen = 0;
    for (let k = 0; k < clear; k++, x += dir) {
      if (x < 0 || x >= w) break;
      seen++;
      if (alpha[y * w + x] < 0.25 && clothLike(color(x), p) < 0.3) background++;
    }
    return { far, edge, open: seen < clear || background < seen * 0.8 };
  };
  return { left: walk(-1), right: walk(1) };
}

const percentile = (values: number[], q: number) => {
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.floor(q * (s.length - 1))))];
};

/**
 * The shoulders for a head, fitted to what the photo shows: each side rises until it holds the clothes the photo
 * shows beside the neck, and where the photo shows the body ending before its side edge, the shoulder is no wider
 * than that at the bottom of the photo, so the drawn part starts where the photo stops.
 */
export function fitShoulders(rgba: ArrayLike<number>, alpha: ArrayLike<number>, w: number, h: number, head: BodyHead, size: number, p: Palette): Shoulders {
  const cx = head.chin[0];
  const drop = DROP * size;
  const round = ROUND * size;
  const base: Side = { neck: NECK * size, junction: head.chin[1] + JUNCTION * size, reach: REACH * size };
  const highest = head.chin[1] - HIGHEST * size;
  const lowest = head.chin[1] + LOWEST * size;
  const sides = { left: [] as number[], right: [] as number[] };
  const widest = { left: 0, right: 0 };
  const from = Math.max(0, Math.round(Math.max(head.mouthY, highest)));
  for (let y = from; y < h; y++) {
    const reach = clothesReach(rgba, alpha, w, y, cx, p, size);
    for (const key of ['left', 'right'] as const) {
      const e = reach[key].far;
      if (e <= base.neck + size * 0.02) continue;
      widest[key] = Math.max(widest[key], e);
      const depth = depthAt(Math.min(e, base.reach + round * 0.99), base.neck, base.reach, drop, round);
      sides[key].push(y - depth);
    }
  }
  // At the bottom of the photo: how wide the body is, when it ends before the side of the photo.
  const bottom = Math.max(0, h - 3);
  const last = clothesReach(rgba, alpha, w, h - 1, cx, p, size);
  const fit = (key: 'left' | 'right'): Side => {
    const side = { ...base };
    if (widest[key] > side.reach + round) side.reach = Math.min(REACH_MAX * size, widest[key] - round * 0.5);
    if (sides[key].length >= 3) side.junction = Math.min(side.junction, percentile(sides[key], 0.08));
    const { open, edge: seen } = last[key];
    // The photo stops on the neck: the drawn neck is as wide as the one the photo shows.
    if (!open && seen > 0 && h - 1 < side.junction) side.neck = clamp(seen, NECK_MIN * size, NECK_MAX * size);
    else if (!open && seen > side.neck && seen < side.reach) {
      // The body ends before the side: the shoulder is that wide at the bottom of the photo, no wider.
      side.junction = Math.max(side.junction, bottom - depthAt(seen, side.neck, side.reach, drop, round));
    }
    side.junction = clamp(side.junction, highest, lowest);
    return side;
  };
  return { cx, drop, round, left: fit('left'), right: fit('right') };
}

/** Cover of the body over a grid, with round corners and a clean edge. `x0`, `y0` is the place of the grid in the picture. */
export function bodyCover(s: Shoulders, w: number, h: number, x0: number, y0: number, size: number): Float32Array {
  const hard = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const py = y + y0;
    for (let x = 0; x < w; x++) {
      const px = x + x0;
      const side = px < s.cx ? s.left : s.right;
      const u = Math.abs(px - s.cx);
      const neck = clamp(side.neck + 0.5 - u, 0, 1);
      const below = clamp(py - topOf(u, side, s.drop, s.round) + 0.5, 0, 1);
      hard[y * w + x] = Math.max(neck, below);
    }
  }
  const r = Math.max(1, Math.round(size * OUTLINE_SOFT));
  const soft = boxBlur(hard, w, h, r);
  for (let i = 0; i < soft.length; i++) soft[i] = smooth(0.42, 0.58, soft[i]);
  return soft;
}

/** A number from 0 to 1 that looks random and is the same for the same pixel. */
function hash(x: number, y: number): number {
  let n = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

/**
 * Spread of brightness around its local mean, over pixels of the clothes in a band of rows, away from their
 * edges. The median, so a seam or a button does not count as grain.
 */
function grainOf(rgba: ArrayLike<number>, alpha: ArrayLike<number>, w: number, y0: number, y1: number, p: Palette): number {
  const spread: number[] = [];
  const luma = (i: number) => (0.2126 * rgba[i * 4] + 0.7152 * rgba[i * 4 + 1] + 0.0722 * rgba[i * 4 + 2]) / 255;
  const inside = (i: number) => alpha[i] >= 0.95 && clothLike([rgba[i * 4] / 255, rgba[i * 4 + 1] / 255, rgba[i * 4 + 2] / 255], p) >= 0.5;
  for (let y = Math.max(1, y0); y < y1 - 1; y += 2) {
    for (let x = 1; x < w - 1; x += 2) {
      const i = y * w + x;
      if (!inside(i) || !inside(i - 1) || !inside(i + 1) || !inside(i - w) || !inside(i + w)) continue;
      spread.push(Math.abs(luma(i) - (luma(i - 1) + luma(i + 1) + luma(i - w) + luma(i + w)) / 4));
    }
  }
  if (spread.length <= 30) return GRAIN_MIN * 2;
  // The median of the distance is 0.67 of the spread; against the mean of four neighbors it reads 1.1 times smaller.
  return clamp((percentile(spread, 0.5) / 0.6745) * 1.1, GRAIN_MIN, GRAIN_MAX);
}

/**
 * The color of each column from sums and counts of the person in it: averaged with its neighbors so no column
 * stands out, and where a column has nobody, the nearest one that has. `fallback` without anyone at all.
 */
export function columnProfile(sums: readonly Float32Array[], counts: Float32Array, w: number, reach: number, fallback: readonly number[]): Float32Array[] {
  const meanCount = boxBlur(counts, w, 1, reach);
  const planes = sums.map((plane) => {
    const m = boxBlur(plane, w, 1, reach);
    return Float32Array.from(m, (v, x) => (meanCount[x] > 0.05 ? v / meanCount[x] : NaN));
  });
  const valid = [...planes[0].keys()].filter((x) => !Number.isNaN(planes[0][x]));
  return planes.map((plane, c) => {
    if (!valid.length) return new Float32Array(w).fill(fallback[c]);
    const filled = Float32Array.from(plane);
    let k = 0;
    for (let x = 0; x < w; x++) {
      while (k + 1 < valid.length && Math.abs(valid[k + 1] - x) <= Math.abs(valid[k] - x)) k++;
      filled[x] = plane[valid[k]];
    }
    // One more pass, so the place where the filling starts is not a step.
    return boxBlur(filled, w, 1, reach);
  });
}

export interface Body {
  /** The cutout with the body completed, `w` by `h`. The picture starts `ox` pixels from its left. */
  rgba: Uint8ClampedArray;
  w: number;
  h: number;
  ox: number;
  /** Pixels of person drawn where the photo has none. */
  drawn: number;
}

/**
 * The cutout with the body completed. `photo` is the picture, `cut` the cutout of it with the matte as alpha, both
 * `w` by `h`; `head` is in pixels of the picture; `pads` is the room added left, right and below, where the frame
 * of a format goes past the photo.
 */
export function completeBody(photo: ArrayLike<number>, cut: Uint8ClampedArray, w: number, h: number, head: BodyHead, pads: Pads): Body {
  const pl = Math.max(0, Math.round(pads.left));
  const pr = Math.max(0, Math.round(pads.right));
  const pb = Math.max(0, Math.round(pads.bottom));
  const W = w + pl + pr;
  const H = h + pb;
  const out = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < h; y++) out.set(cut.subarray(y * w * 4, (y + 1) * w * 4), (y * W + pl) * 4);
  const size = Math.max(8, Math.hypot(head.chin[0] - head.crown[0], head.chin[1] - head.crown[1]));
  const alpha = new Float32Array(w * h);
  for (let i = 0; i < alpha.length; i++) alpha[i] = cut[i * 4 + 3] / 255;
  const p = paletteOf(photo, alpha, w, h, head, size);
  const s = fitShoulders(photo, alpha, w, h, head, size, p);

  // Below the mouth, the shape of the shoulders decides with the matte.
  const y0 = clamp(Math.floor(Math.min(head.mouthY, s.left.junction, s.right.junction)), 0, H);
  const rows = H - y0;
  if (rows <= 0) return { rgba: out, w: W, h: H, ox: pl, drawn: 0 };
  const cover = bodyCover(s, W, rows, -pl, y0, size);

  // In the photo: holes beside the neck close, loose bits of the color of the clothes outside the shoulders go.
  for (let y = y0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const o = (y * W + x + pl) * 4;
      const t = cover[(y - y0) * W + x + pl];
      const c = [photo[i * 4] / 255, photo[i * 4 + 1] / 255, photo[i * 4 + 2] / 255];
      const a = alpha[i];
      const person = Math.max(clothLike(c, p, 2), skinLike(c, p));
      let next = a;
      if (a < SURE && t < 1) next = a * (1 - (1 - t) * clothLike(c, p, 1.5) * (1 - hairLike(c, p)));
      const filled = t * person;
      if (filled > next) {
        next = filled;
        // Where the matte was unsure the cutout guessed the color: the photo knows it. Half way to the clothes, so
        // a wall a shade off the clothes does not draw a line on them.
        if (a < SURE) {
          const k = 0.5 * (1 - a / SURE) * clothLike(c, p, 2);
          for (let ch = 0; ch < 3; ch++) out[o + ch] = Math.round((c[ch] + (p.cloth[ch] - c[ch]) * k) * 255);
        }
      }
      out[o + 3] = Math.round(next * 255);
    }
  }

  // The colors at the bottom of the photo, column by column, the clothes apart from the skin of the neck, each
  // smoothed so no column stands out.
  const bandTop = Math.max(y0, Math.round(Math.max(h - BAND * size, head.chin[1] + 0.03 * size)));
  const clothSums = [new Float32Array(w), new Float32Array(w), new Float32Array(w)];
  const skinSums = [new Float32Array(w), new Float32Array(w), new Float32Array(w)];
  const clothCounts = new Float32Array(w);
  const skinCounts = new Float32Array(w);
  for (let y = bandTop; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * W + x + pl) * 4;
      if (out[o + 3] < 230) continue;
      const c = [out[o] / 255, out[o + 1] / 255, out[o + 2] / 255];
      const isSkin = skinLike(c, p) > 0.5;
      if (!isSkin && clothLike(c, p, 1.5) < 0.5) continue;
      const sums = isSkin ? skinSums : clothSums;
      for (let ch = 0; ch < 3; ch++) sums[ch][x] += c[ch];
      (isSkin ? skinCounts : clothCounts)[x]++;
    }
  }
  const reach = Math.max(1, Math.round(size * 0.05));
  const clothProfile = columnProfile(clothSums, clothCounts, w, reach, p.cloth);
  const skinProfile = columnProfile(skinSums, skinCounts, w, reach, p.skin ?? p.cloth);
  // Where the photo shows the neck, under the chin, more skin than clothes.
  const skinShare = boxBlur(Float32Array.from(skinCounts, (v, x) => v / Math.max(1, v + clothCounts[x])), w, 1, reach);
  const at = (profile: Float32Array[], x: number): Rgb => {
    const i = clamp(x, 0, w - 1);
    return [profile[0][i], profile[1][i], profile[2][i]];
  };
  const grain = grainOf(photo, alpha, w, bandTop, h, p);
  const seam = Math.max(2, Math.round(SEAM * size));
  const toClothes = TO_CLOTHES * size;

  // Past the photo: the body. The neck goes on where the photo shows it, down to a round neckline; the rest is
  // the clothes, in the colors the photo shows, turning to their middle color further down, with their grain.
  let drawn = 0;
  for (let y = y0; y < H; y++) {
    for (let X = 0; X < W; X++) {
      const x = X - pl;
      if (x >= 0 && x < w && y < h) continue;
      const t = cover[(y - y0) * W + X];
      if (t <= 0) continue;
      const below = Math.max(0, y - (h - 1));
      const aside = x < 0 ? -x : x >= w ? x - w + 1 : 0;
      const k = smooth(0, toClothes, below);
      const col = at(clothProfile, x);
      const base = [col[0] + (p.cloth[0] - col[0]) * k, col[1] + (p.cloth[1] - col[1]) * k, col[2] + (p.cloth[2] - col[2]) * k];
      const side = x < s.cx ? s.left : s.right;
      const u = Math.abs(x - s.cx);
      const neckline = side.junction + NECKLINE * size * (1 - (u / side.neck) ** 2);
      const onNeck = skinShare[clamp(x, 0, w - 1)] > 0.5 ? smooth(-1.5, 1.5, side.neck - u) * smooth(-1.5, 1.5, neckline - y) : 0;
      if (onNeck > 0) {
        const sk = at(skinProfile, x);
        for (let ch = 0; ch < 3; ch++) base[ch] += (sk[ch] - base[ch]) * onNeck;
      }
      // Grain: a little noise, a touch blurred, the size of the grain of the photo.
      const n = (hash(X, y) + hash(X + 1, y) + hash(X, y + 1) + hash(X + 1, y + 1)) / 4 - 0.5;
      const g = (n * grain) / 0.144;
      // Next to the photo, its own pixels go on, mirrored, and fade into the drawn color.
      const edge = Math.max(below, aside);
      let mix = 0;
      let mirror: number[] | null = null;
      if (edge <= seam) {
        const mx = x < 0 ? Math.min(w - 1, -x - 1) : x >= w ? Math.max(0, 2 * w - 1 - x) : x;
        const my = y >= h ? Math.max(0, 2 * h - 1 - y) : y;
        const mo = (my * W + mx + pl) * 4;
        if (out[mo + 3] >= 230) {
          mirror = [out[mo] / 255, out[mo + 1] / 255, out[mo + 2] / 255];
          mix = (1 - edge / (seam + 1)) ** 2;
        }
      }
      const o = (y * W + X) * 4;
      for (let ch = 0; ch < 3; ch++) {
        const drawnColor = base[ch] + g;
        const v = mirror ? mirror[ch] * mix + drawnColor * (1 - mix) : drawnColor;
        out[o + ch] = Math.round(clamp(v, 0, 1) * 255);
      }
      out[o + 3] = Math.round(t * 255);
      if (t > 0.5) drawn++;
    }
  }
  return { rgba: out, w: W, h: H, ox: pl, drawn };
}
