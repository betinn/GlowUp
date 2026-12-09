/**
 * What the document photo tool reads in a face, and the hints it gives from that. A hint never blocks: the
 * person may know better, and a hint only says what to do to get a photo the office takes. Plain numbers, so
 * every hint can be tested.
 */

import type { Face } from '../face/scan';
import { CHIN } from '../face/scan';
import { fillPolygon } from '../face/mask';
import type { Head, Pt } from './frame';
import { DPI, type IdFormat } from './formats';

/**
 * Where the top of the head is when no matte says it yet: above the top of the outline of the face by this
 * share of the outline's height. The outline of the landmark model stops on the forehead.
 */
export const CROWN_GUESS = 0.32;
/** A matte may put the top of the hair between these shares of the outline above its top. */
export const CROWN_MIN = 0.12;
export const CROWN_MAX = 0.75;

/** Height over width of an eye below which it reads as closed. Open eyes measure from about 0.2 to 0.35. */
export const EYE_CLOSED = 0.11;
/** Turn of the head, in degrees, past which the hint asks to look straight. */
export const TILT_LIMIT = 8;
/**
 * The nose off the middle of the eyes by this share of the distance between them: the face is turned. A face
 * looking at the camera stays within a few percent.
 */
export const TURN_LIMIT = 0.16;
/** One cheek this much darker than the other, as a share of the brighter one: light from one side. */
export const SIDE_LIGHT = 0.24;
/** A head with fewer pixels than this share of what the file needs comes out soft when printed. */
export const SMALL_HEAD = 0.85;
/**
 * Gap between the lips over the width of the mouth, in pixels, above which the mouth is open or shows teeth.
 * A closed mouth measures under 0.03; a smile with teeth, 0.15 and up.
 */
export const MOUTH_OPEN = 0.08;

export type HintId = 'none' | 'many' | 'small' | 'crown' | 'shoulders' | 'eyes' | 'mouth' | 'tilt' | 'turn' | 'light' | 'redeye' | 'size' | 'away';

export interface Hint {
  id: HintId;
  text: string;
}

const avg = (points: readonly Pt[]): Pt => {
  let x = 0;
  let y = 0;
  for (const p of points) {
    x += p[0];
    y += p[1];
  }
  return [x / Math.max(1, points.length), y / Math.max(1, points.length)];
};

const toPx = (p: Pt, w: number, h: number): Pt => [p[0] * w, p[1] * h];
const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** The middle of each eye, left of the picture first, in pixels. The iris when the model found one. */
export function eyeCenters(face: Face, w: number, h: number): [Pt, Pt] {
  const centers = face.parts.eyes.map((eye, i) => {
    const iris = face.parts.irises[i];
    return toPx(avg(iris?.length ? iris : eye), w, h);
  });
  const [a, b] = centers.length >= 2 ? centers : [toPx([face.box.x + face.box.w * 0.3, face.box.y + face.box.h * 0.4], w, h), toPx([face.box.x + face.box.w * 0.7, face.box.y + face.box.h * 0.4], w, h)];
  return a[0] <= b[0] ? [a, b] : [b, a];
}

/** The head of a face, in pixels. `crown` is the top of the hair when a matte found it; otherwise a guess. */
export function headOf(face: Face, w: number, h: number, crown?: Pt): Head {
  const eyes = eyeCenters(face, w, h);
  const chin = toPx(face.outline[CHIN] ?? [face.box.x + face.box.w / 2, face.box.y + face.box.h], w, h);
  return { eyes, chin, crown: crown ?? guessCrown(face, w, h) };
}

/** The top of the outline, raised along the line from the chin through it. */
export function guessCrown(face: Face, w: number, h: number): Pt {
  const top = toPx(face.outline[0], w, h);
  const chin = toPx(face.outline[CHIN], w, h);
  return [top[0] + (top[0] - chin[0]) * CROWN_GUESS, top[1] + (top[1] - chin[1]) * CROWN_GUESS];
}

/**
 * The top of the hair in a matte: going up from the top of the outline of the face, along the middle of the
 * face, the last row where the person still covers part of a band as wide as half the face. `alpha` is the matte
 * from 0 to 255 over `area` of the photo, at `aw` by `ah`. Null when the matte says nothing useful there.
 */
