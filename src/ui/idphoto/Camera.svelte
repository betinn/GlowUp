<script lang="ts">
  /**
   * The camera of the document photo tool: the front camera on a phone, with the format drawn over the picture
   * and an oval where the face goes. The picture stays on the device: the tap makes a file here, and the tool
   * takes it from there.
   */
  import { onDestroy, onMount } from 'svelte';
  import Icon from '../Icon.svelte';
  import { guideOval } from '../../core/idphoto/frame';
  import { aspectOf, type IdFormat } from '../../core/idphoto/formats';

  let { format, onshot, onclose }: { format: IdFormat; onshot: (file: File) => void; onclose: () => void } = $props();

  let video = $state<HTMLVideoElement>();
  let stream: MediaStream | null = null;
  let facing = $state<'user' | 'environment'>('user');
  let failed = $state('');
  let live = $state(false);
  let flash = $state(false);
  let box = $state({ w: 0, h: 0 });
  let viewW = $state(0);
  let viewH = $state(0);

  const oval = $derived(guideOval(format));
  const aspect = $derived(aspectOf(format));

  $effect(() => {
    // The frame of the format fills most of the view, leaving room for the buttons below it.
    const w = viewW * 0.9;
    const h = (viewH - 150) * 0.92;
    box = w / h > aspect ? { w: h * aspect, h } : { w, h: w / aspect };
  });

  async function start(): Promise<void> {
    stop();
    failed = '';
    live = false;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1920 } }, audio: false });
      if (!video) return;
      video.srcObject = stream;
      await video.play();
      live = true;
    } catch (err) {
      const name = err instanceof DOMException ? err.name : '';
      failed =
        name === 'NotAllowedError'
          ? 'O navegador não deixou usar a câmera. Libere a câmera para este site ou escolha uma foto da galeria.'
          : 'Não consegui abrir a câmera deste aparelho. Escolha uma foto da galeria.';
    }
  }

  function stop(): void {
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
  }

  function flip(): void {
    facing = facing === 'user' ? 'environment' : 'user';
    void start();
  }

  async function shoot(): Promise<void> {
    if (!video || !live) return;
    const w = video.videoWidth;
    const h = video.videoHeight;
    const canvas = new OffscreenCanvas(w, h);
    canvas.getContext('2d')!.drawImage(video, 0, 0, w, h);
    flash = true;
    setTimeout(() => (flash = false), 180);
    const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.95 });
    stop();
    onshot(new File([blob], 'foto-da-camera.jpg', { type: 'image/jpeg' }));
  }

  function picked(input: HTMLInputElement): void {
    const file = input.files?.[0];
    input.value = '';
    if (file) {
      stop();
      onshot(file);
    }
  }

  function key(e: KeyboardEvent): void {
    if (e.key === 'Escape') onclose();
  }

  onMount(() => {
    if (!navigator.mediaDevices?.getUserMedia) failed = 'Este navegador não abre a câmera aqui. Escolha uma foto da galeria.';
    else void start();
  });

  onDestroy(stop);
</script>

<svelte:window onkeydown={key} />

<div class="camera" role="dialog" aria-modal="true" aria-label="Câmera" bind:clientWidth={viewW} bind:clientHeight={viewH}>
  <video bind:this={video} class:mirror={facing === 'user'} playsinline muted></video>

  {#if box.w > 0}
    <svg class="guide" viewBox="0 0 {viewW} {viewH}" aria-hidden="true">
      <defs>
        <mask id="hole">
          <rect width={viewW} height={viewH} fill="white" />
          <rect x={(viewW - box.w) / 2} y={(viewH - 150 - box.h) / 2} width={box.w} height={box.h} rx="10" fill="black" />
        </mask>
      </defs>
      <rect width={viewW} height={viewH} fill="rgb(11 11 12 / 0.62)" mask="url(#hole)" />
      <rect class="edge" x={(viewW - box.w) / 2} y={(viewH - 150 - box.h) / 2} width={box.w} height={box.h} rx="10" />
      <ellipse class="oval" cx={(viewW - box.w) / 2 + oval.cx * box.w} cy={(viewH - 150 - box.h) / 2 + oval.cy * box.h} rx={oval.rx * box.w} ry={oval.ry * box.h} />
    </svg>
    <p class="fit" style:top="{Math.max(12, (viewH - 150 - box.h) / 2 - 34)}px">Encaixe o rosto aqui</p>
  {/if}

  {#if failed}
    <div class="failed">
      <p>{failed}</p>
      <label class="btn primary">
        <Icon name="gallery" size={20} /> Escolher da galeria
        <input class="sr-only" type="file" accept="image/*" onchange={(e) => picked(e.currentTarget)} />
      </label>
    </div>
  {/if}

  <div class="bar">
    <button type="button" class="icon-btn round" aria-label="Fechar a câmera" onclick={onclose}><Icon name="close" size={22} /></button>
    <button type="button" class="shutter" aria-label="Tirar a foto" disabled={!live} onclick={shoot}><span></span></button>
    <button type="button" class="icon-btn round" aria-label={facing === 'user' ? 'Usar a câmera de trás' : 'Usar a câmera da frente'} onclick={flip}><Icon name="rotate" size={22} /></button>
  </div>
  {#if flash}<div class="flash" aria-hidden="true"></div>{/if}
</div>

<style>
  .camera {
    position: fixed;
    inset: 0;
    z-index: 50;
    background: #000;
    overflow: hidden;
  }

  video {
    position: absolute;
    inset: 0 0 150px;
    width: 100%;
    height: calc(100% - 150px);
    object-fit: cover;
  }

  .mirror {
    transform: scaleX(-1);
  }

  .guide {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
  }

  .edge {
    fill: none;
    stroke: rgb(244 241 236 / 0.7);
    stroke-width: 1.5;
  }

  .oval {
    fill: none;
    stroke: var(--safe);
    stroke-width: 2;
    stroke-dasharray: 7 6;
  }

  .fit {
    position: absolute;
    left: 0;
    right: 0;
    text-align: center;
    font-family: var(--serif);
    font-size: 24px;
    color: var(--paper);
    text-shadow: 0 1px 8px rgb(0 0 0 / 0.6);
  }

  .failed {
    position: absolute;
    left: 20px;
    right: 20px;
    top: 30%;
    display: grid;
    gap: 16px;
    justify-items: center;
    text-align: center;
    padding: 20px;
    border-radius: 20px;
    background: var(--ink-2);
  }

  .failed .btn {
    min-height: 50px;
    padding: 0 22px;
  }

  .bar {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    height: 150px;
    padding-bottom: var(--safe-bottom);
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: center;
    justify-items: center;
    background: var(--ink);
  }

  .round {
    width: 52px;
    height: 52px;
    border-radius: 50%;
    background: var(--ink-3);
  }

  .shutter {
    width: 78px;
    height: 78px;
    border-radius: 50%;
    border: 3px solid var(--paper);
    display: grid;
    place-items: center;
    transition: transform var(--t-fast) var(--ease-swift);
  }

  .shutter span {
    width: 62px;
    height: 62px;
    border-radius: 50%;
    background: var(--paper);
    transition: transform var(--t-fast) var(--ease-swift);
  }

  .shutter:active span {
    transform: scale(0.88);
  }

  .shutter:disabled {
    opacity: 0.4;
  }

  .flash {
    position: absolute;
    inset: 0;
    background: #fff;
    animation: flash 180ms ease-out both;
    pointer-events: none;
  }

  @keyframes flash {
    from {
      opacity: 0.8;
    }
    to {
      opacity: 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .flash {
      display: none;
    }
  }
</style>
