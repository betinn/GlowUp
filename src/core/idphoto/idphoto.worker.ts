/**
 * Cuts the person out of the photo for the document photo tool, away from the page: MODNet reads the matte, the
 * photo refines its edge, and the old background leaves the colors of the hair. The model and the runtime are
 * files of this site, handed over as bytes by the page. The photo never leaves the device: this worker talks to
 * nothing but the page.
 *
 * It uses the same runtime as Luzes, on the processor, where MODNet gives the right matte.
 */

import * as ort from 'onnxruntime-web/webgpu';
import { MATTE_NORM, resample, toPlanes } from '../light/models';
import { keepJoined, refineMatte, unmix } from './cutout';
import { completeBody, type BodyHead, type Pads } from './body';

/** A picture as RGBA bytes. */
export interface Shot {
  rgba: ArrayBuffer;
  w: number;
  h: number;
}

export type CutAsk =
  | { id: number; kind: 'load'; matte: ArrayBuffer; runtime: ArrayBuffer }
  | { id: number; kind: 'run'; small: Shot; full: Shot; seed: { x: number; y: number } | null }
  | { id: number; kind: 'body'; photo: Shot; cut: ArrayBuffer; head: BodyHead; pads: Pads };

export type CutAnswer =
  | { id: number; kind: 'loaded' }
  | { id: number; kind: 'step'; done: number }
  | { id: number; kind: 'done'; cut: ArrayBuffer; w: number; h: number; ms: number; ox?: number; drawn?: number }
  | { id: number; kind: 'failed'; message: string };

let session: ort.InferenceSession | null = null;

const post = (answer: CutAnswer, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(answer, transfer);

async function load(matte: ArrayBuffer, runtime: ArrayBuffer): Promise<void> {
  ort.env.wasm.wasmBinary = runtime;
  // Threads would need workers of their own, made from a blob, which the policy of the site does not allow.
  ort.env.wasm.numThreads = 1;
  ort.env.logLevel = 'error';
  session = await ort.InferenceSession.create(new Uint8Array(matte), { executionProviders: ['wasm'], graphOptimizationLevel: 'all', logSeverityLevel: 3 });
}

async function run(id: number, small: Shot, full: Shot, seed: { x: number; y: number } | null): Promise<void> {
  if (!session) throw new Error('not-loaded');
  const began = performance.now();
  const planes = toPlanes(new Uint8Array(small.rgba), small.w, small.h, MATTE_NORM);
  const result = await session.run({ input: new ort.Tensor('float32', planes, [1, 3, small.h, small.w]) });
  const out = result.output;
  const read = Float32Array.from((await out.getData()) as Float32Array);
  out.dispose();
  post({ id, kind: 'step', done: 0.6 });
  const rgba = new Uint8ClampedArray(full.rgba);
  const matte = resample(read, small.w, small.h, full.w, full.h);
  const alpha = keepJoined(refineMatte(rgba, matte, full.w, full.h), full.w, full.h, seed);
  post({ id, kind: 'step', done: 0.85 });
  const cut = unmix(rgba, alpha, full.w, full.h);
  post({ id, kind: 'done', cut: cut.buffer as ArrayBuffer, w: full.w, h: full.h, ms: Math.round(performance.now() - began) }, [cut.buffer]);
}

/** The body below a photo that ends close under the chin, drawn on: see `completeBody`. */
async function grow(id: number, photo: Shot, cut: ArrayBuffer, head: BodyHead, pads: Pads): Promise<void> {
  const began = performance.now();
  const body = completeBody(new Uint8ClampedArray(photo.rgba), new Uint8ClampedArray(cut), photo.w, photo.h, head, pads);
  post({ id, kind: 'done', cut: body.rgba.buffer as ArrayBuffer, w: body.w, h: body.h, ms: Math.round(performance.now() - began), ox: body.ox, drawn: body.drawn }, [body.rgba.buffer]);
}

self.onmessage = (event: MessageEvent<CutAsk>) => {
  const ask = event.data;
  const work =
    ask.kind === 'load'
      ? load(ask.matte, ask.runtime).then(() => post({ id: ask.id, kind: 'loaded' }))
      : ask.kind === 'run'
        ? run(ask.id, ask.small, ask.full, ask.seed)
        : grow(ask.id, ask.photo, ask.cut, ask.head, ask.pads);
  work.catch((err: unknown) => post({ id: ask.id, kind: 'failed', message: err instanceof Error ? err.message : String(err) }));
};