export function crownFromMatte(face: Face, w: number, h: number, alpha: Uint8Array, aw: number, ah: number, area: { x: number; y: number; w: number; h: number }): Pt | null {
  const top = toPx(face.outline[0], w, h);
  const chin = toPx(face.outline[CHIN], w, h);
  const span = dist(top, chin);
  if (span < 1) return null;
  const up: Pt = [(top[0] - chin[0]) / span, (top[1] - chin[1]) / span];
  const across: Pt = [-up[1], up[0]];
  const half = (face.box.w * w) / 4;
  const kx = aw / area.w;
  const ky = ah / area.h;
  const covered = (d: number) => {
    let inside = 0;
    let seen = 0;
    for (let s = -half; s <= half; s += Math.max(1, half / 12)) {
      const px = top[0] + up[0] * d + across[0] * s;
      const py = top[1] + up[1] * d + across[1] * s;
      const ax = Math.floor((px - area.x) * kx);
      const ay = Math.floor((py - area.y) * ky);
      if (ax < 0 || ay < 0 || ax >= aw || ay >= ah) continue;
      seen++;
      if (alpha[ay * aw + ax] > 127) inside++;
    }
    return seen ? inside / seen : -1;
  };
  const step = Math.max(1, span / 200);
  let last = -1;
  for (let d = CROWN_MIN * span; d <= CROWN_MAX * span; d += step) {
    const c = covered(d);
    if (c < 0) break;
    if (c >= 0.2) last = d;
    else if (last >= 0 && d - last > span * 0.04) break;
  }
  if (last < 0) return null;
  return [top[0] + up[0] * last, top[1] + up[1] * last];
}

/** Height over width of each eye: the middle of the lids against the corners. */
export function eyeOpenness(face: Face): number[] {
  return face.parts.eyes.map((eye) => {
    if (eye.length < 16) return 1;
    const width = dist(eye[0], eye[8]);
    return width > 0 ? dist(eye[4], eye[12]) / width : 1;
  });
}

/** Gap between the inner lips at the middle over the width of the mouth, in pixels. Zero without lips. */
export function mouthGap(face: Face, w: number, h: number): number {
  const lips = face.parts.innerLips;
  if (!lips || lips.length < 16) return 0;
  const width = dist(toPx(lips[0], w, h), toPx(lips[10], w, h));
  return width > 0 ? dist(toPx(lips[5], w, h), toPx(lips[15], w, h)) / width : 0;
}

/** How far the nose is from the middle of the eyes, across, as a share of the distance between the eyes. */
export function turnOf(face: Face, w: number, h: number): number {
  const nose = face.parts.marks?.noseTip;
  if (!nose) return 0;
  const [a, b] = eyeCenters(face, w, h);
  const eyes = dist(a, b);
  if (eyes < 1) return 0;
  const along: Pt = [(b[0] - a[0]) / eyes, (b[1] - a[1]) / eyes];
  const m: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const n = toPx(nose, w, h);
  return Math.abs((n[0] - m[0]) * along[0] + (n[1] - m[1]) * along[1]) / eyes;
}

/**
 * How much darker one cheek is than the other, from 0 to 1. `luma` is the brightness of the box of the face at
 * `lw` by `lh`. Zero when the face has no cheeks to compare.
 */
export function sideLight(face: Face, luma: Float32Array, lw: number, lh: number): number {
  const cheeks = face.parts.cheeks;
  if (!cheeks || cheeks.length < 2) return 0;
  const box = face.box;
  const means = cheeks.slice(0, 2).map((cheek) => {
    const poly = cheek.map(([x, y]) => [((x - box.x) / box.w) * lw, ((y - box.y) / box.h) * lh] as const);
    const cover = fillPolygon(poly, lw, lh);
    let sum = 0;
    let weight = 0;
    for (let i = 0; i < cover.length; i++) {
      sum += cover[i] * luma[i];
      weight += cover[i];
    }
    return weight > 0 ? sum / weight : 0;
  });
  const bright = Math.max(means[0], means[1]);
  return bright > 0 ? Math.abs(means[0] - means[1]) / bright : 0;
}

/** What the hints are made from. */
export interface Reading {
  faces: number;
  /** The head in pixels of the original, chin to the top of the hair, and what the printed head needs. */
  headPx: number;
  format: IdFormat;
  /** The top of the hair touches the top edge of the photo. */
  crownCut: boolean;
  openness: number[];
  /** See `mouthGap`. */
  mouth: number;
  /** Degrees. */
  tilt: number;
  turn: number;
  light: number;
  /** Eyes with a red pupil. */
  redEyes?: number;
}

/** Pixels of the head in the printed file. */
export const headNeeded = (format: IdFormat, dpi = DPI) => (format.heightMm * format.head.target * dpi) / 25.4;

/** Without a face there is no document photo: the one hint that keeps the files from downloading. */
export const NO_FACE: Hint = { id: 'none', text: 'Não achei um rosto nesta foto, então não dá para baixar. Escolha uma foto de frente, com o rosto todo à mostra.' };

