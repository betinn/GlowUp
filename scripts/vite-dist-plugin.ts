import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, relative, sep } from 'node:path';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';
import type { Plugin } from 'vite';

const COMPRESSIBLE = /\.(js|mjs|css|html|svg|json|webmanifest|txt|wasm|task|tflite|onnx)$/;
/**
 * The detector, the segmenters, the models that fill, upscale and read the scene for Luzes, and their runtime
 * download only when someone asks for them, so they stay out of the precache.
 */
const ON_DEMAND = /(^|\/)(detector-|vision_wasm_internal|face_landmarker|hair_segmenter|selfie_multiclass|migan_inpaint|inpaint\.worker|realesrgan|upscale\.worker|depth_anything|modnet|scene\.worker|idphoto\.worker|ort-wasm)/;

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

/** Address of the site, for the absolute links that previews of shared links need. */
const SITE = 'https://glowup.rascunhos.app';

/**
 * The page of the document photo tool, `/3x4`: the same app as `index.html`, with its own title, description and
 * preview, so a search or a shared link shows what it is. The app reads the address and opens on the tool.
 */
export function idPhotoPage(index: string): string {
  const title = 'Foto 3x4 para documento, pronta para imprimir | Glowup';
  const description =
    'Tire ou escolha uma foto e saia com a 3x4 de documento: rosto no tamanho certo, fundo branco e folha 10x15 com cópias para imprimir. Também 5x7, 2x2 dos EUA e 35x45 do visto Schengen. Grátis, sem cadastro, e a foto não sai do seu celular.';
  const head = [
    `<meta name="description" content="${description}" />`,
    `<link rel="canonical" href="${SITE}/3x4" />`,
    '<meta property="og:type" content="website" />',
    '<meta property="og:locale" content="pt_BR" />',
    '<meta property="og:site_name" content="Glowup" />',
    `<meta property="og:title" content="Foto 3x4 para documento, pronta para imprimir" />`,
    `<meta property="og:description" content="Rosto no tamanho certo, fundo branco e folha 10x15 para imprimir. A foto não sai do seu celular." />`,
    `<meta property="og:url" content="${SITE}/3x4" />`,
    `<meta property="og:image" content="${SITE}/og-3x4.png" />`,
    '<meta property="og:image:width" content="1200" />',
    '<meta property="og:image:height" content="630" />',
    '<meta property="og:image:alt" content="Uma foto 3x4 de fundo branco e a folha 10x15 com nove cópias" />',
    '<meta name="twitter:card" content="summary_large_image" />',
  ].join('\n    ');
  const out = index
    // The address and the preview of the home page give way to the ones of this page.
    .replace(/[ \t]*<(?:link rel="canonical"|meta property="og:)[^>]*>\r?\n/g, '')
    .replace(/<title>[^<]*<\/title>/, `<title>${title}</title>`)
    .replace(/<meta name="description"[^>]*>/, head);
  if (out === index || !out.includes(`<title>${title}</title>`) || !out.includes('og:image')) throw new Error('3x4.html: the head of index.html changed');
  return out;
}

/**
 * Runs after the bundle is written:
 * 1. writes `3x4.html`, the page of the document photo tool;
 * 2. writes `sw.js` with the precache list of hashed assets;
 * 3. writes `.br` and `.gz` siblings so the static host never compresses at runtime.
 */
export function glowupDist(): Plugin {
  let outDir = 'dist';
  return {
    name: 'glowup-dist',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir;
    },
    closeBundle() {
      writeFileSync(join(outDir, '3x4.html'), idPhotoPage(readFileSync(join(outDir, 'index.html'), 'utf8')));
      const files = walk(outDir).filter((f) => !/\.(br|gz)$/.test(f));
      const urls = files
        .map((f) => relative(outDir, f).split(sep).join('/'))
        .filter((f) => f !== 'sw.js' && !f.endsWith('.woff') && !ON_DEMAND.test(f));
      const version = createHash('sha256').update(urls.join('|')).digest('hex').slice(0, 12);
      const template = readFileSync('scripts/sw-template.js', 'utf8');
      writeFileSync(
        join(outDir, 'sw.js'),
        template.replace('__VERSION__', version).replace('"__PRECACHE__"', JSON.stringify(urls)),
      );
      // The preview server sends the files as they are, so a build made only for the tests can skip this.
      if (process.env.DIST_COMPRESS === '0') return;
      for (const file of walk(outDir)) {
        if (!COMPRESSIBLE.test(file)) continue;
        const raw = readFileSync(file);
        const br = brotliCompressSync(raw, {
          params: {
            [constants.BROTLI_PARAM_QUALITY]: 11,
            [constants.BROTLI_PARAM_SIZE_HINT]: raw.length,
          },
        });
        const gz = gzipSync(raw, { level: 9 });
        if (br.length < raw.length) writeFileSync(`${file}.br`, br);
        if (gz.length < raw.length) writeFileSync(`${file}.gz`, gz);
      }
    },
  };
}
