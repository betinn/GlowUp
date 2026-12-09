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
  import { reveal, reducedMotion } from '../motion';
  import { onPhone } from '../device';
  import { toast, ui } from '../state.svelte';
  import { leaveIdPhoto } from '../route';
  import { download as save, pickFile, unlessCancelled, writeFile } from '../savefile';
  import { SourceImage } from '../../core/source';
  import type { Face } from '../../core/face/scan';
  import { ID_FORMATS, aspectOf, idFormat, type IdFormatId } from '../../core/idphoto/formats';
  import { autoFrame, eyeAngle, frameMatrix, guideOval, measure, outside, pan, turn, wholeFrame, zoom, type Frame, type Head } from '../../core/idphoto/frame';
  import { planSheet } from '../../core/idphoto/sheet';
  import { crownFromMatte, eyeOpenness, headOf, hints as hintsOf, mouthGap, sideLight, turnOf, type Hint } from '../../core/idphoto/checks';
  import { alphaOf } from '../../core/idphoto/cutout';

  /** Download of the first photo on the wire, with brotli, measured on the build: face model 3.1 MB, vision wasm 2.9 MB,
   *  MODNet 11.3 MB, onnx runtime 4.3 MB. */
  const DOWNLOAD_MB = 22;
  const FORMAT_KEY = 'glowup.idFormat';
  /** Longest side of the original as the screen draws it. The files use the cutout, made from the full photo. */
  const SCREEN_SIDE = 2048;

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

  let source: SourceImage | null = null;
  let face: Face | null = null;
  let faceCount = 0;
  let head = $state<Head | null>(null);
  /** How far down the photo goes, with the clothes carried on below its edge when it ends close to the chin. */
  let floorH: number | undefined;
  /** The original as the screen draws it, and the cutout. */
  let photoLayer: import('./engine').Layer | null = null;
  let cutLayer: import('./engine').Layer | null = $state(null);
  let photoEl = $state<HTMLCanvasElement>();
  let cutEl = $state<HTMLCanvasElement>();
  let photoBox = $state({ x: 0, y: 0, w: 1, h: 1 });
  let cutBox = $state({ x: 0, y: 0, w: 1, h: 1 });

  let frame = $state<Frame | null>(null);
  /** Height of the automatic frame: zoom stays around it. */
  let baseHeight = 1;
  /** The photo glides to a new frame; off while a finger or the mouse moves it. */
  let gliding = $state(false);
  let showCut = $state(false);
  let base = $state<Hint[]>([]);
  let token = 0;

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
    if (m.head > format.head.max + 0.02) return { id: 'small', text: 'A cabeça ficou grande demais para este formato. Afaste com dois dedos ou toque em Centralizar.' };
    if (m.head < format.head.min - 0.02) return { id: 'small', text: 'A cabeça ficou pequena para este formato. Aproxime com dois dedos ou toque em Centralizar.' };
    return null;
  });
  const shownHints = $derived(sizeHint ? [...base, sizeHint] : base);

  /** On a phone one hint shows, and a tap shows the others: the photo keeps its room. */
  let allHints = $state(false);

  let sheetUrl = $state('');
  let sheetKey = $state(0);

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
  }

  async function open(file: File | null | undefined): Promise<void> {
    if (!file) return;
    const mine = ++token;
    cameraOpen = false;
    step = 'opening';
    status = 'Abrindo a foto';
    progress = null;
    base = [];
    allHints = false;
    showCut = false;
    cutLayer = null;
    face = null;
    head = null;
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
    try {
      await e.loadModels((f) => {
        if (mine !== token) return;
        progress = f;
        status = onPhone() ? `Preparando o detector de rosto e o recorte, ${DOWNLOAD_MB} MB uma vez só` : 'Preparando o detector de rosto e o recorte, uma vez só';
      });
    } catch (err) {
      console.error(err);
      if (mine !== token) return;
      step = 'ready';
      status = '';
      progress = null;
      base = [{ id: 'none', text: 'Não consegui baixar o recorte. Confere a conexão e escolha a foto de novo.' }];
      return;
    }
    if (mine !== token) return;
    status = 'Procurando o rosto';
    progress = null;
    const faces = await e.findFaces(src);
    if (mine !== token) return;
    faceCount = faces.length;
    face = faces[0] ?? null;
    if (face) {
      head = headOf(face, src.w, src.h);
      glideTo(autoFrame(head, format, floorH));
    }
    await cut(mine);
  }

  async function cut(mine: number): Promise<void> {
    const e = engine!;
    const src = source!;
    step = 'cutting';
    status = `Trocando o fundo por ${format.backgroundName}`;
    progress = 0;
    const region = e.regionOf(src, face);
    try {
      const { cut: picture } = await e.cutOut(e.drawRegion(src, region), e.seedOf(face, src, region), (f) => mine === token && (progress = f));
      if (mine !== token) return;
      const { canvas, region: grown } = e.growDown(picture, region, src.h);
      floorH = grown.y + grown.h;
      cutLayer = { picture: canvas, region: grown };
      cutBox = { x: grown.x, y: grown.y, w: grown.w, h: grown.h };
      await tick();
      paint(cutEl, canvas);
      if (face && head) {
        const crown = crownFromMatte(face, src.w, src.h, alphaOf(picture.data), picture.width, picture.height, region);
        if (crown) {
          head = { ...head, crown };
          glideTo(autoFrame(head, format, floorH));
        }
      }
      showCut = true;
    } catch (err) {
      console.error(err);
      if (mine !== token) return;
      toast('Não consegui trocar o fundo desta foto. Dá para baixar com o fundo original.');
    }
    if (mine !== token) return;
    base = readHints(src);
    step = 'ready';
    status = '';
    progress = null;
    sheetKey++;
  }

  function readHints(src: SourceImage): Hint[] {
    if (!face || !head || !frame) return hintsOf({ faces: 0, headPx: 0, format, crownCut: false, bottomMissing: 0, openness: [], mouth: 0, tilt: 0, turn: 0, light: 0 });
    const crownT = head.crown[1];
    const lum = engine!.faceLuma(src, face);
    const autoF = autoFrame(head, format, floorH);
    return hintsOf({
      faces: faceCount,
      headPx: Math.hypot(head.chin[0] - head.crown[0], head.chin[1] - head.crown[1]),
      format,
      crownCut: crownT <= src.h * 0.004,
      bottomMissing: outside(autoF, aspect, src.w, src.h).bottom,
      openness: eyeOpenness(face),
      mouth: mouthGap(face, src.w, src.h),
      tilt: (autoF.angle * 180) / Math.PI,
      turn: turnOf(face, src.w, src.h),
      light: sideLight(face, lum.luma, lum.w, lum.h),
    });
  }

  function recenter(): void {
    if (head) glideTo(autoFrame(head, format, floorH));
    else if (source) glideTo(wholeFrame(source.w, source.h, aspect));
  }

  // Gestures: one finger or the mouse drags, two fingers zoom and turn, the wheel zooms.
  const pointers = new Map<number, { x: number; y: number }>();
  let viewEl = $state<HTMLDivElement>();

  function local(e: { clientX: number; clientY: number }): [number, number] {
    const r = viewEl!.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
  }

  function down(e: PointerEvent): void {
    // A button over the photo keeps its own tap.
    if (!frame || (e.target as Element).closest('button')) return;
    viewEl!.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    gliding = false;
  }

  function move(e: PointerEvent): void {
    const before = pointers.get(e.pointerId);
    if (!before || !frame) return;
    if (pointers.size === 1) {
      frame = pan(frame, e.clientX - before.x, e.clientY - before.y, view.h);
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
      f = turn(f, f.angle - (a1 - a0));
      frame = f;
    }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  }

  function up(e: PointerEvent): void {
    pointers.delete(e.pointerId);
  }

  function wheel(e: WheelEvent): void {
    if (!frame) return;
    e.preventDefault();
    gliding = false;
    frame = zoom(frame, Math.exp(-e.deltaY * 0.0015), local(e), aspect, baseHeight);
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
    gliding = false;
    frame = go();
  }

  /** Zoom of the slider: 1 is the automatic framing, more is closer. */
  const zoomValue = $derived(frame ? baseHeight / frame.height : 1);
  /** Degrees the photo is turned from level. */
  const turnValue = $derived(frame && head ? Math.round(((frame.angle - eyeAngle(head.eyes)) * 180) / Math.PI) : 0);

  function setZoom(v: number): void {
    if (!frame) return;
    gliding = false;
    frame = zoom(frame, frame.height / baseHeight / (1 / v), [0.5, 0.5], aspect, baseHeight);
  }

  function setTurn(deg: number): void {
    if (!frame) return;
    gliding = false;
    const level = head ? eyeAngle(head.eyes) : 0;
    frame = turn(frame, level + (deg * Math.PI) / 180);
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

  async function saveFile(what: 'photo' | 'sheet'): Promise<void> {
    const e = engine;
    const layer = cutLayer ?? photoLayer;
    if (!e || !layer || !frame || saving) return;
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
      toast(what === 'photo' ? 'Prontinho. A foto está na sua pasta.' : `Prontinho. A folha com ${sheet.copies.length} cópias está na sua pasta.`);
    } catch (err) {
      console.error(err);
      toast('Não consegui salvar. Tenta de novo?');
    } finally {
      saving = null;
    }
  }

  $effect(() => {
    const file = ui.idPhotoFile;
    if (!file) return;
    ui.idPhotoFile = null;
    void open(file);
  });

  onMount(() => {
    document.title = 'Foto 3x4 para documento, pronta para imprimir | Glowup';
  });

  onDestroy(() => {
    token++;
    source?.close();
    if (sheetUrl) URL.revokeObjectURL(sheetUrl);
  });

  const busy = $derived(step === 'opening' || step === 'finding' || step === 'cutting');
  const hasPhoto = $derived(step !== 'empty');
