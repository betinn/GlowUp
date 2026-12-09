/**
 * Where the document photo sits in the original: a rectangle of the format, turned so the eyes are level, with
 * the head at the size and the height the format asks. Plain numbers and no browser APIs, so it can be tested.
 *
 * Points are in pixels of the original photo. The frame is its middle, its angle and its height in those pixels:
 * the width follows from the format.
 */

import type { IdFormat } from './formats';
import { aspectOf } from './formats';

export type Pt = readonly [number, number];

export interface Frame {
  cx: number;
  cy: number;
  /** Turn of the line of the eyes in the original, in radians. The photo is turned back by this much. */
  angle: number;
  /** Height of the frame, in pixels of the original. */
  height: number;
}

/** What the framing reads in a face, in pixels of the original. */
export interface Head {
  /** Middle of each eye, left of the picture first. */
  eyes: readonly [Pt, Pt];
  chin: Pt;
  /** Top of the head, hair included. */
  crown: Pt;
}

const sub = (a: Pt, b: Pt): Pt => [a[0] - b[0], a[1] - b[1]];
const dot = (a: Pt, b: Pt) => a[0] * b[0] + a[1] * b[1];
const mid = (a: Pt, b: Pt): Pt => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

/** The direction along the eyes and the one down the face, for a turn of `angle`. */
export function axes(angle: number): { along: Pt; down: Pt } {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return { along: [c, s], down: [-s, c] };
}

/** Turn of the line from the left eye to the right one. */
export function eyeAngle(eyes: readonly [Pt, Pt]): number {
  const [a, b] = eyes[0][0] <= eyes[1][0] ? eyes : [eyes[1], eyes[0]];
  return Math.atan2(b[1] - a[1], b[0] - a[0]);
}

/**
 * The frame with the head at `headShare` of the height and its top `topShare` below the top edge: eyes level and
 * the face in the middle. When the format fixes the height of the eyes, the frame slides until they are inside.
 */
export function frameFor(head: Head, format: IdFormat, headShare = format.head.target, topShare = format.top.target): Frame {
  const angle = eyeAngle(head.eyes);
  const { along, down } = axes(angle);
  const center = mid(head.eyes[0], head.eyes[1]);
  const crownT = dot(sub(head.crown, center), down);
  const chinT = dot(sub(head.chin, center), down);
  const headPx = Math.max(1, chinT - crownT);
  const height = headPx / headShare;
  let topT = crownT - topShare * height;
  if (format.eyes) {
    // Height of the eyes from the bottom edge, as a share: 1 minus their distance from the top.
    const eyesFromBottom = 1 - (0 - topT) / height;
    if (eyesFromBottom < format.eyes.min) topT = -(1 - format.eyes.min) * height;
    else if (eyesFromBottom > format.eyes.max) topT = -(1 - format.eyes.max) * height;
  }
  const middleT = topT + height / 2;
  // Across, the middle of the face: halfway between the eyes, and halfway to the chin's side when it turns.
  const acrossT = dot(sub(head.chin, center), along) / 2;
  return {
    cx: center[0] + down[0] * middleT + along[0] * acrossT,
    cy: center[1] + down[1] * middleT + along[1] * acrossT,
    angle,
    height,
  };
}

/** Steps tried between the target of a rule and its limit, when the photo ends too soon. */
const FIT_STEPS = 6;

/** The bottom edge of the frame stays inside a photo `h` pixels high, give or take a pixel. */
export function bottomInside(frame: Frame, aspect: number, h: number): boolean {
  for (let i = 0; i <= 8; i++) if (fromFrame(frame, aspect, [i / 8, 1])[1] > h + 1) return false;
  return true;
}

/**
 * The frame the format asks for: the head at its target share of the height and the top of the head at its
 * target distance from the top edge. A photo that ends close below the chin would leave the bottom of the frame
 * empty, so with `photoH`, the height of the photo, the frame first gives up room above the head and then makes
 * the head larger, each only as far as the rule allows, until the bottom edge is inside the photo. If nothing
 * inside the rule fits, the target wins.
 */
export function autoFrame(head: Head, format: IdFormat, photoH?: number): Frame {
  const best = frameFor(head, format);
  if (photoH === undefined || bottomInside(best, aspectOf(format), photoH)) return best;
  const tries: { frame: Frame; cost: number }[] = [];
  for (let i = 0; i <= FIT_STEPS; i++) {
    for (let j = 0; j <= FIT_STEPS; j++) {
      if (!i && !j) continue;
      const headShare = format.head.target + ((format.head.max - format.head.target) * i) / FIT_STEPS;
      const topShare = format.top.target - ((format.top.target - format.top.min) * j) / FIT_STEPS;
      // Less room above costs less than a larger head: the head is what an office measures.
      tries.push({ frame: frameFor(head, format, headShare, topShare), cost: (i / FIT_STEPS) * 1.5 + j / FIT_STEPS });
    }
  }
  tries.sort((a, b) => a.cost - b.cost);
  return tries.find((t) => bottomInside(t.frame, aspectOf(format), photoH))?.frame ?? best;
}

/** Where a point of the original lands in the frame, from 0 to 1 across and down. */
export function toFrame(frame: Frame, aspect: number, p: Pt): Pt {
  const { along, down } = axes(frame.angle);
  const d = sub(p, [frame.cx, frame.cy]);
  return [0.5 + dot(d, along) / (frame.height * aspect), 0.5 + dot(d, down) / frame.height];
}

