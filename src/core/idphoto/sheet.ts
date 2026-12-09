/**
 * The 10x15 cm sheet: how many copies of a photo fit, where each one goes and where the cut marks are. Plain
 * numbers, so it can be tested. Sizes are in millimeters until `sheetPixels` turns them into pixels of the file.
 *
 * 10x15 is the photo paper of every pharmacy kiosk and print shop. A margin all around keeps the copies and the
 * cut marks clear of the edge a printer may crop, and a gap between them leaves room to cut each one out with
 * its own edges.
 */

import { DPI, mmToPx, type IdFormat } from './formats';

export const SHEET_SHORT_MM = 100;
export const SHEET_LONG_MM = 150;
/**
 * Nothing is printed this close to the edge of the sheet. A kiosk or a lab that fills the paper, instead of
 * printing it at its real size, crops up to about 3 mm on each side.
 */
export const SHEET_SAFE_MM = 3;
/** Room from the edge of the sheet to the copies: the safe edge, then the cut marks. */
export const SHEET_MARGIN_MM = 5.5;
/** Room between two copies. */
export const SHEET_GAP_MM = 2;
/** Cut marks stop this far from a copy, so a mark never shows on the photo after the cut. */
export const MARK_CLEAR_MM = 0.5;
export const MARK_WIDTH_MM = 0.15;
/** Longest a cut mark gets: enough to lay a ruler on, short enough to stay out of the way. */
export const MARK_LENGTH_MM = 5;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A cut mark: a short line from one point to the other. */
export interface Mark {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface Sheet {
  width: number;
  height: number;
  cols: number;
  rows: number;
  copies: Rect[];
  marks: Mark[];
}

/** How many of `size` fit along `length`, with `gap` between them. */
export const fitCount = (length: number, size: number, gap: number) => Math.max(0, Math.floor((length + gap) / (size + gap)));

function layout(width: number, height: number, w: number, h: number): Sheet {
  const m = SHEET_MARGIN_MM;
  const g = SHEET_GAP_MM;
  const cols = fitCount(width - 2 * m, w, g);
  const rows = fitCount(height - 2 * m, h, g);
  // The block of copies sits in the middle of the sheet.
  const x0 = (width - (cols * w + Math.max(0, cols - 1) * g)) / 2;
  const y0 = (height - (rows * h + Math.max(0, rows - 1) * g)) / 2;
  const copies: Rect[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) copies.push({ x: x0 + c * (w + g), y: y0 + r * (h + g), w, h });
  }
  return { width, height, cols, rows, copies, marks: cutMarks(copies, width, height) };
}

/**
 * Marks in the margin of the sheet, in line with every edge of every copy: one cut across the whole sheet along
 * each line frees the copies with their edges exact. The marks never enter the block of copies.
 */
export function cutMarks(copies: readonly Rect[], width: number, height: number, clear = MARK_CLEAR_MM, length = MARK_LENGTH_MM, safe = SHEET_SAFE_MM): Mark[] {
  if (!copies.length) return [];
  const xs = [...new Set(copies.flatMap((c) => [c.x, c.x + c.w]).map((v) => +v.toFixed(4)))].sort((a, b) => a - b);
  const ys = [...new Set(copies.flatMap((c) => [c.y, c.y + c.h]).map((v) => +v.toFixed(4)))].sort((a, b) => a - b);
  const top = Math.min(...copies.map((c) => c.y));
  const bottom = Math.max(...copies.map((c) => c.y + c.h));
  const left = Math.min(...copies.map((c) => c.x));
  const right = Math.max(...copies.map((c) => c.x + c.w));
  const marks: Mark[] = [];
  for (const x of xs) {
    marks.push({ x1: x, y1: Math.max(safe, top - clear - length), x2: x, y2: top - clear });
    marks.push({ x1: x, y1: bottom + clear, x2: x, y2: Math.min(height - safe, bottom + clear + length) });
  }
  for (const y of ys) {
    marks.push({ x1: Math.max(safe, left - clear - length), y1: y, x2: left - clear, y2: y });
    marks.push({ x1: right + clear, y1: y, x2: Math.min(width - safe, right + clear + length), y2: y });
  }
  return marks;
}

/**
 * The sheet with the most copies of the format, standing or lying. With the same count it stands, as most
 * people hold their prints.
 */
export function planSheet(format: IdFormat): Sheet {
  const standing = layout(SHEET_SHORT_MM, SHEET_LONG_MM, format.widthMm, format.heightMm);
  const lying = layout(SHEET_LONG_MM, SHEET_SHORT_MM, format.widthMm, format.heightMm);
  return lying.copies.length > standing.copies.length ? lying : standing;
}

/** The sheet in pixels of the file, at `dpi`. Copies keep the exact size of the photo file, so none is resampled. */
export function sheetPixels(sheet: Sheet, format: IdFormat, dpi = DPI): Sheet {
  const px = (mm: number) => (mm / 25.4) * dpi;
  const w = mmToPx(format.widthMm, dpi);
  const h = mmToPx(format.heightMm, dpi);
  const copies = sheet.copies.map((c) => ({ x: Math.round(px(c.x)), y: Math.round(px(c.y)), w, h }));
  const width = mmToPx(sheet.width, dpi);
  const height = mmToPx(sheet.height, dpi);
  return { ...sheet, width, height, copies, marks: cutMarks(copies, width, height, px(MARK_CLEAR_MM), px(MARK_LENGTH_MM), px(SHEET_SAFE_MM)) };
}