</script>

<main class="idphoto" class:has-photo={hasPhoto}>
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
        bind:this={viewEl}
        style:width="{view.w}px"
        style:height="{view.h}px"
        style:background={hasPhoto ? format.background : undefined}
        role="application"
        aria-label="Enquadramento: arraste para mover, use dois dedos ou a roda do mouse para aproximar. Setas movem, mais e menos aproximam."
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
        <svg class="oval" class:quiet={step === 'ready'} viewBox="0 0 {aspect} 1" preserveAspectRatio="none" aria-hidden="true">
          <ellipse cx={oval.cx * aspect} cy={oval.cy} rx={oval.rx * aspect} ry={oval.ry} vector-effect="non-scaling-stroke" />
        </svg>
        {#if !hasPhoto}
          <div class="placeholder">
            <p class="serif">Sua foto entra aqui</p>
            <p class="small">O rosto vai para o lugar certo e o fundo fica {format.backgroundName} sozinho.</p>
          </div>
        {/if}
        {#if busy}
          <div class="working" role="status" aria-live="polite" data-testid="idphoto-status">
            <span>{status}{#if progress !== null}&nbsp;· {Math.round(progress * 100)}%{/if}</span>
            {#if progress !== null}<i class="bar" style:transform="scaleX({progress})"></i>{/if}
          </div>
        {/if}
        {#if step === 'ready'}
          <button type="button" class="recenter" onclick={recenter} data-testid="idphoto-recenter"><Icon name="reset" size={16} /> Centralizar</button>
        {/if}
      </div>

      {#if wide}
        <figure class="sheet-big" aria-label="Folha 10x15 com {sheet.copies.length} cópias">
          <div class="paper" style:aspect-ratio="{sheet.width} / {sheet.height}">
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
                  {#if sheetUrl && hasPhoto}<img src={sheetUrl} alt="" />{/if}
                </span>
              {/each}
            {/key}
          </div>
          <figcaption>Folha 10x15 · {sheet.copies.length} {sheet.copies.length === 1 ? 'cópia' : 'cópias'}</figcaption>
        </figure>
      {/if}
    </div>
  </section>

  <aside class="panel">
    {#if !hasPhoto}
      <div class="tips" in:reveal>
        <h2 class="serif">Para sair aceita de primeira</h2>
        <ul>
          <li>De frente, olhando para a câmera, sem sorriso aberto.</li>
          <li>Sem óculos escuros, boné ou cabelo cobrindo os olhos.</li>
          <li>Luz de frente, de uma janela. Qualquer fundo serve: ele vira {format.backgroundName}.</li>
          <li>Deixe espaço acima da cabeça e mostre os ombros.</li>
        </ul>
      </div>
    {:else}
      {#if shownHints.length}
        <ul class="hints" aria-label="Avisos" data-testid="idphoto-hints">
          {#each wide || allHints ? shownHints : shownHints.slice(0, 1) as h, i (h.id + h.text)}
            <li in:reveal={{ delay: i * 60 }} data-hint={h.id}><Icon name="eye" size={16} /> {h.text}</li>
          {/each}
          {#if !wide && !allHints && shownHints.length > 1}
            <li class="more">
              <button type="button" onclick={() => (allHints = true)}>
                {shownHints.length === 2 ? 'Ver mais 1 aviso' : `Ver mais ${shownHints.length - 1} avisos`}
              </button>
            </li>
          {/if}
        </ul>
      {:else if step === 'ready'}
        <p class="ok" in:reveal data-testid="idphoto-ok"><Icon name="check" size={18} /> Tudo certo: rosto no tamanho do {format.label}, fundo {format.backgroundName}.</p>
      {/if}

      {#if step === 'ready' && wide}
        <div class="tune">
          <label>
            <span>Aproximar</span>
            <input type="range" min="0.56" max="2.2" step="0.01" value={zoomValue} oninput={(e) => setZoom(+e.currentTarget.value)} />
          </label>
          <label>
            <span>Girar <output>{turnValue}°</output></span>
            <input type="range" min="-15" max="15" step="1" value={turnValue} oninput={(e) => setTurn(+e.currentTarget.value)} />
          </label>
        </div>
      {/if}
    {/if}

    {#if step === 'ready' && format.note}
      <p class="note" in:reveal data-testid="idphoto-note">{format.note}</p>
    {/if}

    <div class="actions" class:ready={step === 'ready'}>
      {#if step === 'ready'}
        <button type="button" class="btn primary big" disabled={!!saving} onclick={() => saveFile('photo')} data-testid="idphoto-save-photo">
          <Icon name="export" size={20} /> {saving === 'photo' ? 'Salvando…' : `Baixar foto ${format.label}`}
        </button>
        <button type="button" class="btn big sheet-btn" disabled={!!saving} onclick={() => saveFile('sheet')} data-testid="idphoto-save-sheet">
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
          <span>{saving === 'sheet' ? 'Salvando…' : `Folha 10x15 para imprimir · ${sheet.copies.length} ${sheet.copies.length === 1 ? 'cópia' : 'cópias'}`}</span>
        </button>
      {/if}
      <div class="sources" class:compact={hasPhoto}>
        <button type="button" class="btn" class:primary={!hasPhoto} class:big={!hasPhoto} onclick={() => (cameraOpen = true)} data-testid="idphoto-camera">
          <Icon name="camera" size={20} /> {hasPhoto ? 'Tirar outra' : 'Tirar foto'}
        </button>
        <label class="btn" class:big={!hasPhoto}>
          <Icon name="gallery" size={20} /> {hasPhoto ? 'Trocar foto' : 'Da galeria'}
          <input class="sr-only" data-testid="idphoto-file" type="file" accept="image/*" onchange={(e) => open(e.currentTarget.files?.[0])} />
        </label>
      </div>
    </div>
  </aside>
</main>

{#if cameraOpen}
  <Camera {format} onshot={(file) => open(file)} onclose={() => (cameraOpen = false)} />
{/if}

<style>
  .idphoto {
    position: fixed;
    inset: 0;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto auto minmax(0, 1fr) auto;
    grid-template-areas: 'top' 'formats' 'stage' 'panel';
    padding-top: var(--safe-top);
    background: var(--ink);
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
    font-size: 12px;
    max-width: 96px;
    line-height: 1.2;
    color: var(--paper-2);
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
    font-size: 12px;
    color: var(--paper-2);
  }

  .chosen {
    grid-column: 1 / -1;
    margin: 2px 0 0;
    font-size: 12.5px;
    color: var(--paper-2);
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
    cursor: default;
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

  .oval.quiet {
    opacity: 0.45;
  }

  .placeholder {
    position: absolute;
    inset: auto 0 8%;
    display: grid;
    gap: 6px;
    padding: 0 16px;
    text-align: center;
  }

  .placeholder .serif {
    font-size: 26px;
  }

  .small {
    font-size: 13px;
    color: var(--paper-2);
  }

  .working {
    position: absolute;
    left: 10px;
    right: 10px;
    bottom: 10px;
    padding: 9px 12px 11px;
    border-radius: 12px;
    background: rgb(11 11 12 / 0.82);
    font-size: 13px;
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

  .recenter {
    position: absolute;
    right: 8px;
    top: 8px;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-height: 34px;
    padding: 0 12px;
    border-radius: 999px;
    background: rgb(11 11 12 / 0.72);
    color: var(--paper);
    font-size: 13px;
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
    font-size: 13px;
    color: var(--paper-2);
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
    font-size: 13.5px;
    color: var(--paper-2);
    padding-left: 14px;
    position: relative;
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
    gap: 8px;
    align-items: flex-start;
    padding: 9px 12px;
    border-radius: 12px;
    background: rgb(255 184 119 / 0.1);
    font-size: 13.5px;
    line-height: 1.35;
  }

  .hints li :global(svg) {
    flex: none;
    margin-top: 1px;
    color: var(--safe);
  }

  .hints .more {
    padding: 0;
    background: none;
  }

  .more button {
    min-height: 36px;
    padding: 0 4px;
    font-size: 13.5px;
    color: var(--safe);
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  .ok {
    display: flex;
    gap: 8px;
    align-items: center;
    font-size: 13.5px;
    color: var(--paper-2);
  }

  .note {
    margin: 0;
    font-size: 13px;
    line-height: 1.4;
    color: var(--paper-2);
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
    font-size: 13px;
    color: var(--paper-2);
  }

  .tune span {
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

  .sources.compact .btn {
    min-height: 42px;
    font-size: 14px;
  }

  .sources label:has(input:focus-visible) {
    outline: 2px solid var(--safe);
    outline-offset: 2px;
  }

  @media (max-width: 899px) {
    .tips ul {
      gap: 3px;
    }

    .tips li {
      font-size: 13px;
    }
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

    .format {
      flex-direction: row;
      justify-content: flex-start;
      gap: 10px;
      padding: 8px 14px 8px 10px;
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