/** The point of the original at a place of the frame, from 0 to 1 across and down. */
export function fromFrame(frame: Frame, aspect: number, uv: Pt): Pt {
  const { along, down } = axes(frame.angle);
  const a = (uv[0] - 0.5) * frame.height * aspect;
  const b = (uv[1] - 0.5) * frame.height;
  return [frame.cx + along[0] * a + down[0] * b, frame.cy + along[1] * a + down[1] * b];
}

/** How the head sits in a frame, as shares of its height: what the format rules measure. */
export function measure(frame: Frame, aspect: number, head: Head): { head: number; top: number; eyes: number } {
  const crown = toFrame(frame, aspect, head.crown)[1];
  const chin = toFrame(frame, aspect, head.chin)[1];
  const eyes = (toFrame(frame, aspect, head.eyes[0])[1] + toFrame(frame, aspect, head.eyes[1])[1]) / 2;
  return { head: chin - crown, top: crown, eyes: 1 - eyes };
}

/**
 * The 2D transform that draws the original into an output of `outH` pixels of height: a, b, c, d, e, f as
 * `setTransform` and CSS `matrix()` take them, mapping pixels of the original to pixels of the output.
 */
export function frameMatrix(frame: Frame, aspect: number, outH: number): [number, number, number, number, number, number] {
  const s = outH / frame.height;
  const c = Math.cos(-frame.angle) * s;
  const n = Math.sin(-frame.angle) * s;
  const outW = outH * aspect;
  // p' = R(-angle) * s * (p - center) + out/2
  const e = outW / 2 - (c * frame.cx - n * frame.cy);
  const f = outH / 2 - (n * frame.cx + c * frame.cy);
  return [c, n, -n, c, e, f];
}

/** Moves the frame by a drag of `dx`, `dy` pixels on a view `viewH` pixels high: the photo follows the finger. */
export function pan(frame: Frame, dx: number, dy: number, viewH: number): Frame {
  const k = frame.height / viewH;
  const { along, down } = axes(frame.angle);
  return {
    ...frame,
    cx: frame.cx - (along[0] * dx + down[0] * dy) * k,
    cy: frame.cy - (along[1] * dx + down[1] * dy) * k,
  };
}

/** Limits of zoom against the automatic framing: from showing more to a closer look. */
export const ZOOM_OUT = 1.8;
export const ZOOM_IN = 2.2;

/**
 * Brings the photo closer by `factor` (more than 1 is closer), holding still the point of the view at `uv`. The
 * height stays within the limits around `base`, the height of the automatic framing.
 */
export function zoom(frame: Frame, factor: number, uv: Pt, aspect: number, base: number): Frame {
  const height = Math.min(base * ZOOM_OUT, Math.max(base / ZOOM_IN, frame.height / factor));
  const held = fromFrame(frame, aspect, uv);
  const next = { ...frame, height };
  const moved = fromFrame(next, aspect, uv);
  return { ...next, cx: next.cx + held[0] - moved[0], cy: next.cy + held[1] - moved[1] };
}

/** Turns the frame around its middle. The photo turns the other way. */
export const turn = (frame: Frame, angle: number): Frame => ({ ...frame, angle });

/** The frame that shows the whole of a `w` by `h` area at once, before a face is found. */
export function wholeFrame(w: number, h: number, aspect: number): Frame {
  return { cx: w / 2, cy: h / 2, angle: 0, height: Math.max(h, w / aspect) };
}

/** Corners of the frame in the original. */
export function frameCorners(frame: Frame, aspect: number): Pt[] {
  return [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ].map((uv) => fromFrame(frame, aspect, uv as unknown as Pt));
}

/** Share of the frame, from its edges, that falls outside a `w` by `h` photo on each side: top, right, bottom, left. */
export function outside(frame: Frame, aspect: number, w: number, h: number): { top: number; bottom: number; side: number } {
  const steps = 16;
  let top = 0;
  let bottom = 0;
  let side = 0;
  const inPhoto = (p: Pt) => p[0] >= 0 && p[1] >= 0 && p[0] <= w && p[1] <= h;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    if (!inPhoto(fromFrame(frame, aspect, [t, 0]))) top++;
    if (!inPhoto(fromFrame(frame, aspect, [t, 1]))) bottom++;
    if (!inPhoto(fromFrame(frame, aspect, [0, t])) || !inPhoto(fromFrame(frame, aspect, [1, t]))) side++;
  }
  return { top: top / (steps + 1), bottom: bottom / (steps + 1), side: side / (steps + 1) };
}

/**
 * Share of the frame that lies outside the photo below the line `fromY`: where the body is drawn on, not seen.
 * Above that line, outside the photo is only background.
 */
export function madeUpShare(frame: Frame, aspect: number, w: number, h: number, fromY: number): number {
  const steps = 24;
  let out = 0;
  for (let i = 0; i < steps; i++) {
    for (let j = 0; j < steps; j++) {
      const [x, y] = fromFrame(frame, aspect, [(i + 0.5) / steps, (j + 0.5) / steps]);
      if (y > fromY && (x < 0 || x > w || y > h)) out++;
    }
  }
  return out / (steps * steps);
}

/** Aspect of a format, here so the screen needs one import. */
export { aspectOf };

/** Width of a head against its height, chin to the top of the hair, for the guide drawn over the photo. */
const HEAD_WIDTH = 0.74;

/**
 * Where the head should be in the format, as an oval in shares of the frame: middle across and down, and the
 * half width and half height. It is drawn over the photo and over the camera, as the place to fit the face.
 */
export function guideOval(format: IdFormat): { cx: number; cy: number; rx: number; ry: number } {
  const ry = format.head.target / 2;
  return { cx: 0.5, cy: format.top.target + ry, rx: (ry * HEAD_WIDTH) / aspectOf(format), ry };
}
