/**
 * The work of the document photo tool, on the side of the page: the detector finds the face, a worker cuts the
 * person out, and canvases draw the photo and the sheet at print size. The models are files of this site that
 * download once, as soon as the person shows they want a photo. The photo never leaves the device.
 */

import { loadDetector, FaceScan, MODEL_BYTES, WASM_BYTES } from '../../core/face/detector';
import type { Face } from '../../core/face/scan';
import { matteSize } from '../../core/light/models';
import type { SourceImage } from '../../core/source';
import { frameCorners, frameFor, frameMatrix, type Frame, type Head } from '../../core/idphoto/frame';
import { aspectOf, DPI, ID_FORMATS, mmToPx, type IdFormat } from '../../core/idphoto/formats';
import type { BodyHead, Pads } from '../../core/idphoto/body';
import { withDpi } from '../../core/idphoto/jpeg';
import { planSheet, sheetPixels, MARK_WIDTH_MM } from '../../core/idphoto/sheet';
import type { CutAnswer, CutAsk, Shot } from '../../core/idphoto/idphoto.worker';
import { download } from '../download';
import { MATTE_MODEL_BYTES } from '../scenemodels';
import { FILL_RUNTIME_BYTES } from '../fill.svelte';

export interface Area {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The part of the photo around the head, as the screen draws it and the cutout covers it. */
export interface Region extends Area {
  /** Pixels of the picture of the region per pixel of the photo. */
  scale: number;
}

/** Side of the region around the head, as multiples of the size of the face: room for the shoulders and for zooming out. */
const REGION_SPAN = 4.2;
/** The region reaches further below the face than above it, where the shoulders are. */
const REGION_DROP = 0.45;
/** Longest side of the picture of the region. Plenty for a 5x7 at 300 dpi, light enough for a phone. */
const REGION_SIDE = 1600;

/** JPEG quality of the files: high, as a print shop wants. */
export const QUALITY = 0.95;

/** Everything the tool downloads on the first photo, for the bar. Sizes after decompression. */
const TOTAL_BYTES = WASM_BYTES + MODEL_BYTES + MATTE_MODEL_BYTES + FILL_RUNTIME_BYTES;

let worker: Worker | null = null;
let loading: Promise<void> | null = null;
let asks = 0;
const waiting = new Map<number, (answer: CutAnswer) => void>();

function drop(): void {
  worker?.terminate();
  worker = null;
  loading = null;
}

function ask(message: CutAsk, transfer: Transferable[], step?: (done: number) => void): Promise<CutAnswer> {
  return new Promise((resolve) => {
    waiting.set(message.id, (answer) => {
      if (answer.kind === 'step') {
        step?.(answer.done);
        return;
      }
      waiting.delete(message.id);
      resolve(answer);
    });
    worker!.postMessage(message, transfer);
  });
}

/** Share of the bytes that arrived, and who wants to know. */
let arrived = 0;
const listeners = new Set<(fraction: number) => void>();

/**
 * Downloads and starts the face detector and the cutout, once: a second call while the first is on its way
 * waits for the same download. `progress` gets the share of the bytes that arrived. The two parts download side
 * by side; a failed attempt can be tried again.
 */
export function loadModels(progress: (fraction: number) => void = () => undefined): Promise<void> {
  listeners.add(progress);
  progress(arrived);
  if (loading) return loading.finally(() => listeners.delete(progress));
  let face = 0;
  let cut = 0;
  const tell = () => {
    arrived = Math.min(1, face + cut);
    for (const l of listeners) l(arrived);
  };
  const faceShare = (WASM_BYTES + MODEL_BYTES) / TOTAL_BYTES;
  const detector = loadDetector(
    (f) => {
      face = f * faceShare;
      tell();
    },
    () => undefined,
  );
  const cutter = (async () => {
    const [{ default: matteUrl }, { default: runtimeUrl }] = await Promise.all([import('../../core/light/modnet.onnx?url'), import('onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url')]);
    let received = 0;
    const count = (bytes: number) => {
      received += bytes;
      cut = received / TOTAL_BYTES;
      tell();
    };
    const [matte, runtime] = await Promise.all([download(matteUrl, count), download(runtimeUrl, count)]);
    const w = new Worker(new URL('../../core/idphoto/idphoto.worker.ts', import.meta.url), { type: 'module' });
    worker = w;
    w.onmessage = (event: MessageEvent<CutAnswer>) => waiting.get(event.data.id)?.(event.data);
    w.onerror = (event) => {
      if (worker === w) drop();
      for (const answer of [...waiting.values()]) answer({ id: -1, kind: 'failed', message: event.message || 'worker-failed' });
    };
    const answer = await ask({ id: ++asks, kind: 'load', matte, runtime }, [matte, runtime]);
    if (answer.kind !== 'loaded') throw new Error(answer.kind === 'failed' ? answer.message : 'load-failed');
  })();
  const all = Promise.all([detector, cutter]).then(() => undefined);
  loading = all;
  all.catch(() => {
    arrived = 0;
    drop();
  });
  return all.finally(() => listeners.delete(progress));
}

/** The models are loaded: a photo goes straight to the face and the cutout. */
export const modelsReady = () => worker !== null && arrived >= 1;

/** The faces of a photo, the largest first. */
export async function findFaces(source: SourceImage): Promise<Face[]> {
  const scan = new FaceScan(source);
  await scan.run(
    () => undefined,
    () => false,
  );
  return [...scan.faces].sort((a, b) => b.box.w * b.box.h - a.box.w * a.box.h);
}

/** The region around a face, inside the photo. Without a face, the whole photo. */
export function regionOf(source: SourceImage, face: Face | null): Region {
  let x = 0;
  let y = 0;
  let w = source.w;
  let h = source.h;
  if (face) {
    const size = Math.max(face.box.w * source.w, face.box.h * source.h);
    const side = size * REGION_SPAN;
    const cx = (face.box.x + face.box.w / 2) * source.w;
    const cy = (face.box.y + face.box.h / 2) * source.h + size * REGION_DROP;
    x = Math.max(0, Math.round(cx - side / 2));
    y = Math.max(0, Math.round(cy - side / 2));
    w = Math.min(source.w, Math.round(cx + side / 2)) - x;
    h = Math.min(source.h, Math.round(cy + side / 2)) - y;
  }
  const scale = Math.min(1, REGION_SIDE / Math.max(w, h));
  return { x, y, w, h, scale };
}

/** The middle of a face in pixels of the picture of a region. */
export function seedOf(face: Face | null, source: SourceImage, region: Region): { x: number; y: number } | null {
  if (!face) return null;
  const cx = (face.box.x + face.box.w / 2) * source.w;
  const cy = (face.box.y + face.box.h / 2) * source.h;
  return { x: (cx - region.x) * region.scale, y: (cy - region.y) * region.scale };
}

/** The region as a picture, at its own scale. */
export function drawRegion(source: SourceImage, region: Region): OffscreenCanvas {
  return source.draw(region.x, region.y, region.w, region.h, Math.max(1, Math.round(region.w * region.scale)), Math.max(1, Math.round(region.h * region.scale)));
}

function shotOf(canvas: OffscreenCanvas, w: number, h: number): Shot {
  const small = new OffscreenCanvas(w, h);
  const c = small.getContext('2d')!;
  c.imageSmoothingEnabled = true;
  c.imageSmoothingQuality = 'high';
  c.drawImage(canvas, 0, 0, w, h);
  return { rgba: c.getImageData(0, 0, w, h).data.buffer as ArrayBuffer, w, h };
}

/**
 * The person of the region, cut out: a picture of the region with the background clear and the colors of the
 * edge cleaned. `seed` is a point of the face in pixels of the picture: only what is joined to it stays. The
 * models must be loaded. `step` gets the share done.
 */
export async function cutOut(picture: OffscreenCanvas, seed: { x: number; y: number } | null, step: (fraction: number) => void): Promise<{ cut: ImageData; ms: number }> {
  if (!worker) throw new Error('models-not-loaded');
  const grid = matteSize(picture.width, picture.height);
  const small = shotOf(picture, grid.w, grid.h);
  const full = shotOf(picture, picture.width, picture.height);
  const answer = await ask({ id: ++asks, kind: 'run', small, full, seed }, [small.rgba, full.rgba], step);
  if (answer.kind !== 'done') throw new Error(answer.kind === 'failed' ? answer.message : 'cut-failed');
  return { cut: new ImageData(new Uint8ClampedArray(answer.cut), answer.w, answer.h), ms: answer.ms };
}

/** Room left around the frames of every format when the body is drawn on, as a share of the head. */
const BODY_MARGIN = 0.11;

/**
 * What the body below the chin needs to be drawn on, in pixels of the picture of the region: the head and how
 * far past the region the frames of the formats reach, with a little room to move. Null when the photo has all
 * the room the frames need.
 */
export function bodyFor(face: Face, head: Head, source: SourceImage, region: Region): { head: BodyHead; pads: Pads } | null {
  let minX = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const format of ID_FORMATS) {
    for (const [x, y] of frameCorners(frameFor(head, format), aspectOf(format))) {
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
  }
  const k = region.scale;
  const margin = BODY_MARGIN * Math.hypot(head.chin[0] - head.crown[0], head.chin[1] - head.crown[1]);
  const pads = {
    left: Math.max(0, Math.ceil((region.x - (minX - margin)) * k)),
    right: Math.max(0, Math.ceil((maxX + margin - (region.x + region.w)) * k)),
    bottom: Math.max(0, Math.ceil((maxY + margin - (region.y + region.h)) * k)),
  };
  if (pads.bottom < 2 && pads.left < 2 && pads.right < 2) return null;
  const at = (p: readonly [number, number]): [number, number] => [(p[0] - region.x) * k, (p[1] - region.y) * k];
  const lips = face.parts.innerLips.length ? face.parts.innerLips : face.parts.outerLips;
  const mouth = lips.length ? lips.reduce((sum, p) => sum + p[1], 0) / lips.length : (head.chin[1] / source.h + face.box.y + face.box.h * 0.75) / 2;
  return { head: { chin: at(head.chin), eyes: [at(head.eyes[0]), at(head.eyes[1])], crown: at(head.crown), mouthY: (mouth * source.h - region.y) * k }, pads };
}

/**
 * The body drawn on below a photo that ends close under the chin, and beside it where the photo is narrow: see
 * `completeBody`. `picture` is the region as cut, `cut` the cutout of it. The region of the answer covers the
 * larger picture.
 */
export async function addBody(picture: OffscreenCanvas, cut: ImageData, region: Region, body: { head: BodyHead; pads: Pads }): Promise<{ cut: ImageData; region: Region; drawn: number }> {
  if (!worker) throw new Error('models-not-loaded');
  const photo = shotOf(picture, cut.width, cut.height);
  const bytes = cut.data.slice().buffer as ArrayBuffer;
  const answer = await ask({ id: ++asks, kind: 'body', photo, cut: bytes, head: body.head, pads: body.pads }, [photo.rgba, bytes]);
  if (answer.kind !== 'done') throw new Error(answer.kind === 'failed' ? answer.message : 'body-failed');
  const k = region.scale;
  const ox = answer.ox ?? 0;
  return {
    cut: new ImageData(new Uint8ClampedArray(answer.cut), answer.w, answer.h),
    region: { x: region.x - ox / k, y: region.y, w: answer.w / k, h: answer.h / k, scale: k },
    drawn: answer.drawn ?? 0,
  };
}

/** What a photo is drawn from: the picture of the region, cut out or not. */
export interface Layer {
  picture: CanvasImageSource;
  region: Region;
}

/** Draws the photo of the format at `outH` pixels high: the background color, then the person where the frame says. */
export function drawPhoto(layer: Layer, frame: Frame, format: IdFormat, outH: number, canvas?: OffscreenCanvas): OffscreenCanvas {
  const aspect = aspectOf(format);
  const outW = Math.round(outH * aspect);
  const out = canvas ?? new OffscreenCanvas(outW, outH);
  const c = out.getContext('2d', { alpha: false })!;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.fillStyle = format.background;
  c.fillRect(0, 0, outW, outH);
  const [a, b, cc, d, e, f] = frameMatrix(frame, aspect, outH);
  c.setTransform(a, b, cc, d, e, f);
  c.imageSmoothingEnabled = true;
  c.imageSmoothingQuality = 'high';
  const { region } = layer;
  c.drawImage(layer.picture, region.x, region.y, region.w, region.h);
  c.setTransform(1, 0, 0, 1, 0, 0);
  return out;
}

/** The photo at print size: the exact pixels of the format at 300 dpi. */
export function printPhoto(layer: Layer, frame: Frame, format: IdFormat): OffscreenCanvas {
  const h = mmToPx(format.heightMm);
  const w = mmToPx(format.widthMm);
  const canvas = new OffscreenCanvas(w, h);
  return drawPhoto(layer, frame, format, h, canvas);
}

/** The 10x15 sheet at 300 dpi: copies of the photo, and the cut marks in the margin. */
export function printSheet(photo: OffscreenCanvas, format: IdFormat): OffscreenCanvas {
  const sheet = sheetPixels(planSheet(format), format);
  const canvas = new OffscreenCanvas(sheet.width, sheet.height);
  const c = canvas.getContext('2d', { alpha: false })!;
  c.fillStyle = '#ffffff';
  c.fillRect(0, 0, sheet.width, sheet.height);
  for (const copy of sheet.copies) c.drawImage(photo, copy.x, copy.y, copy.w, copy.h);
  c.strokeStyle = '#1a1a1a';
  c.lineWidth = Math.max(1, (MARK_WIDTH_MM / 25.4) * DPI);
  c.beginPath();
  for (const m of sheet.marks) {
    // Lines on the middle of a pixel are crisp.
    const off = c.lineWidth % 2 === 1 ? 0.5 : 0;
    c.moveTo(m.x1 + (m.x1 === m.x2 ? off : 0), m.y1 + (m.y1 === m.y2 ? off : 0));
    c.lineTo(m.x2 + (m.x1 === m.x2 ? off : 0), m.y2 + (m.y1 === m.y2 ? off : 0));
  }
  c.stroke();
  return canvas;
}

/** A JPEG of high quality with 300 dpi in its header, so the print comes out at the right size. */
export async function toJpeg(canvas: OffscreenCanvas): Promise<Blob> {
  const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: QUALITY });
  const bytes = withDpi(new Uint8Array(await blob.arrayBuffer()), DPI);
  return new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'image/jpeg' });
}

/** Brightness of the box of a face at a small size, for the hint about light from one side. */
export function faceLuma(source: SourceImage, face: Face, side = 96): { luma: Float32Array; w: number; h: number } {
  const bw = face.box.w * source.w;
  const bh = face.box.h * source.h;
  const k = side / Math.max(bw, bh, 1);
  const w = Math.max(8, Math.round(bw * k));
  const h = Math.max(8, Math.round(bh * k));
  return { luma: source.luma(face.box.x * source.w, face.box.y * source.h, bw, bh, w, h), w, h };
}
