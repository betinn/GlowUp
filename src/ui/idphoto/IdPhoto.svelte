<script lang="ts" module>
  /** The last photo, kept while the app is open: back on the home screen and in again, the photo is still there. */
  let kept: File | null = null;
</script>

<script lang="ts">
  /**
   * Foto 3x4: from a photo or the camera to a document photo ready to print, on the device. The face is found,
   * the photo turns so the eyes are level and slides into the format at the size the rule asks, the background
   * becomes plain, and the photo and a 10x15 sheet of copies come out at 300 dpi.
   *
   * The photo on screen is two layers moved by a CSS transform: the original and, once ready, the cutout. The same
   * numbers draw the files, so what the screen shows is what prints.
   */
  import { onDestroy, onMount, tick } from 'svelte';
  import Icon from '../Icon.svelte';
  import Camera from './Camera.svelte';
  import { rise, reducedMotion } from '../motion';
  import { onPhone } from '../device';
  import { toast, ui } from '../state.svelte';
  import { leaveIdPhoto } from '../route';
  import { download as save, pickFile, unlessCancelled, writeFile } from '../savefile';
  import { deviceOf, PRINT_SHEET, savedWhere } from './where';
  import { SourceImage } from '../../core/source';
  import type { Face } from '../../core/face/scan';
  import { ID_FORMATS, aspectOf, idFormat, type IdFormatId } from '../../core/idphoto/formats';
  import { autoFrame, eyeAngle, frameMatrix, guideOval, madeUpShare, measure, pan, toFrame, turn, wholeFrame, zoom, type Frame, type Head } from '../../core/idphoto/frame';
  import { planSheet } from '../../core/idphoto/sheet';
  import { clothesHint, crownFromMatte, documentFaces, eyeOpenness, headOf, hints as hintsOf, mouthGap, NO_FACE, sideLight, turnOf, type Hint } from '../../core/idphoto/checks';
  import { alphaOf } from '../../core/idphoto/cutout';
  import { eyeOf, fixRedEyes, redShare, RED_SHARE, undoFix, type Eye, type Patch } from '../../core/idphoto/redeye';

  /** Download of the first photo on the wire, with brotli, measured on the build: face model 3.1 MB, vision wasm 2.9 MB,
   *  MODNet 11.3 MB, onnx runtime 4.3 MB. */
  const DOWNLOAD_MB = 22;
  const FORMAT_KEY = 'glowup.idFormat';
  /** Set once the person has moved a photo, or closed the tip about it: the tip does not come back. */
  const GESTURE_KEY = 'glowup.idGestures';
  /** Longest side of the original as the screen draws it. The files use the cutout, made from the full photo. */
  const SCREEN_SIDE = 2048;
  /** Degrees a tap on a turn button turns the photo. */
  const TURN_STEP = 1;
  /** Hints of what an office may refuse: they stand out. */
  const STRONG = new Set(['shoulders', 'redeye', 'mouth', 'eyes']);
  /** Hints only another photo fixes: they offer the camera. */
  const NEW_PHOTO = new Set(['shoulders', 'mouth', 'eyes', 'turn', 'light', 'crown', 'small']);

  type Engine = typeof import('./engine');
  let engine: Engine | null = null;
  const engineReady = import('./engine').then((m) => (engine = m));

  let formatId = $state<IdFormatId>(readFormat());
  const format = $derived(idFormat(formatId));
  const aspect = $derived(aspectOf(format));
  const sheet = $derived(planSheet(format));
  const oval = $derived(guideOval(format));

  type Step = 'empty' | 'opening' | 'finding' | 'cutting' | 'ready';
  let step = $state<Step>('empty');
  let cameraOpen = $state(false);
  let status = $state('');
  let progress = $state<number | null>(null);
  /** Seconds the download still needs, by how fast it went so far. */
  let eta = $state<number | null>(null);
  /** The models downloading before a photo, while the person reads the tips or picks one. */
  let early = $state<number | null>(null);

  let source: SourceImage | null = null;
  let photoSize = $state({ w: 1, h: 1 });
  let face = $state<Face | null>(null);
  let faceCount = 0;
  let head = $state<Head | null>(null);
  /** How far down the photo goes, with the body drawn on below its edge when it ends close to the chin. */
  let floorH: number | undefined;
  /** The body was drawn on below the photo. */
  let bodyDrawn = $state(false);
  /** The original as the screen draws it, and the cutout. */
  let photoLayer: import('./engine').Layer | null = null;
  let cutLayer: import('./engine').Layer | null = $state(null);
  /** Pixels of the cutout, for the fix of a red eye. */
  let cutPixels: ImageData | null = null;
  let photoEl = $state<HTMLCanvasElement>();
  let cutEl = $state<HTMLCanvasElement>();
  let photoBox = $state({ x: 0, y: 0, w: 1, h: 1 });
  let cutBox = $state({ x: 0, y: 0, w: 1, h: 1 });

  /** Pupils that came out red, in pixels of the cutout, and what their fix changed. */
  let redEyes = $state<Eye[]>([]);
  let redFix = $state<Patch[] | null>(null);

  let frame = $state<Frame | null>(null);
  /** Height of the automatic frame: zoom stays around it. */
  let baseHeight = 1;
  /** The photo glides to a new frame; off while a finger or the mouse moves it. */
  let gliding = $state(false);
  /** The person moved the photo away from the automatic frame: Centralizar brings it back. */
  let moved = $state(false);
  let showCut = $state(false);
  let base = $state<Hint[]>([]);
  let token = 0;

  /** A finger, not a mouse: the hints speak of fingers, and the turn has buttons. */
  let touch = $state(false);
  let tip = $state(false);

  let stageW = $state(0);
  let stageH = $state(0);
  const wide = $derived(stageW >= 560);
  /** The photo as large as the stage lets it be. On a wide stage the sheet stands beside it. */
  const view = $derived.by(() => {
    const room = wide ? stageW * 0.62 : stageW;
    const h = Math.max(1, Math.min(stageH, room / aspect));
    return { w: h * aspect, h };
  });

  const sizeHint = $derived.by((): Hint | null => {
    if (!frame || !head || step !== 'ready') return null;
    const m = measure(frame, aspect, head);
    if (m.head > format.head.max + 0.02) {
      const how = touch ? 'Junte os dedos sobre a foto para diminuir, ou toque em Centralizar.' : 'Role a roda do mouse para baixo para diminuir, ou clique em Centralizar.';
      return { id: 'size', text: `A cabeça ficou grande demais para este formato. ${how}` };
    }
    if (m.head < format.head.min - 0.02) {
      const how = touch ? 'Abra os dedos sobre a foto para aumentar, ou toque em Centralizar.' : 'Role a roda do mouse para cima para aumentar, ou clique em Centralizar.';
      return { id: 'size', text: `A cabeça ficou pequena para este formato. ${how}` };
    }
    return null;
  });

  /** The hint about the clothes drawn on, while the frame shows them. */
  const clothes = $derived.by((): Hint | null => {
    if (!frame || !head || !bodyDrawn || !showCut || step !== 'ready') return null;
    return clothesHint(format, madeUpShare(frame, aspect, photoSize.w, photoSize.h, head.chin[1]));
  });

  /** The face is in the frame: without it there is no document photo to save. */
  const faceIn = $derived.by(() => {
    if (!frame || !head) return false;
    const mid: [number, number] = [(head.eyes[0][0] + head.eyes[1][0]) / 2, (head.eyes[0][1] + head.eyes[1][1]) / 2];
    const [u, v] = toFrame(frame, aspect, mid);
    return u > 0.05 && u < 0.95 && v > 0.05 && v < 0.95;
  });

  /** Why the files cannot be saved, or null when they can. */
  const blocked = $derived.by((): Hint | null => {
    if (step !== 'ready') return null;
    if (!face) return base.find((h) => h.id === 'none') ?? NO_FACE;
    if (!faceIn) return { id: 'away', text: `O rosto saiu da foto. ${touch ? 'Toque' : 'Clique'} em Centralizar para trazer de volta.` };
    return null;
  });

  const shownHints = $derived.by(() => {
    const list = base.filter((h) => h.id !== 'none' && !(h.id === 'redeye' && redFix));
    return [...(clothes ? [clothes] : []), ...list, ...(sizeHint ? [sizeHint] : [])];
  });

  const showRecenter = $derived(step === 'ready' && !!source && (moved || !!sizeHint || !faceIn));

  let sheetUrl = $state('');
  let sheetKey = $state(0);
  /** The sheet, large, on a phone: seen before it downloads. */
  let sheetOpen = $state(false);
  /** After a download: what came down, where it is and how to print it. */
  let saved = $state<{ photo: boolean; sheet: boolean; where: string } | null>(null);
  /** A finger or the mouse is on the photo: the guide oval shows while it moves. */
  let dragging = $state(false);
  let fileInput = $state<HTMLInputElement>();
  /** A phone speaks of the gallery and the camera first; a computer, of a file. */
  const phone = onPhone();

  function readFormat(): IdFormatId {
    try {
      const v = localStorage.getItem(FORMAT_KEY);
      return ID_FORMATS.some((f) => f.id === v) ? (v as IdFormatId) : '3x4';
    } catch {
      return '3x4';
    }
  }

  function chooseFormat(id: IdFormatId): void {
    if (id === formatId) return;
    formatId = id;
    saved = null;
    try {
      localStorage.setItem(FORMAT_KEY, id);
    } catch {
      // A private window keeps no choice: the next visit starts at 3x4.
    }
    if (head) glideTo(autoFrame(head, idFormat(id), floorH));
    else if (source) frame = wholeFrame(source.w, source.h, aspectOf(idFormat(id)));
    sheetKey++;
  }

  /** The CSS transform that puts a layer covering `box` of the original into the view. */
  function layerTransform(f: Frame | null, box: { x: number; y: number }): string {
    if (!f) return 'none';
    const [a, b, c, d, e, g] = frameMatrix(f, aspect, view.h);
    return `matrix(${a}, ${b}, ${c}, ${d}, ${e}, ${g}) translate(${box.x}px, ${box.y}px)`;
  }

  function glideTo(next: Frame): void {
    gliding = !reducedMotion();
    frame = next;
    baseHeight = next.height;
    moved = false;
  }

  /** The person moved the photo by hand. */
  function byHand(next: Frame): void {
    gliding = false;
    frame = next;
    moved = true;
    // What was downloaded is no longer what the screen shows.
    saved = null;
    if (tip) closeTip();
  }

  function closeTip(): void {
    tip = false;
    try {
      localStorage.setItem(GESTURE_KEY, '1');
    } catch {
      // A private window shows the tip again next time.
    }
  }

  function tipSeen(): boolean {
    try {
      return localStorage.getItem(GESTURE_KEY) === '1';
    } catch {
      return false;
    }
  }

  /** The models start downloading as soon as the person shows they want a photo, so the first one comes faster. */
  async function warmUp(): Promise<void> {
    await engineReady;
    if (step !== 'empty' || early !== null) return;
    early = 0;
    engine!
      .loadModels((f) => (early = f))
      .catch(() => {
        // The photo itself tries again and says what went wrong.
        early = null;
      });
  }

  async function open(file: File | null | undefined): Promise<void> {
    if (!file) return;
    kept = file;
    const mine = ++token;
    cameraOpen = false;
    sheetOpen = false;
    step = 'opening';
    status = 'Abrindo a foto';
    progress = null;
    eta = null;
    base = [];
    saved = null;
    showCut = false;
    cutLayer = null;
    cutPixels = null;
    redEyes = [];
    redFix = null;
    bodyDrawn = false;
    face = null;
    head = null;
    moved = false;
    floorH = undefined;
    let next: SourceImage;
    try {
      next = await SourceImage.decode(file);
    } catch {
      if (mine !== token) return;
      step = source ? 'ready' : 'empty';
      status = '';
      toast('Não consegui abrir esse arquivo. Tenta um JPG, PNG ou WebP?');
      return;
    }
    if (mine !== token) return next.close();
    source?.close();
    source = next;
    photoSize = { w: next.w, h: next.h };
    floorH = next.h;
    await engineReady;
    const k = Math.min(1, SCREEN_SIDE / Math.max(next.w, next.h));
    const picture = next.draw(0, 0, next.w, next.h, Math.round(next.w * k), Math.round(next.h * k));
    photoLayer = { picture, region: { x: 0, y: 0, w: next.w, h: next.h, scale: k } };
    gliding = false;
    frame = wholeFrame(next.w, next.h, aspect);
    baseHeight = frame.height;
    await tick();
    paint(photoEl, picture);
    photoBox = { x: 0, y: 0, w: next.w, h: next.h };
    await find(mine);
  }

  function paint(el: HTMLCanvasElement | undefined, picture: OffscreenCanvas | ImageData): void {
    if (!el) return;
    el.width = picture.width;
    el.height = picture.height;
    const c = el.getContext('2d')!;
    if (picture instanceof ImageData) c.putImageData(picture, 0, 0);
    else c.drawImage(picture, 0, 0);
  }

  async function find(mine: number): Promise<void> {
    const e = engine!;
    const src = source!;
    step = 'finding';
    status = 'Preparando o recorte';
    progress = 0;
    const began = performance.now();
    try {
      await e.loadModels((f) => {
        if (mine !== token) return;
        progress = f;
        const spent = performance.now() - began;
        eta = f > 0.03 && f < 1 && spent > 800 ? Math.max(1, Math.ceil((spent * (1 - f)) / f / 1000)) : null;
        status = onPhone() ? `Preparando o detector de rosto e o recorte, ${DOWNLOAD_MB} MB uma vez só` : 'Preparando o detector de rosto e o recorte, uma vez só';
      });
    } catch (err) {
      console.error(err);
      if (mine !== token) return;
      step = 'ready';
      status = '';
      progress = null;
      eta = null;
      base = [{ id: 'none', text: 'Não consegui baixar o recorte. Confere a conexão e escolha a foto de novo.' }];
      return;
    }
    if (mine !== token) return;
    status = 'Procurando o rosto';
    progress = null;
    eta = null;
    const faces = documentFaces(await e.findFaces(src), src.w, src.h);
    if (mine !== token) return;
    faceCount = faces.length;
    face = faces[0] ?? null;
    if (!face) {
      // Without a face there is nothing to cut out: the photo stays as it is and nothing downloads.
      base = [];
      step = 'ready';
      status = '';
      return;
    }
    head = headOf(face, src.w, src.h);
    glideTo(autoFrame(head, format, floorH));
    await cut(mine, face);
  }

  /** The pupils of a face in pixels of the original, each read for red. */
  function readRedEyes(src: SourceImage, f: Face): Eye[] {
    const eyes: Eye[] = [];
    for (const iris of f.parts.irises) {
      if (iris.length < 3) continue;
      const eye = eyeOf(iris.map(([x, y]) => [x * src.w, y * src.h] as const));
      const side = Math.ceil(eye.r * 2.4);
      const x0 = Math.max(0, Math.floor(eye.c[0] - side / 2));
      const y0 = Math.max(0, Math.floor(eye.c[1] - side / 2));
      const w = Math.min(src.w - x0, side);
      const h = Math.min(src.h - y0, side);
      if (w < 3 || h < 3) continue;
      const patch = src.draw(x0, y0, w, h, w, h).getContext('2d')!.getImageData(0, 0, w, h);
      if (redShare(patch.data, w, h, { c: [eye.c[0] - x0, eye.c[1] - y0], r: eye.r }) >= RED_SHARE) eyes.push(eye);
    }
    return eyes;
  }

  async function cut(mine: number, f: Face): Promise<void> {
    const e = engine!;
    const src = source!;
    step = 'cutting';
    status = `Trocando o fundo por ${format.backgroundName}`;
    progress = 0;
    const region = e.regionOf(src, f);
    const red = readRedEyes(src, f);
    try {
      const picture = e.drawRegion(src, region);
      const { cut: matte } = await e.cutOut(picture, e.seedOf(f, src, region), (p) => mine === token && (progress = p * 0.85));
      if (mine !== token) return;
      let pixels = matte;
      let layerRegion = region;
      if (head) {
        const crown = crownFromMatte(f, src.w, src.h, alphaOf(matte.data), matte.width, matte.height, region);
        if (crown) head = { ...head, crown };
        const body = e.bodyFor(f, head, src, region);
        if (body) {
          status = 'Completando a roupa abaixo do queixo';
          const grown = await e.addBody(picture, matte, region, body);
          if (mine !== token) return;
          pixels = grown.cut;
          layerRegion = grown.region;
          bodyDrawn = grown.drawn > 0;
        }
      }
      const canvas = new OffscreenCanvas(pixels.width, pixels.height);
      canvas.getContext('2d')!.putImageData(pixels, 0, 0);
      cutPixels = pixels;
      floorH = layerRegion.y + layerRegion.h;
      cutLayer = { picture: canvas, region: layerRegion };
      cutBox = { x: layerRegion.x, y: layerRegion.y, w: layerRegion.w, h: layerRegion.h };
      const k = layerRegion.scale;
      redEyes = red.map((eye) => ({ c: [(eye.c[0] - layerRegion.x) * k, (eye.c[1] - layerRegion.y) * k] as const, r: eye.r * k }));
      await tick();
      paint(cutEl, canvas);
      if (head) glideTo(autoFrame(head, format, floorH));
      showCut = true;
    } catch (err) {
      console.error(err);
      if (mine !== token) return;
      toast('Não consegui trocar o fundo desta foto. Dá para baixar com o fundo original.');
    }
    if (mine !== token) return;
    base = readHints(src, red.length);
    step = 'ready';
    status = '';
    progress = null;
    sheetKey++;
    if (!tipSeen()) tip = true;
  }

  function readHints(src: SourceImage, red: number): Hint[] {
    if (!face || !head) return [];
    const crownT = head.crown[1];
    const lum = engine!.faceLuma(src, face);
    const autoF = autoFrame(head, format, floorH);
    return hintsOf({
      faces: faceCount,
      headPx: Math.hypot(head.chin[0] - head.crown[0], head.chin[1] - head.crown[1]),
      format,
      crownCut: crownT <= src.h * 0.004,
      openness: eyeOpenness(face),
      mouth: mouthGap(face, src.w, src.h),
      tilt: (autoF.angle * 180) / Math.PI,
      turn: turnOf(face, src.w, src.h),
      light: sideLight(face, lum.luma, lum.w, lum.h),
      redEyes: cutLayer ? red : 0,
    });
  }

  /** Takes the red out of the pupils in the cutout, or puts it back. */
  function toggleRedFix(): void {
    const layer = cutLayer;
    const pixels = cutPixels;
    if (!layer || !pixels || !redEyes.length) return;
    if (redFix) {
      undoFix(pixels.data, pixels.width, redFix);
      redFix = null;
    } else redFix = fixRedEyes(pixels.data, pixels.width, pixels.height, redEyes);
    saved = null;
    (layer.picture as OffscreenCanvas).getContext('2d')!.putImageData(pixels, 0, 0);
    paint(cutEl, pixels);
    sheetKey++;
  }

  function recenter(): void {
    if (head) glideTo(autoFrame(head, format, floorH));
    else if (source) glideTo(wholeFrame(source.w, source.h, aspect));
  }

  // Gestures: one finger or the mouse drags, two fingers zoom and turn, the wheel zooms. A finger that starts
  // up or down is the page scrolling, not the photo: it moves the photo only once it goes sideways.
  const pointers = new Map<number, { x: number; y: number }>();
  /** Where a finger came down, until it shows which way it goes. */
  const undecided = new Map<number, { x: number; y: number }>();
  /** Pixels a finger moves before its way counts. */
  const SLOP = 10;
  let viewEl = $state<HTMLDivElement>();

  function local(e: { clientX: number; clientY: number }): [number, number] {
    const r = viewEl!.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
  }

  function down(e: PointerEvent): void {
    // A button over the photo keeps its own tap.
    if (!frame || (e.target as Element).closest('button')) return;
    if (e.pointerType === 'touch') {
      touch = true;
      undecided.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    viewEl!.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    gliding = false;
    dragging = true;
  }

  function move(e: PointerEvent): void {
    const before = pointers.get(e.pointerId);
    if (!before || !frame) return;
    const start = undecided.get(e.pointerId);
    if (start && pointers.size === 1) {
      const dx = e.clientX - start.x;
      const dy = e.clientY - start.y;
      if (Math.hypot(dx, dy) < SLOP) return;
      undecided.delete(e.pointerId);
      if (Math.abs(dy) > Math.abs(dx)) {
        // Up or down: the page scrolls, and this finger leaves the photo alone.
        pointers.delete(e.pointerId);
        dragging = pointers.size > 0;
        return;
      }
    }
    undecided.delete(e.pointerId);
    if (pointers.size === 1) {
      byHand(pan(frame, e.clientX - before.x, e.clientY - before.y, view.h));
    } else if (pointers.size === 2) {
      const other = [...pointers.entries()].find(([id]) => id !== e.pointerId)![1];
      const d0 = Math.hypot(before.x - other.x, before.y - other.y);
      const d1 = Math.hypot(e.clientX - other.x, e.clientY - other.y);
      const a0 = Math.atan2(before.y - other.y, before.x - other.x);
      const a1 = Math.atan2(e.clientY - other.y, e.clientX - other.x);
      const m0 = { clientX: (before.x + other.x) / 2, clientY: (before.y + other.y) / 2 };
      const m1 = { clientX: (e.clientX + other.x) / 2, clientY: (e.clientY + other.y) / 2 };
      let f = pan(frame, (m1.clientX - m0.clientX) / 2, (m1.clientY - m0.clientY) / 2, view.h);
      if (d0 > 0) f = zoom(f, d1 / d0, local(m1), aspect, baseHeight);
      byHand(turn(f, f.angle - (a1 - a0)));
    }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  }

  function up(e: PointerEvent): void {
    pointers.delete(e.pointerId);
    undecided.delete(e.pointerId);
    dragging = pointers.size > 0;
  }

  /** The empty frame is a button too: it opens the choice of a photo. */
  function chooseFromView(): void {
    if (step !== 'empty') return;
    void warmUp();
    fileInput?.click();
  }

  function wheel(e: WheelEvent): void {
    if (!frame) return;
    e.preventDefault();
    byHand(zoom(frame, Math.exp(-e.deltaY * 0.0015), local(e), aspect, baseHeight));
  }

  function nudge(e: KeyboardEvent): void {
    if (!frame) return;
    const step = e.shiftKey ? 24 : 6;
    const moves: Record<string, () => Frame> = {
      ArrowLeft: () => pan(frame!, -step, 0, view.h),
      ArrowRight: () => pan(frame!, step, 0, view.h),
      ArrowUp: () => pan(frame!, 0, -step, view.h),
      ArrowDown: () => pan(frame!, 0, step, view.h),
      '+': () => zoom(frame!, 1.06, [0.5, 0.5], aspect, baseHeight),
      '=': () => zoom(frame!, 1.06, [0.5, 0.5], aspect, baseHeight),
      '-': () => zoom(frame!, 1 / 1.06, [0.5, 0.5], aspect, baseHeight),
      '[': () => turn(frame!, frame!.angle + Math.PI / 360),
      ']': () => turn(frame!, frame!.angle - Math.PI / 360),
    };
    const go = moves[e.key];
    if (!go) return;
    e.preventDefault();
    byHand(go());
  }

  /** Zoom of the slider: 1 is the automatic framing, more is closer. */
  const zoomValue = $derived(frame ? baseHeight / frame.height : 1);
  /** Degrees the photo is turned from level. */
  const turnValue = $derived(frame && head ? Math.round(((frame.angle - eyeAngle(head.eyes)) * 180) / Math.PI) : 0);

  function setZoom(v: number): void {
    if (!frame) return;
    byHand(zoom(frame, frame.height / baseHeight / (1 / v), [0.5, 0.5], aspect, baseHeight));
  }

  function setTurn(deg: number): void {
    if (!frame) return;
    const level = head ? eyeAngle(head.eyes) : 0;
    byHand(turn(frame, level + (Math.max(-15, Math.min(15, deg)) * Math.PI) / 180));
  }

  // The small copies of the sheet follow the photo, a moment after it stops moving.
  let sheetTimer: ReturnType<typeof setTimeout> | null = null;
  $effect(() => {
    const f = frame;
    const layer = cutLayer ?? null;
    const fmt = format;
    void sheetKey;
    if (!f || step !== 'ready') return;
    if (sheetTimer) clearTimeout(sheetTimer);
    sheetTimer = setTimeout(async () => {
      const e = engine;
      if (!e) return;
      const canvas = e.drawPhoto(layer ?? photoLayer!, f, fmt, 240);
      const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.85 });
      const url = URL.createObjectURL(blob);
      const old = sheetUrl;
      sheetUrl = url;
      if (old) setTimeout(() => URL.revokeObjectURL(old), 1000);
    }, 140);
  });

  let saving = $state<'photo' | 'sheet' | null>(null);
  let savedEl = $state<HTMLElement>();

  async function saveFile(what: 'photo' | 'sheet'): Promise<void> {
    const e = engine;
    const layer = cutLayer ?? photoLayer;
    if (!e || !layer || !frame || saving || blocked) return;
    const name = what === 'photo' ? `foto-${format.id}.jpg` : `folha-10x15-${format.id}.jpg`;
    const target = await pickFile(name, 'image/jpeg').catch(unlessCancelled);
    if (target === undefined) return;
    saving = what;
    try {
      const photo = e.printPhoto(layer, frame, format);
      const blob = await e.toJpeg(what === 'photo' ? photo : e.printSheet(photo, format));
      const file = new File([blob], name, { type: 'image/jpeg' });
      const done = target && (await writeFile(target, file));
      if (!done) save(file);
      sheetOpen = false;
      saved = { photo: what === 'photo' || !!saved?.photo, sheet: what === 'sheet' || !!saved?.sheet, where: savedWhere(deviceOf(navigator.userAgent), !!done) };
      await tick();
      savedEl?.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' });
    } catch (err) {
      console.error(err);
      toast('Não consegui salvar. Tenta de novo?');
    } finally {
      saving = null;
    }
  }

  /** On a phone the sheet opens large first; on a computer it stands beside the photo and downloads at once. */
  function sheetButton(): void {
    if (wide) void saveFile('sheet');
    else {
      sheetOpen = true;
      sheetKey++;
    }
  }

  let sheetDialog = $state<HTMLElement>();
  $effect(() => {
    if (sheetOpen) sheetDialog?.querySelector<HTMLElement>('[data-testid=idphoto-save-sheet]')?.focus();
  });

  $effect(() => {
    const file = ui.idPhotoFile;
    if (!file) return;
    ui.idPhotoFile = null;
    void open(file);
  });

  /** Closing or reloading the page loses a photo that was never downloaded: the browser asks first. */
  function beforeUnload(e: BeforeUnloadEvent): void {
    if (step === 'ready' && face && !saved) e.preventDefault();
  }

  onMount(() => {
    document.title = 'Foto 3x4 para documento, pronta para imprimir | Glowup';
    touch = matchMedia('(pointer: coarse)').matches;
    if (!ui.idPhotoFile && kept) void open(kept);
    // On a computer the models come down at once, while the person reads; a phone waits for a tap, for its data.
    else if (!onPhone()) void warmUp();
  });

  onDestroy(() => {
    token++;
    source?.close();
    if (sheetUrl) URL.revokeObjectURL(sheetUrl);
  });

  const busy = $derived(step === 'opening' || step === 'finding' || step === 'cutting');
  const hasPhoto = $derived(step !== 'empty');
  const copies = $derived(`${sheet.copies.length} ${sheet.copies.length === 1 ? 'cópia' : 'cópias'}`);
