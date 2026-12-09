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
  await expect(page.getByTestId('idphoto-save-sheet')).toContainText('9 cópias');
  await page.screenshot({ path: 'docs/visual-checks/foto3x4-celular.png' });

  const photo = await saved(page, 'idphoto-save-photo');
  expect(photo.name).toBe('foto-3x4.jpg');
  expect(jpegInfo(photo.bytes)).toEqual({ w: 354, h: 472, dpi: 300 });

  const sheet = await saved(page, 'idphoto-save-sheet');
  expect(sheet.name).toBe('folha-10x15-3x4.jpg');
  expect(jpegInfo(sheet.bytes)).toEqual({ w: 1181, h: 1772, dpi: 300 });

  // Another format reframes the same photo, and the sheet takes as many copies as fit.
  await page.locator('[data-format="35x45"]').click();
  await expect(page.getByTestId('idphoto-save-sheet')).toContainText('6 cópias');
  const schengen = await saved(page, 'idphoto-save-photo');
  expect(jpegInfo(schengen.bytes)).toEqual({ w: 413, h: 531, dpi: 300 });
  expect(errors).toEqual([]);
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
  await expect(page).toHaveTitle('Glowup');
  expect(errors).toEqual([]);
});

test('the photo can be moved by dragging and comes back with Centralizar', async ({ page }) => {
  await noPickers(page);
  await page.goto('/3x4');
  await page.setInputFiles('[data-testid=idphoto-file]', 'tests/fixtures/portrait.png');
  const view = page.getByTestId('idphoto-view');
  await expect(view).toHaveAttribute('data-step', 'ready', { timeout: 120_000 });
  const layer = view.locator('canvas.cut');
  // The photo has settled in the frame.
  await page.waitForTimeout(600);
  const before = await layer.evaluate((el) => getComputedStyle(el).transform);
  const box = (await view.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2 + 30, { steps: 5 });
  await page.mouse.up();
  expect(await layer.evaluate((el) => getComputedStyle(el).transform)).not.toBe(before);
  await page.getByTestId('idphoto-recenter').click();
  await expect.poll(() => layer.evaluate((el) => getComputedStyle(el).transform)).toBe(before);
});
