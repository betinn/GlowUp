import { expect, test, type Page } from '@playwright/test';
import { noPickers } from './helpers';

/** Reads the size and the dpi of a JPEG from its bytes: the JFIF density and the frame header. */
function jpegInfo(bytes: Buffer): { w: number; h: number; dpi: number | null } {
  const dpi = bytes[13] === 1 ? bytes.readUInt16BE(14) : null;
  let at = 2;
  while (at < bytes.length) {
    const marker = bytes[at + 1];
    const length = bytes.readUInt16BE(at + 2);
    if (marker >= 0xc0 && marker <= 0xc3) return { h: bytes.readUInt16BE(at + 5), w: bytes.readUInt16BE(at + 7), dpi };
    at += 2 + length;
  }
  throw new Error('no frame header');
}

async function saved(page: Page, testId: string): Promise<{ name: string; bytes: Buffer }> {
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId(testId).click()]);
  const path = await download.path();
  const { readFile } = await import('node:fs/promises');
  return { name: download.suggestedFilename(), bytes: await readFile(path!) };
}

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    // MediaPipe writes an info line to the error stream when its runtime starts.
    if (m.type() === 'error' && !m.text().includes('XNNPACK')) errors.push(m.text());
  });
  return errors;
}

test('/3x4 opens on the tool with its own page, frames a photo and saves the photo and the sheet at 300 dpi', async ({ page }) => {
  const errors = watchErrors(page);
  await noPickers(page);
  await page.setViewportSize({ width: 375, height: 812 });
  const response = await page.goto('/3x4');
  const html = await response!.text();
  expect(html).toContain('<title>Foto 3x4 para documento, pronta para imprimir | Glowup</title>');
  expect(html).toContain('og:image');
  await expect(page.getByRole('heading', { name: 'Foto de documento' })).toBeVisible();
  await expect(page.locator('[data-format="3x4"]')).toHaveAttribute('aria-pressed', 'true');

  await page.setInputFiles('[data-testid=idphoto-file]', 'tests/fixtures/portrait.png');
  await expect(page.getByTestId('idphoto-view')).toHaveAttribute('data-step', 'ready', { timeout: 120_000 });
  await expect(page.getByTestId('idphoto-open-sheet')).toContainText('8 cópias');
  // The portrait ends close under the chin and its flash left a red eye: both hints show, none hidden.
  const hints = page.getByTestId('idphoto-hints');
  await expect(hints.locator('[data-hint=shoulders]')).toContainText('tire outra foto mostrando os ombros');
  await expect(hints.locator('[data-hint=redeye]')).toBeVisible();
  await expect(hints.locator('[data-hint=mouth]')).toBeVisible();
  // The new background fades in and the frame glides into place: the capture waits for both to settle.
  const cut = page.locator('canvas.cut');
  await expect(cut).toHaveClass(/shown/);
  await expect
    .poll(async () => {
      const read = () => cut.evaluate((el) => `${getComputedStyle(el).opacity} ${getComputedStyle(el).transform}`);
      const first = await read();
      await page.waitForTimeout(200);
      return first === (await read()) && first.startsWith('1 ');
    })
    .toBe(true);
  await page.screenshot({ path: 'docs/visual-checks/foto3x4-celular.png' });

  const photo = await saved(page, 'idphoto-save-photo');
  expect(photo.name).toBe('foto-3x4.jpg');
  expect(jpegInfo(photo.bytes)).toEqual({ w: 354, h: 472, dpi: 300 });
  await expect(page.getByTestId('idphoto-saved')).toContainText('Foto baixada');

  // On a phone the sheet opens large before it downloads, with how to print it.
  await page.getByTestId('idphoto-open-sheet').click();
  const preview = page.getByTestId('idphoto-sheet');
  await expect(preview).toBeVisible();
  await expect(preview.locator('.copy')).toHaveCount(8);
  await expect(preview).toContainText('tamanho real');
  const sheet = await saved(page, 'idphoto-save-sheet');
  expect(sheet.name).toBe('folha-10x15-3x4.jpg');
  expect(jpegInfo(sheet.bytes)).toEqual({ w: 1772, h: 1181, dpi: 300 });
  await expect(preview).toHaveCount(0);
  await expect(page.getByTestId('idphoto-saved')).toContainText('sem ampliar nem cortar');

  // Another format reframes the same photo, and the sheet takes as many copies as fit.
  await page.locator('[data-format="35x45"]').click();
  await expect(page.getByTestId('idphoto-open-sheet')).toContainText('6 cópias');
  const schengen = await saved(page, 'idphoto-save-photo');
  expect(jpegInfo(schengen.bytes)).toEqual({ w: 413, h: 531, dpi: 300 });
  // The US asks for no edits: the hint about the clothes says so.
  await page.locator('[data-format="2x2"]').click();
  await expect(hints.locator('[data-hint=shoulders]')).toContainText('pode recusar foto editada');
  expect(errors).toEqual([]);
});