/** The hints, most important first. */
export function hints(r: Reading): Hint[] {
  if (r.faces === 0) return [NO_FACE];
  const out: Hint[] = [];
  if (r.crownCut) out.push({ id: 'crown', text: 'O alto da cabeça ficou fora da foto. Tire outra com um espaço acima do cabelo.' });
  if (r.redEyes) out.push({ id: 'redeye', text: 'O flash deixou o olho vermelho, e foto com olho vermelho é recusada. Corrija aqui ou tire outra sem flash.' });
  if (r.openness.length && Math.min(...r.openness) < EYE_CLOSED) out.push({ id: 'eyes', text: 'Parece que os olhos estão fechados. Tire outra com os olhos bem abertos.' });
  if (r.mouth > MOUTH_OPEN) out.push({ id: 'mouth', text: 'A boca está aberta ou mostrando os dentes, e assim a foto pode ser recusada. Tire outra de boca fechada e rosto sério.' });
  if (r.turn > TURN_LIMIT) out.push({ id: 'turn', text: 'O rosto está virado para o lado. Olhe reto para a câmera.' });
  if (Math.abs(r.tilt) > TILT_LIMIT) out.push({ id: 'tilt', text: 'A cabeça estava inclinada e eu endireitei a foto. Se puder, tire outra com a cabeça reta.' });
  if (r.light > SIDE_LIGHT) out.push({ id: 'light', text: 'A luz bate só de um lado do rosto. Fique de frente para a janela ou para a lâmpada.' });
  if (r.headPx < headNeeded(r.format) * SMALL_HEAD) out.push({ id: 'small', text: 'O rosto está pequeno nesta foto e pode sair borrado no papel. Chegue mais perto da câmera.' });
  if (r.faces > 1) out.push({ id: 'many', text: 'Achei mais de um rosto e usei o maior. Na foto de documento, só você.' });
  return out;
}

/** Share of the frame, below the chin, where the clothes are drawn on, past which the hint about them shows. */
export const MADE_UP_SHARE = 0.03;

/**
 * The hint about clothes drawn on below a photo that ends close under the chin, or null when the photo shows
 * enough of them. `share` is the part of the frame they cover. Some offices refuse an edited photo: it says so.
 */
export function clothesHint(format: IdFormat, share: number): Hint | null {
  if (share < MADE_UP_SHARE) return null;
  const why = 'A foto acaba logo abaixo do queixo, então completei a roupa e os ombros.';
  return {
    id: 'shoulders',
    text: format.noEdits
      ? `${why} O consulado dos EUA pode recusar foto editada: tire outra foto mostrando os ombros.`
      : `${why} Para ficar natural e sem risco de recusa, tire outra foto mostrando os ombros.`,
  };
}

/** Below this share of the longest side of the photo, a face is small for a document photo. */
export const FACE_SHARE_MIN = 0.08;
/** A face is taller than wide: its box, in pixels, over this. */
export const FACE_ASPECT_MIN = 1.02;
/** Degrees a face may lean and still read as a face meant for a document photo. */
export const FACE_TILT_MAX = 20;
/** Turned further than this, see `turnOf`, it is a profile. */
export const FACE_TURN_MAX = 0.35;

/**
 * Whether what the detector found reads as the face of a document photo. On a screenshot, a drawing or a
 * crowd it finds small, wide, leaning "faces"; one oddity happens in a real photo, two together do not.
 */
export function plausibleFace(face: Face, w: number, h: number): boolean {
  const bw = face.box.w * w;
  const bh = face.box.h * h;
  const [a, b] = eyeCenters(face, w, h);
  const tilt = Math.abs((Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI);
  const odd = [Math.max(bw, bh) / Math.max(w, h) < FACE_SHARE_MIN, bh / Math.max(1, bw) < FACE_ASPECT_MIN, tilt > FACE_TILT_MAX, turnOf(face, w, h) > FACE_TURN_MAX];
  return odd.filter(Boolean).length < 2;
}

/**
 * The faces a document photo is made from: the plausible ones, the largest first. Another face counts only when
 * it is at least half as wide as the largest, as a person beside, not a picture on the wall behind.
 */
export function documentFaces(faces: readonly Face[], w: number, h: number): Face[] {
  const real = faces.filter((f) => plausibleFace(f, w, h)).sort((p, q) => q.box.w * q.box.h * w * h - p.box.w * p.box.h * w * h);
  if (!real.length) return [];
  const big = real[0].box.w * real[0].box.h;
  return real.filter((f) => f.box.w * f.box.h >= big * 0.25);
}