</script>

<svelte:window onkeydown={(e) => sheetOpen && e.key === 'Escape' && (sheetOpen = false)} onbeforeunload={beforeUnload} />

{#snippet paper(big: boolean)}
  <div class="paper" class:big style:aspect-ratio="{sheet.width} / {sheet.height}">
    {#key `${format.id}-${sheetKey}`}
      {#each sheet.copies as c, i (i)}
        <span
          class="copy"
          style:left="{(c.x / sheet.width) * 100}%"
          style:top="{(c.y / sheet.height) * 100}%"
          style:width="{(c.w / sheet.width) * 100}%"
          style:height="{(c.h / sheet.height) * 100}%"
          style:--d="{i * 45}ms"
        >
          {#if sheetUrl && hasPhoto && face}<img src={sheetUrl} alt="" />{/if}
        </span>
      {/each}
    {/key}
  </div>
{/snippet}

<main class="idphoto" class:has-photo={hasPhoto} style:--aspect={aspect}>
  <header class="top">
    <button type="button" class="icon-btn" aria-label="Voltar ao início" onclick={leaveIdPhoto}><Icon name="back" size={22} /></button>
    <h1 class="serif">Foto de documento</h1>
    <span class="private">A foto não sai do aparelho</span>
  </header>

  <nav class="formats" aria-label="Formato">
    {#each ID_FORMATS as f (f.id)}
      <button type="button" class="format" aria-pressed={f.id === formatId} data-format={f.id} onclick={() => chooseFormat(f.id)}>
        <span class="shape" style:aspect-ratio="{f.widthMm} / {f.heightMm}" aria-hidden="true"></span>
        <span class="words">
          <strong>{f.label}</strong>
          <small>{f.use}</small>
        </span>
      </button>
    {/each}
    <p class="chosen">{format.use}</p>
  </nav>

  <section class="stage" bind:clientWidth={stageW} bind:clientHeight={stageH} aria-label="Foto">
    <div class="pair" class:wide>
      <!-- The photo is the control: it moves with a finger, the mouse and the arrows, as the label says. -->
      <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
      <div
        class="view"
        class:empty={!hasPhoto}
        onclick={chooseFromView}
        bind:this={viewEl}
        style:width="{view.w}px"
        style:height="{view.h}px"
        style:background={hasPhoto && face ? format.background : undefined}
        role="application"
        aria-label="Enquadramento: arraste para mover, use dois dedos ou a roda do mouse para aproximar. Setas movem, mais e menos aproximam, colchetes giram."
        tabindex={hasPhoto ? 0 : -1}
        data-testid="idphoto-view"
        data-step={step}
        onpointerdown={down}
        onpointermove={move}
        onpointerup={up}
        onpointercancel={up}
        onwheel={wheel}
        onkeydown={nudge}
      >
        {#if hasPhoto}
          <canvas
            bind:this={photoEl}
            class="layer"
            class:glide={gliding}
            class:gone={showCut}
            style:width="{photoBox.w}px"
            style:height="{photoBox.h}px"
            style:transform={layerTransform(frame, photoBox)}
          ></canvas>
          <canvas
            bind:this={cutEl}
            class="layer cut"
            class:glide={gliding}
            class:shown={showCut}
            style:width="{cutBox.w}px"
            style:height="{cutBox.h}px"
            style:transform={layerTransform(frame, cutBox)}
          ></canvas>
        {/if}
        {#if !hasPhoto || face}
          <svg class="oval" class:quiet={step === 'ready' && !dragging} viewBox="0 0 {aspect} 1" preserveAspectRatio="none" aria-hidden="true">
            <ellipse cx={oval.cx * aspect} cy={oval.cy} rx={oval.rx * aspect} ry={oval.ry} vector-effect="non-scaling-stroke" />
          </svg>
        {/if}
        {#if !hasPhoto}
          <div class="placeholder">
            <p class="serif">Sua foto entra aqui</p>
            <p class="small">{touch ? 'Toque aqui' : 'Clique aqui'} para escolher. O rosto vai para o lugar certo e o fundo fica {format.backgroundName} sozinho.</p>
          </div>
        {/if}
        {#if busy}
          <div class="working" role="status" aria-live="polite" data-testid="idphoto-status">
            <span>{status}{#if progress !== null}&nbsp;· {Math.round(progress * 100)}%{/if}{#if eta !== null}&nbsp;· faltam uns {eta} s{/if}</span>
            {#if progress !== null}<i class="bar" style:transform="scaleX({progress})"></i>{/if}
          </div>
        {/if}
        {#if tip && step === 'ready' && face}
          <div class="tip" transition:rise={{ duration: 260, y: 10 }} data-testid="idphoto-tip">
            <Icon name="hand" size={20} />
            <span>
              {#if touch}Arraste para o lado para mover a foto. O tamanho e o giro ficam logo abaixo dela.{:else}Arraste para mover. A roda do mouse muda o tamanho.{/if}
            </span>
            <button type="button" onclick={closeTip}>Entendi</button>
          </div>
        {/if}
      </div>

      {#if wide}
        <figure class="sheet-big" aria-label="Folha 10x15 com {copies}">
          {@render paper(false)}
          <figcaption>Folha 10x15 · {copies}</figcaption>
        </figure>
      {/if}
    </div>
  </section>

  <aside class="panel">
    {#if !hasPhoto || busy}
      <div class="tips" in:rise={{ duration: 320, y: 8 }}>
        <h2 class="serif">Para sair aceita de primeira</h2>
        <ul>
          <li>De frente, olhando para a câmera, sem sorriso aberto.</li>
          <li>{format.noGlasses ? 'Sem óculos de nenhum tipo, nem boné ou cabelo cobrindo os olhos.' : 'Sem óculos escuros, boné ou cabelo cobrindo os olhos.'}</li>
          <li>Luz de frente, de uma janela, sem flash. Qualquer fundo serve: ele vira {format.backgroundName}.</li>
          <li>Deixe espaço acima da cabeça e mostre os ombros.</li>
        </ul>
        {#if !hasPhoto && early !== null && early < 1}
          <p class="early" aria-live="polite">Já estou preparando o recorte · {Math.round(early * 100)}%</p>
        {/if}
      </div>
    {:else}
      {#if step === 'ready' && face}
        <div class="tune">
          <label>
            <span>Aproximar</span>
            <input type="range" min="0.56" max="2.2" step="0.01" value={zoomValue} oninput={(e) => setZoom(+e.currentTarget.value)} data-testid="idphoto-zoom" />
          </label>
          {#if wide}
            <label>
              <span>Girar <output>{turnValue}°</output></span>
              <input type="range" min="-15" max="15" step="1" value={turnValue} oninput={(e) => setTurn(+e.currentTarget.value)} />
            </label>
          {:else}
            <div class="turns" role="group" aria-label="Girar a foto">
              <span>Girar <output>{turnValue}°</output></span>
              <button type="button" class="icon-btn" aria-label="Girar para a esquerda" onclick={() => setTurn(turnValue + TURN_STEP)} data-testid="idphoto-turn-left"><Icon name="rotate" size={20} /></button>
              <button type="button" class="icon-btn" aria-label="Girar para a direita" onclick={() => setTurn(turnValue - TURN_STEP)} data-testid="idphoto-turn-right"><Icon name="rotateCw" size={20} /></button>
            </div>
          {/if}
          {#if showRecenter}
            <button type="button" class="btn recenter" in:rise={{ duration: 260, y: 6 }} onclick={recenter} data-testid="idphoto-recenter"><Icon name="reset" size={18} /> Centralizar</button>
          {/if}
        </div>
      {/if}

      {#if shownHints.length}
        <ul class="hints" aria-label="Avisos" data-testid="idphoto-hints">
          {#each shownHints as h, i (h.id + h.text)}
            <li in:rise={{ duration: 320, y: 8, delay: i * 60 }} data-hint={h.id} class:strong={STRONG.has(h.id)}>
              <Icon name={h.id === 'redeye' ? 'redeye' : 'eye'} size={18} />
              <span>
                {h.text}
                {#if NEW_PHOTO.has(h.id)}
                  <button type="button" class="hint-action" onclick={() => (cameraOpen = true)}>Tirar outra foto</button>
                {:else if h.id === 'redeye' && cutLayer}
                  <button type="button" class="hint-action" onclick={toggleRedFix} data-testid="idphoto-redeye">Corrigir olho vermelho</button>
                {/if}
              </span>
            </li>
          {/each}
        </ul>
      {:else if step === 'ready' && face && !blocked}
        <p class="ok" in:rise={{ duration: 320, y: 8 }} data-testid="idphoto-ok"><Icon name="check" size={18} /> Tudo certo: rosto no tamanho do {format.label}, fundo {format.backgroundName}.</p>
      {/if}
      {#if redFix}
        <p class="ok" data-testid="idphoto-redeye-done">
          <Icon name="check" size={18} /> Corrigi o olho vermelho.
          <button type="button" class="hint-action" onclick={toggleRedFix}>Desfazer</button>
        </p>
      {/if}

    {/if}

    {#if step === 'ready' && face && format.note}
      <p class="note" in:rise={{ duration: 320, y: 8 }} data-testid="idphoto-note">{format.note}</p>
    {/if}

    <div class="actions" class:ready={step === 'ready'}>
      {#if blocked}
        <p class="blocked" role="status" data-testid="idphoto-blocked" data-hint={blocked.id}><Icon name="eye" size={18} /> {blocked.text}</p>
      {/if}
      {#if step === 'ready'}
        <button type="button" class="btn primary big" disabled={!!saving || !!blocked} onclick={() => saveFile('photo')} data-testid="idphoto-save-photo">
          <Icon name="download" size={20} /> {saving === 'photo' ? 'Salvando…' : `Baixar foto ${format.label}`}
        </button>
        <button type="button" class="btn big sheet-btn" disabled={!!saving || !!blocked} onclick={sheetButton} data-testid={wide ? 'idphoto-save-sheet' : 'idphoto-open-sheet'}>
          {#if !wide}
            <span class="mini" style:aspect-ratio="{sheet.width} / {sheet.height}" aria-hidden="true">
              {#key `${format.id}-${sheetKey}`}
                {#each sheet.copies as c, i (i)}
                  <i
                    style:left="{(c.x / sheet.width) * 100}%"
                    style:top="{(c.y / sheet.height) * 100}%"
                    style:width="{(c.w / sheet.width) * 100}%"
                    style:height="{(c.h / sheet.height) * 100}%"
                    style:--d="{i * 40}ms"
                  ></i>
                {/each}
              {/key}
            </span>
          {/if}
          <span>{saving === 'sheet' ? 'Salvando…' : wide ? `Baixar folha 10x15 para imprimir · ${copies}` : `Ver folha 10x15 · ${copies}`}</span>
        </button>
      {/if}
      {#if saved}
        <div class="saved" bind:this={savedEl} in:rise={{ duration: 320, y: 6 }} role="status" data-testid="idphoto-saved">
          <p><Icon name="check" size={18} /> <strong>{saved.photo && saved.sheet ? 'Foto e folha baixadas.' : saved.photo ? 'Foto baixada.' : 'Folha baixada.'}</strong> {saved.where}</p>
          <p>{saved.sheet ? PRINT_SHEET : `Para levar impressa, baixe a folha 10x15: são ${copies} para recortar.`}</p>
        </div>
      {/if}
      <div class="sources" class:compact={hasPhoto} class:file-first={!phone}>
        <button
          type="button"
          class="btn camera-btn"
          class:primary={!hasPhoto && phone}
          class:big={!hasPhoto}
          onclick={() => {
            void warmUp();
            cameraOpen = true;
          }}
          data-testid="idphoto-camera"
        >
          <Icon name="camera" size={20} /> {hasPhoto ? 'Tirar outra' : phone ? 'Tirar foto' : 'Usar a câmera'}
        </button>
        <label class="btn file-btn" class:primary={!hasPhoto && !phone} class:big={!hasPhoto}>
          <Icon name="gallery" size={20} /> {hasPhoto ? 'Trocar foto' : phone ? 'Da galeria' : 'Escolher foto'}
          <input bind:this={fileInput} class="sr-only" data-testid="idphoto-file" type="file" accept="image/*" onclick={() => void warmUp()} onchange={(e) => open(e.currentTarget.files?.[0])} />
        </label>
      </div>
    </div>
  </aside>
</main>

{#if sheetOpen}
  <div class="sheet-scrim" role="presentation" onclick={(e) => e.target === e.currentTarget && (sheetOpen = false)} transition:rise={{ duration: 200, y: 0 }}>
    <div class="sheet-dialog" role="dialog" aria-modal="true" aria-label="Folha 10x15 com {copies}" bind:this={sheetDialog} transition:rise={{ duration: 300 }} data-testid="idphoto-sheet">
      <header>
        <h2 class="serif">Folha 10x15 · {copies}</h2>
        <button type="button" class="icon-btn" aria-label="Fechar" onclick={() => (sheetOpen = false)}><Icon name="close" size={22} /></button>
      </header>
      {@render paper(true)}
      <p>{PRINT_SHEET}</p>
      <button type="button" class="btn primary big" disabled={!!saving} onclick={() => saveFile('sheet')} data-testid="idphoto-save-sheet">
        <Icon name="download" size={20} /> {saving === 'sheet' ? 'Salvando…' : 'Baixar folha 10x15'}
      </button>
    </div>
  </div>
{/if}

{#if cameraOpen}
  <Camera {format} onshot={(file) => open(file)} onclose={() => (cameraOpen = false)} />
{/if}

<style>
  .idphoto {
    position: fixed;
    inset: 0;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    /* On a phone the page scrolls rather than shrink the photo: hints and buttons go below it. The photo takes
       the whole width, up to 60% of the screen height. */
    grid-template-rows: auto auto minmax(min(60svh, calc((100vw - 24px) / var(--aspect))), 1fr) auto;
    grid-template-areas: 'top' 'formats' 'stage' 'panel';
    padding-top: var(--safe-top);
    overflow-y: auto;
    overscroll-behavior: contain;
    background: var(--ink);
  }

  /* Before a photo, on a phone, everything fits one screen: the frame gives way to the tips and the buttons. */
  @media (max-width: 899px) {
    .idphoto:not(.has-photo) {
      grid-template-rows: auto auto minmax(0, 1fr) auto;
    }
  }

  .top {
    grid-area: top;
    display: flex;
    align-items: center;
    gap: 8px;
    height: var(--bar-h);
    padding: 0 12px 0 6px;
  }

  .top h1 {
    font-size: 24px;
    line-height: 1;
  }

  .private {
    margin-left: auto;
    font-size: 15px;
    max-width: 124px;
    line-height: 1.2;
    color: rgb(244 241 236 / 0.82);
    text-align: right;
  }

  .formats {
    grid-area: formats;
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 6px;
    padding: 2px 12px 10px;
  }

  .format {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 5px;
    min-height: 54px;
    padding: 8px 4px;
    border-radius: 16px;
    background: var(--ink-2);
    box-shadow: inset 0 0 0 1px var(--line);
    text-align: left;
    transition:
      box-shadow var(--t-fast) var(--ease-swift),
      transform var(--t-fast) var(--ease-swift);
  }

  .format:active {
    transform: scale(0.97);
  }

  .format[aria-pressed='true'] {
    box-shadow: inset 0 0 0 1.5px var(--safe);
  }

  .shape {
    width: 22px;
    max-height: 30px;
    border-radius: 3px;
    border: 1.5px solid var(--paper-2);
  }

  .format[aria-pressed='true'] .shape {
    border-color: var(--safe);
    background: rgb(255 184 119 / 0.15);
  }

  .words {
    display: grid;
    line-height: 1.15;
  }

  .words strong {
    font-weight: 600;
    font-size: 15px;
  }

  .words {
    text-align: center;
  }

  .words strong {
    font-size: 14px;
    white-space: nowrap;
  }

  .words small {
    display: none;
    font-size: 14px;
    line-height: 1.25;
    color: rgb(244 241 236 / 0.82);
  }

  .chosen {
    grid-column: 1 / -1;
    margin: 2px 0 0;
    font-size: 15px;
    color: rgb(244 241 236 / 0.82);
    text-align: center;
  }

  .stage {
    grid-area: stage;
    position: relative;
    margin: 0 12px;
    min-height: 0;
  }

  .pair {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 4%;
  }

  .view {
    position: relative;
    flex: none;
    overflow: hidden;
    border-radius: 6px;
    touch-action: none;
    cursor: grab;
    box-shadow: 0 0 0 1px var(--line);
    transition: background var(--t-mid) var(--ease-swift);
  }

  .view:active {
    cursor: grabbing;
  }

  .view.empty {
    background: repeating-linear-gradient(135deg, var(--ink-2) 0 10px, #161618 10px 20px);
    cursor: pointer;
  }

  /* With a finger, a swipe up or down over the photo scrolls the page; sideways, it moves the photo. */
  @media (pointer: coarse) {
    .view {
      touch-action: pan-y;
    }
  }

  .layer {
    position: absolute;
    left: 0;
    top: 0;
    transform-origin: 0 0;
    pointer-events: none;
    will-change: transform;
  }

  .layer.glide {
    transition:
      transform 440ms var(--ease-reveal),
      opacity 360ms var(--ease-swift);
  }

  .layer {
    transition: opacity 360ms var(--ease-swift);
  }

  .gone {
    opacity: 0;
  }

  .cut {
    opacity: 0;
  }

  .cut.shown {
    opacity: 1;
  }

  .oval {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
    transition: opacity var(--t-mid) var(--ease-swift);
  }

  .oval ellipse {
    fill: none;
    stroke: var(--safe);
    stroke-width: 1.5;
    stroke-dasharray: 6 5;
  }

  /* Once the photo is framed the guide steps aside, so it is not taken for part of the photo; it comes back
     while the photo moves. */
  .oval.quiet {
    opacity: 0;
  }

  .placeholder {
    position: absolute;
    inset: auto 12px 6%;
    display: grid;
    gap: 6px;
    padding: 10px 14px 12px;
    border-radius: 14px;
    background: rgb(11 11 12 / 0.95);
    text-align: center;
  }

  .placeholder .serif {
    font-size: 26px;
  }

  .small {
    font-size: 15px;
    color: rgb(244 241 236 / 0.82);
  }

  .working {
    position: absolute;
    left: 10px;
    right: 10px;
    bottom: 10px;
    padding: 9px 12px 11px;
    border-radius: 12px;
    background: rgb(11 11 12 / 0.86);
    font-size: 14px;
    overflow: hidden;
  }

  .bar {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    height: 3px;
    background: var(--safe);
    transform-origin: 0 50%;
    transition: transform 200ms linear;
  }

  .tip {
    position: absolute;
    left: 8px;
    right: 8px;
    bottom: 8px;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 8px 8px 12px;
    border-radius: 14px;
    background: rgb(11 11 12 / 0.88);
    color: var(--paper);
    font-size: 14.5px;
    line-height: 1.35;
  }

  .tip :global(svg) {
    flex: none;
    color: var(--safe);
  }

  .tip button {
    flex: none;
    min-height: 40px;
    padding: 0 12px;
    border-radius: 999px;
    background: var(--safe);
    color: var(--ink);
    font-weight: 600;
    font-size: 14.5px;
  }

  .recenter {
    justify-self: start;
    min-height: 44px;
    gap: 8px;
  }

  .turns {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 15px;
    color: rgb(244 241 236 / 0.82);
  }

  .turns span {
    margin-right: auto;
  }

  .turns .icon-btn {
    width: 44px;
    height: 44px;
    border-radius: 50%;
    background: var(--ink-2);
    box-shadow: inset 0 0 0 1px var(--line);
  }

  .sheet-big {
    flex: 0 1 30%;
    max-width: 260px;
    margin: 0;
    display: grid;
    gap: 8px;
  }

  .paper,
  .mini {
    position: relative;
    background: #fff;
    border-radius: 3px;
  }

  .paper.big {
    width: min(100%, 46svh * 100 / 150);
    margin: 0 auto;
    box-shadow: 0 12px 40px rgb(0 0 0 / 0.5);
  }

  .copy,
  .mini i {
    position: absolute;
    overflow: hidden;
    background: #ececec;
    animation: settle 380ms var(--ease-reveal) var(--d) both;
  }

  .copy img {
    width: 100%;
    height: 100%;
    display: block;
  }

  @keyframes settle {
    from {
      opacity: 0;
      transform: translateY(-14px) scale(0.9);
    }
    to {
      opacity: 1;
      transform: none;
    }
  }

  figcaption {
    font-size: 14px;
    color: rgb(244 241 236 / 0.82);
    text-align: center;
  }

  .panel {
    grid-area: panel;
    display: grid;
    gap: 10px;
    padding: 10px 12px calc(12px + var(--safe-bottom));
  }

  .tips h2 {
    font-size: 21px;
    margin-bottom: 4px;
  }

  .tips ul,
  .hints {
    margin: 0;
    padding: 0;
    list-style: none;
    display: grid;
    gap: 6px;
  }

  .tips li {
    font-size: 15px;
    line-height: 1.4;
    color: rgb(244 241 236 / 0.86);
    padding-left: 14px;
    position: relative;
  }

  .early {
    margin: 8px 0 0;
    font-size: 14px;
    color: rgb(244 241 236 / 0.82);
  }

  .tips li::before {
    content: '';
    position: absolute;
    left: 2px;
    top: 0.6em;
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: var(--safe);
  }

  .hints li {
    display: flex;
    gap: 9px;
    align-items: flex-start;
    padding: 10px 12px;
    border-radius: 12px;
    background: rgb(255 184 119 / 0.1);
    font-size: 15px;
    line-height: 1.4;
  }

  .hints li.strong {
    background: rgb(255 184 119 / 0.17);
    box-shadow: inset 0 0 0 1.5px rgb(255 184 119 / 0.55);
  }

  .hints li :global(svg) {
    flex: none;
    margin-top: 2px;
    color: var(--safe);
  }

  .hint-action {
    display: inline-flex;
    align-items: center;
    min-height: 40px;
    margin-top: 2px;
    padding: 0 2px;
    font-size: 15px;
    font-weight: 600;
    color: var(--safe);
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  .hints li span {
    display: grid;
    justify-items: start;
  }

  .ok {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 8px;
    align-items: center;
    margin: 0;
    font-size: 15px;
    color: rgb(244 241 236 / 0.86);
  }

  .note {
    margin: 0;
    font-size: 14.5px;
    line-height: 1.45;
    color: rgb(244 241 236 / 0.86);
  }

  .blocked {
    display: flex;
    gap: 9px;
    align-items: flex-start;
    margin: 0;
    padding: 10px 12px;
    border-radius: 12px;
    background: rgb(255 184 119 / 0.17);
    box-shadow: inset 0 0 0 1.5px rgb(255 184 119 / 0.55);
    font-size: 15px;
    line-height: 1.4;
  }

  .blocked :global(svg) {
    flex: none;
    margin-top: 2px;
    color: var(--safe);
  }

  .saved {
    display: grid;
    gap: 6px;
    padding: 12px 14px;
    border-radius: 14px;
    background: var(--ink-2);
    box-shadow: inset 0 0 0 1px var(--line);
    font-size: 15px;
    line-height: 1.45;
  }

  .saved p {
    margin: 0;
  }

  .saved p + p {
    color: rgb(244 241 236 / 0.86);
  }

  .saved :global(svg) {
    vertical-align: -3px;
    color: var(--safe);
  }

  .sheet-scrim {
    position: fixed;
    inset: 0;
    z-index: 30;
    display: grid;
    align-items: end;
    background: rgb(0 0 0 / 0.6);
  }

  .sheet-dialog {
    display: grid;
    gap: 14px;
    max-height: 100%;
    overflow-y: auto;
    padding: 14px 16px calc(16px + var(--safe-bottom));
    border-radius: 20px 20px 0 0;
    background: var(--ink);
    box-shadow: 0 -1px 0 var(--line);
  }

  .sheet-dialog header {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .sheet-dialog h2 {
    font-size: 22px;
  }

  .sheet-dialog p {
    margin: 0;
    font-size: 15px;
    line-height: 1.45;
    color: rgb(244 241 236 / 0.86);
  }

  .ok :global(svg) {
    color: var(--safe);
  }

  .tune {
    display: grid;
    gap: 10px;
  }

  .tune label {
    display: grid;
    gap: 4px;
    font-size: 14.5px;
    color: rgb(244 241 236 / 0.86);
  }

  .tune label > span {
    display: flex;
    justify-content: space-between;
  }

  .tune input {
    width: 100%;
    accent-color: var(--safe);
  }

  .actions {
    display: grid;
    gap: 8px;
  }

  .big {
    min-height: 52px;
    width: 100%;
    justify-content: center;
    gap: 8px;
    font-size: 15.5px;
  }

  .sheet-btn {
    display: flex;
    align-items: center;
  }

  .mini {
    flex: none;
    height: 34px;
  }

  .mini i {
    background: #bcbcbc;
  }

  .sources {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }

  .sources .btn {
    min-height: 48px;
    justify-content: center;
    gap: 8px;
    cursor: pointer;
  }

  .sources.file-first .file-btn {
    order: -1;
  }

  .sources.compact .btn {
    min-height: 42px;
    font-size: 14px;
  }

  .sources label:has(input:focus-visible) {
    outline: 2px solid var(--safe);
    outline-offset: 2px;
  }

  /* Computer: the photo large on the left, the steps on the right. */
  @media (min-width: 900px) {
    .idphoto {
      grid-template-columns: minmax(0, 1fr) 400px;
      grid-template-rows: auto auto minmax(0, 1fr);
      grid-template-areas:
        'top top'
        'stage formats'
        'stage panel';
    }

    .top {
      padding: 0 20px 0 10px;
    }

    .stage {
      margin: 8px 24px 24px;
    }

    .formats {
      display: grid;
      grid-template-columns: 1fr 1fr;
      padding: 8px 24px 12px 0;
      overflow: visible;
    }

    /* Titles on one line across the cards, whether the use under them takes one line or two. */
    .format {
      flex-direction: row;
      justify-content: flex-start;
      align-items: flex-start;
      gap: 10px;
      padding: 10px 14px 10px 10px;
    }

    .format .shape {
      margin-top: 2px;
    }

    .words {
      text-align: left;
    }

    .words strong {
      font-size: 15px;
    }

    .words small {
      display: block;
      white-space: normal;
    }

    .chosen {
      display: none;
    }

    .panel {
      align-content: start;
      padding: 6px 24px 24px 0;
      overflow: auto;
      gap: 16px;
    }

    .idphoto {
      overflow: hidden;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .layer,
    .layer.glide,
    .bar {
      transition: none;
    }

    .copy,
    .mini i {
      animation: none;
    }
  }
</style>