test('a red eye is fixed in the files, and the fix can be undone', async ({ page }) => {
  await noPickers(page);
  await page.goto('/3x4');
  await page.setInputFiles('[data-testid=idphoto-file]', 'tests/fixtures/portrait.png');
  await expect(page.getByTestId('idphoto-view')).toHaveAttribute('data-step', 'ready', { timeout: 120_000 });
  /** Pixels of the cutout on screen as red as the red pupil of the portrait: only that pupil is, in it. */
  const red = () =>
    page.locator('canvas.cut').evaluate((el: HTMLCanvasElement) => {
      const data = el.getContext('2d')!.getImageData(0, 0, el.width, el.height).data;
      let count = 0;
      for (let i = 0; i < data.length; i += 4) if (data[i] > 150 && data[i + 1] < 60 && data[i + 2] < 60 && data[i + 3] > 0) count++;
      return count;
    });
  expect(await red()).toBeGreaterThan(300);
  await page.getByTestId('idphoto-redeye').click();
  await expect(page.getByTestId('idphoto-redeye-done')).toBeVisible();
  await expect(page.locator('[data-hint=redeye]')).toHaveCount(0);
  expect(await red()).toBeLessThan(20);
  await page.getByRole('button', { name: 'Desfazer' }).click();
  await expect(page.locator('[data-hint=redeye]')).toBeVisible();
  expect(await red()).toBeGreaterThan(300);
});

test('a photo without a face shows as it is and downloads nothing, saying why next to the buttons', async ({ page }) => {
  const errors = watchErrors(page);
  await noPickers(page);
  await page.goto('/3x4');
  await page.setInputFiles('[data-testid=idphoto-file]', 'tests/fixtures/gradient.png');
  await expect(page.getByTestId('idphoto-view')).toHaveAttribute('data-step', 'ready', { timeout: 120_000 });
  await expect(page.getByTestId('idphoto-blocked')).toContainText('Não achei um rosto');
  await expect(page.getByTestId('idphoto-save-photo')).toBeDisabled();
  await expect(page.getByTestId('idphoto-save-sheet')).toBeDisabled();
  // The original stays on screen: no empty cutout.
  await expect(page.locator('canvas.cut')).not.toHaveClass(/shown/);
  expect(errors).toEqual([]);
});

test('back on the home screen and in again, the photo is still there', async ({ page }) => {
  await noPickers(page);
  await page.addInitScript(() => localStorage.setItem('glowup.onboarded', 'true'));
  await page.goto('/3x4');
  await page.setInputFiles('[data-testid=idphoto-file]', 'tests/fixtures/portrait.png');
  await expect(page.getByTestId('idphoto-view')).toHaveAttribute('data-step', 'ready', { timeout: 120_000 });
  await page.getByRole('button', { name: 'Voltar ao início' }).click();
  await page.getByTestId('home-idphoto').click();
  await expect(page.getByTestId('idphoto-view')).toHaveAttribute('data-step', 'ready', { timeout: 120_000 });
  await expect(page.getByTestId('idphoto-save-photo')).toBeEnabled();
});

test('the empty frame opens the choice of a photo', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('glowup.onboarded', 'true'));
  await page.goto('/3x4');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByTestId('idphoto-view').click()]);
  await chooser.setFiles('tests/fixtures/portrait.png');
  await expect(page.getByTestId('idphoto-view')).toHaveAttribute('data-step', 'ready', { timeout: 120_000 });
});

test('the home screen leads to the tool and the back button returns', async ({ page }) => {
  const errors = watchErrors(page);
  await page.addInitScript(() => localStorage.setItem('glowup.onboarded', 'true'));
  await page.goto('/');
  await page.getByTestId('home-idphoto').click();
  await expect(page).toHaveURL(/\/3x4$/);
  await expect(page).toHaveTitle(/Foto 3x4/);
  await expect(page.getByRole('heading', { name: 'Foto de documento' })).toBeVisible();
  await page.goBack();
  await expect(page.getByTestId('home-idphoto')).toBeVisible();
  await expect(page).toHaveTitle('Glowup: editor de fotos online no navegador');
  expect(errors).toEqual([]);
});

test('the photo can be moved by dragging and comes back with Centralizar', async ({ page }) => {
  await noPickers(page);
  await page.goto('/3x4');
  await page.setInputFiles('[data-testid=idphoto-file]', 'tests/fixtures/portrait.png');
  const view = page.getByTestId('idphoto-view');
  await expect(view).toHaveAttribute('data-step', 'ready', { timeout: 120_000 });
  const layer = view.locator('canvas.cut');
  // The first time, a tip says how to move it. Centralizar waits until there is something to undo.
  await expect(page.getByTestId('idphoto-tip')).toBeVisible();
  await expect(page.getByTestId('idphoto-recenter')).toHaveCount(0);
  // The photo has settled in the frame.
  await page.waitForTimeout(600);
  const before = await layer.evaluate((el) => getComputedStyle(el).transform);
  const box = (await view.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2 + 30, { steps: 5 });
  await page.mouse.up();
  expect(await layer.evaluate((el) => getComputedStyle(el).transform)).not.toBe(before);
  await expect(page.getByTestId('idphoto-tip')).toHaveCount(0);
  await page.getByTestId('idphoto-recenter').click();
  await expect.poll(() => layer.evaluate((el) => getComputedStyle(el).transform)).toBe(before);
  await expect(page.getByTestId('idphoto-recenter')).toHaveCount(0);
});

test('on a phone, two buttons turn the photo a degree at a time', async ({ page }) => {
  await noPickers(page);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/3x4');
  await page.setInputFiles('[data-testid=idphoto-file]', 'tests/fixtures/portrait.png');
  await expect(page.getByTestId('idphoto-view')).toHaveAttribute('data-step', 'ready', { timeout: 120_000 });
  const turns = page.getByRole('group', { name: 'Girar a foto' });
  await expect(turns).toContainText('0°');
  await page.getByTestId('idphoto-turn-left').click();
  await page.getByTestId('idphoto-turn-left').click();
  await expect(turns).toContainText('2°');
  await page.getByTestId('idphoto-turn-right').click();
  await expect(turns).toContainText('1°');
  await expect(page.getByTestId('idphoto-recenter')).toBeVisible();
});
