import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { aspectOf, DPI, ID_FORMATS, idFormat, mmToPx } from '../../src/core/idphoto/formats';
import { autoFrame, axes, bottomInside, eyeAngle, frameFor, frameMatrix, fromFrame, guideOval, madeUpShare, measure, pan, toFrame, wholeFrame, zoom, ZOOM_IN, ZOOM_OUT, type Head, type Pt } from '../../src/core/idphoto/frame';
import { cutMarks, fitCount, planSheet, sheetPixels, SHEET_GAP_MM, SHEET_MARGIN_MM, SHEET_SAFE_MM } from '../../src/core/idphoto/sheet';
import { readDpi, withDpi } from '../../src/core/idphoto/jpeg';
import { clothesHint, crownFromMatte, documentFaces, eyeOpenness, headNeeded, hints, MADE_UP_SHARE, mouthGap, plausibleFace, sideLight, turnOf, type Reading } from '../../src/core/idphoto/checks';
import { keepJoined, unmix } from '../../src/core/idphoto/cutout';
import { makeFace } from '../../src/core/face/scan';
import { idPhotoPage } from '../../scripts/vite-dist-plugin';
import { deviceOf, PRINT_SHEET, savedWhere } from '../../src/ui/idphoto/where';

/** A head drawn by hand: eyes 200 px apart at y = 500, chin at 800 and the top of the hair at 300. 500 px tall. */
const HEAD: Head = { eyes: [[400, 500], [600, 500]], chin: [500, 800], crown: [500, 300] };

/** The same head turned by `deg` around the middle of the eyes. */
function turned(head: Head, deg: number): Head {
  const a = (deg * Math.PI) / 180;
  const c: Pt = [500, 500];
  const r = (p: Pt): Pt => [c[0] + (p[0] - c[0]) * Math.cos(a) - (p[1] - c[1]) * Math.sin(a), c[1] + (p[0] - c[0]) * Math.sin(a) + (p[1] - c[1]) * Math.cos(a)];
  return { eyes: [r(head.eyes[0]), r(head.eyes[1])], chin: r(head.chin), crown: r(head.crown) };
}

const close = (a: number, b: number, digits = 6) => expect(a).toBeCloseTo(b, digits);

describe('print sizes', () => {
  it('turn millimeters into pixels at 300 dpi, as worked out by hand', () => {
    // 30 mm / 25.4 * 300 = 354.33, 40 mm = 472.44, 2 in = 600, 35 mm = 413.39, 45 mm = 531.496, 100 mm = 1181.1, 150 mm = 1771.65.
    expect(DPI).toBe(300);
    expect([mmToPx(30), mmToPx(40), mmToPx(50.8), mmToPx(35), mmToPx(45), mmToPx(100), mmToPx(150)]).toEqual([354, 472, 600, 413, 531, 1181, 1772]);
  });

  it('every format has its rule inside itself and a target inside the rule', () => {
    for (const f of ID_FORMATS) {
      expect(f.head.min).toBeLessThan(f.head.target);
      expect(f.head.target).toBeLessThan(f.head.max);
      expect(f.top.min).toBeLessThan(f.top.target);
      expect(f.top.target).toBeLessThan(f.top.max);
      // Room above and the head never pass the bottom.
      expect(f.top.target + f.head.target).toBeLessThan(1);
      expect(f.background).toMatch(/^#[0-9a-f]{6}$/);
    }
    expect(idFormat('35x45').head.min * 45).toBeCloseTo(32, 9);
    expect(idFormat('35x45').head.max * 45).toBeCloseTo(36, 9);
    expect(idFormat('2x2').eyes).toEqual({ min: 0.56, max: 0.69 });
    expect(idFormat('nope' as '3x4').id).toBe('3x4');
  });
});

describe('the automatic framing', () => {
  it('puts the head at the target size and height, worked out by hand for a 3x4', () => {
    const f = idFormat('3x4');
    const frame = autoFrame(HEAD, f);
    // Head 500 px at 66% of the height: the frame is 500 / 0.66 = 757.58 px tall and 568.18 wide.
    close(frame.height, 500 / 0.66);
    close(frame.angle, 0);
    // The top edge is 9% of the height above the hair: 300 - 0.09 * 757.58 = 231.82. The middle is half a frame lower.
    close(frame.cy, 300 - 0.09 * (500 / 0.66) + (500 / 0.66) / 2);
    close(frame.cx, 500);
    const m = measure(frame, aspectOf(f), HEAD);
    close(m.head, 0.66);
    close(m.top, 0.09);
  });

  it('levels the eyes of a tilted head and measures it the same', () => {
    for (const deg of [-14, -5, 7, 12]) {
      const head = turned(HEAD, deg);
      close((eyeAngle(head.eyes) * 180) / Math.PI, deg);
      for (const f of ID_FORMATS) {
        const frame = autoFrame(head, f);
        const straight = autoFrame(HEAD, f);
        close(frame.height, straight.height);
        const m = measure(frame, aspectOf(f), head);
        expect(m.head).toBeGreaterThanOrEqual(f.head.min);
        expect(m.head).toBeLessThanOrEqual(f.head.max);
        // Both eyes land on the same height of the frame.
        const aspect = aspectOf(f);
        close(toFrame(frame, aspect, head.eyes[0])[1], toFrame(frame, aspect, head.eyes[1])[1]);
      }
    }
  });

  it('keeps the eyes of the 2x2 inside the band of the United States', () => {
    const f = idFormat('2x2');
    const m = measure(autoFrame(HEAD, f), aspectOf(f), HEAD);
    expect(m.eyes).toBeGreaterThanOrEqual(0.56);
    expect(m.eyes).toBeLessThanOrEqual(0.69);
    // Head 60%: 500 / 0.6 = 833.3 px for 2 in, so 1.2 in of head, inside 1 to 1 3/8 in.
    expect(m.head * 2).toBeGreaterThanOrEqual(1);
    expect(m.head * 2).toBeLessThanOrEqual(1.375);
  });

  it('gives up room above and then grows the head, inside the rule, when the photo ends close under the chin', () => {
    const f = idFormat('3x4');
    const free = autoFrame(HEAD, f);
    // The frame at the target goes to 231.82 + 757.58 = 989.4: a photo 960 px high ends before it.
    expect(bottomInside(free, aspectOf(f), 960)).toBe(false);
    const fitted = autoFrame(HEAD, f, 960);
    expect(bottomInside(fitted, aspectOf(f), 960)).toBe(true);
    const m = measure(fitted, aspectOf(f), HEAD);
    expect(m.head).toBeLessThanOrEqual(f.head.max + 1e-9);
    expect(m.top).toBeGreaterThanOrEqual(f.top.min - 1e-9);
    // A photo that ends at the chin cannot fit inside the rule: the target wins.
    const none = autoFrame(HEAD, f, 805);
    close(none.height, free.height);
  });

  it('draws with the matrix the same points the frame reads', () => {
    const f = idFormat('35x45');
    const aspect = aspectOf(f);
    const frame = autoFrame(turned(HEAD, 9), f);
    const outH = 531;
    const [a, b, c, d, e, g] = frameMatrix(frame, aspect, outH);
    for (const p of [[420, 470], [610, 820], [500, 300]] as Pt[]) {
      const uv = toFrame(frame, aspect, p);
      close(a * p[0] + c * p[1] + e, uv[0] * outH * aspect, 6);
      close(b * p[0] + d * p[1] + g, uv[1] * outH, 6);
      const back = fromFrame(frame, aspect, uv);
      close(back[0], p[0]);
      close(back[1], p[1]);
    }
  });

  it('pans with the finger and zooms around the held point, inside the limits', () => {
    const f = idFormat('3x4');
    const aspect = aspectOf(f);
    const frame = autoFrame(HEAD, f);
    // A drag of 100 px right on a view 400 px high moves the photo right: the frame goes left by 100 * 757.58 / 400.
    const moved = pan(frame, 100, 0, 400);
    close(moved.cx, frame.cx - (100 * frame.height) / 400);
    const held: Pt = [0.3, 0.4];
    const zoomed = zoom(frame, 1.5, held, aspect, frame.height);
    close(zoomed.height, frame.height / 1.5);
    const p0 = fromFrame(frame, aspect, held);
    const p1 = fromFrame(zoomed, aspect, held);
    close(p0[0], p1[0]);
    close(p0[1], p1[1]);
    close(zoom(frame, 100, held, aspect, frame.height).height, frame.height / ZOOM_IN);
    close(zoom(frame, 0.01, held, aspect, frame.height).height, frame.height * ZOOM_OUT);
  });

  it('shows a whole photo before a face is found, and draws the guide where the head goes', () => {
    const w = wholeFrame(3000, 4000, 0.75);
    expect(w.height).toBe(4000);
    expect(wholeFrame(4000, 3000, 0.75).height).toBeCloseTo(4000 / 0.75, 9);
    const o = guideOval(idFormat('3x4'));
    close(o.cy - o.ry, 0.09);
    close(o.cy + o.ry, 0.75);
    const { along, down } = axes(0);
    expect(along).toEqual([1, 0]);
    close(down[1], 1);
  });
});

describe('the 10x15 sheet', () => {
  it('fits the copies worked out by hand, with 5.5 mm of margin and 2 mm between copies', () => {
    // 3x4 standing: (89 + 2) / 32 = 2 across and (139 + 2) / 42 = 3 down, 6. Lying: (139 + 2) / 32 = 4 by
    // (89 + 2) / 42 = 2, 8: lying wins. 5x7: 1 by 1 standing, 2 by 1 lying. 2x2 in (50.8 mm): 1 by 2 or 2 by 1.
    // 35x45: (91 / 37) = 2 by (141 / 47) = 3.
    const counts = Object.fromEntries(ID_FORMATS.map((f) => [f.id, planSheet(f).copies.length]));
    expect(counts).toEqual({ '3x4': 8, '5x7': 2, '2x2': 2, '35x45': 6 });
    expect(planSheet(idFormat('3x4'))).toMatchObject({ width: 150, height: 100, cols: 4, rows: 2 });
    expect(fitCount(89, 30, 2)).toBe(2);
    expect(fitCount(139, 30, 2)).toBe(4);
    expect(SHEET_MARGIN_MM).toBe(5.5);
    expect(SHEET_SAFE_MM).toBe(3);
    expect(SHEET_GAP_MM).toBe(2);
  });

  it('keeps every copy inside the margin and apart from the others', () => {
    for (const f of ID_FORMATS) {
      const s = planSheet(f);
      for (const [i, c] of s.copies.entries()) {
        expect(c.x).toBeGreaterThanOrEqual(SHEET_MARGIN_MM - 1e-9);
        expect(c.y).toBeGreaterThanOrEqual(SHEET_MARGIN_MM - 1e-9);
        expect(c.x + c.w).toBeLessThanOrEqual(s.width - SHEET_MARGIN_MM + 1e-9);
        expect(c.y + c.h).toBeLessThanOrEqual(s.height - SHEET_MARGIN_MM + 1e-9);
        for (const o of s.copies.slice(i + 1)) {
          const apartX = o.x >= c.x + c.w + SHEET_GAP_MM - 1e-9 || c.x >= o.x + o.w + SHEET_GAP_MM - 1e-9;
          const apartY = o.y >= c.y + c.h + SHEET_GAP_MM - 1e-9 || c.y >= o.y + o.h + SHEET_GAP_MM - 1e-9;
          expect(apartX || apartY).toBe(true);
        }
      }
    }
  });

  it('is 1772 by 1181 pixels, lying, with copies of the exact size of the photo file', () => {
    const f = idFormat('3x4');
    const px = sheetPixels(planSheet(f), f);
    expect([px.width, px.height]).toEqual([1772, 1181]);
    expect(px.copies.every((c) => c.w === 354 && c.h === 472)).toBe(true);
    // The block is 4 * 30 + 3 * 2 = 126 mm wide and 82 mm high: the first copy at 12 mm and 9 mm, 141.7 and 106.3 px.
    expect(px.copies[0]).toMatchObject({ x: 142, y: 106 });
    expect(px.copies[1].x - px.copies[0].x).toBe(Math.round((32 / 25.4) * 300));
  });

  it('keeps the cut marks 3 mm from the edge, where a print that fills the paper may crop', () => {
    for (const f of ID_FORMATS) {
      const s = planSheet(f);
      expect(s.marks.length).toBeGreaterThan(0);
      for (const m of s.marks) {
        for (const v of [m.x1, m.x2]) expect(Math.min(v, s.width - v)).toBeGreaterThanOrEqual(SHEET_SAFE_MM - 1e-9);
        for (const v of [m.y1, m.y2]) expect(Math.min(v, s.height - v)).toBeGreaterThanOrEqual(SHEET_SAFE_MM - 1e-9);
        // Long enough to lay a ruler on, even where the copies come closest to the edge.
        expect(Math.hypot(m.x2 - m.x1, m.y2 - m.y1)).toBeGreaterThanOrEqual(2 - 1e-9);
      }
    }
  });

  it('puts the cut marks in the margin, in line with every edge, and never on a photo', () => {
    const f = idFormat('3x4');
    const s = planSheet(f);
    // Eight vertical lines of cut (two per column) and four horizontal, each marked at both ends.
    expect(s.marks.length).toBe(24);
    for (const m of s.marks) {
      for (const c of s.copies) {
        const crosses = Math.max(m.x1, m.x2) > c.x && Math.min(m.x1, m.x2) < c.x + c.w && Math.max(m.y1, m.y2) > c.y && Math.min(m.y1, m.y2) < c.y + c.h;
        expect(crosses).toBe(false);
      }
      expect(Math.hypot(m.x2 - m.x1, m.y2 - m.y1)).toBeLessThanOrEqual(5 + 1e-9);
    }
    expect(cutMarks([], 100, 150)).toEqual([]);
  });
});

describe('the dpi in the file', () => {
  const jfif = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0xff, 0xd9]);

  it('sets 300 dpi in the JFIF header a browser writes with no unit', () => {
    expect(readDpi(jfif)).toBeNull();
    const out = withDpi(jfif, 300);
    expect(out.length).toBe(jfif.length);
    expect(readDpi(out)).toBe(300);
    expect([...out.subarray(13, 18)]).toEqual([1, 0x01, 0x2c, 0x01, 0x2c]);
  });

  it('adds a JFIF header to a JPEG with none, and leaves anything else alone', () => {
    const bare = new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0x00, 0x02, 0xff, 0xd9]);
    const out = withDpi(bare, 300);
    expect(out.length).toBe(bare.length + 18);
    expect(readDpi(out)).toBe(300);
    expect([...out.subarray(20)]).toEqual([...bare.subarray(2)]);
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
    expect(withDpi(png, 300)).toBe(png);
  });
});

/** A face with eyes, made by hand in image UV: eye contours start at the outer corner, lower lid, inner corner, upper lid. */
function faceWith(open: number, nose = 0.5) {
  const eye = (cx: number): Pt[] => {
    const pts: Pt[] = [];
    for (let i = 0; i < 16; i++) {
      const t = (i / 16) * Math.PI * 2;
      pts.push([cx + Math.cos(t) * 0.05, 0.4 + Math.sin(t) * 0.05 * open]);
    }
    return pts;
  };
  const outline: Pt[] = Array.from({ length: 36 }, (_, i) => {
    const t = (i / 36) * Math.PI * 2 - Math.PI / 2;
    return [0.5 + Math.cos(t) * 0.2, 0.45 + Math.sin(t) * 0.25] as Pt;
  });
  return makeFace(outline, {
    eyes: [eye(0.42), eye(0.58)],
    irises: [],
    innerLips: [],
    outerLips: [],
    marks: { noseTip: [nose, 0.48], jawCorners: [], cheekbones: [], temples: [], noseWings: [], bridge: [0.5, 0.4], bridgeMiddle: [0.5, 0.42], noseBase: [0.5, 0.5] },
    cheeks: [
      [[0.35, 0.5], [0.42, 0.5], [0.42, 0.56], [0.35, 0.56]],
      [[0.58, 0.5], [0.65, 0.5], [0.65, 0.56], [0.58, 0.56]],
    ],
  });
}

describe('what the hints read', () => {
  it('tells open eyes from closed ones', () => {
    // The contour is a circle squashed to `open`: height over width is `open` itself.
    expect(eyeOpenness(faceWith(0.3))[0]).toBeCloseTo(0.3, 2);
    expect(eyeOpenness(faceWith(0.05))[1]).toBeCloseTo(0.05, 2);
  });

  it('measures the gap between the lips against the width of the mouth', () => {
    // A mouth 100 px wide with the inner lips 20 px apart in the middle, on a photo of 1000 by 500.
    const lips = Array.from({ length: 20 }, () => [0.45, 0.6] as [number, number]);
    lips[0] = [0.45, 0.6];
    lips[10] = [0.55, 0.6];
    lips[5] = [0.5, 0.58];
    lips[15] = [0.5, 0.62];
    const face = { ...faceWith(0.3), parts: { ...faceWith(0.3).parts, innerLips: lips } };
    close(mouthGap(face, 1000, 500), 20 / 100);
  });

  it('measures how far the nose is from the middle of the eyes', () => {
    expect(turnOf(faceWith(0.3), 1000, 1000)).toBeCloseTo(0, 6);
    // Eyes 160 px apart; the nose 40 px to one side is a quarter of that.
    expect(turnOf(faceWith(0.3, 0.54), 1000, 1000)).toBeCloseTo(0.25, 6);
  });

  it('finds light from one side by the two cheeks', () => {
    const face = faceWith(0.3);
    const w = 40;
    const h = 50;
    const even = new Float32Array(w * h).fill(0.6);
    expect(sideLight(face, even, w, h)).toBeCloseTo(0, 6);
    const side = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) side[y * w + x] = x < w / 2 ? 0.3 : 0.6;
    expect(sideLight(face, side, w, h)).toBeCloseTo(0.5, 2);
  });

  it('finds the top of the hair in a matte', () => {
    const face = faceWith(0.3);
    const W = 1000;
    const H = 1000;
    // The outline goes from y = 200 to 700 px. Hair covers the band down from y = 100.
    const alpha = new Uint8Array(W * H);
    for (let y = 100; y < H; y++) for (let x = 350; x < 650; x++) alpha[y * W + x] = 255;
    const crown = crownFromMatte(face, W, H, alpha, W, H, { x: 0, y: 0, w: W, h: H })!;
    expect(crown[1]).toBeGreaterThan(98);
    expect(crown[1]).toBeLessThan(106);
    expect(crownFromMatte(face, W, H, new Uint8Array(W * H), W, H, { x: 0, y: 0, w: W, h: H })).toBeNull();
  });

  const reading = (patch: Partial<Reading>): Reading => ({
    faces: 1,
    headPx: 2000,
    format: idFormat('3x4'),
    crownCut: false,
    openness: [0.3, 0.3],
    mouth: 0,
    tilt: 0,
    turn: 0,
    light: 0,
    ...patch,
  });

  it('says nothing about a good photo, and says what to do about each problem', () => {
    expect(hints(reading({}))).toEqual([]);
    const ids = (r: Partial<Reading>) => hints(reading(r)).map((h) => h.id);
    expect(ids({ faces: 0 })).toEqual(['none']);
    expect(ids({ faces: 2 })).toEqual(['many']);
    expect(ids({ crownCut: true })).toEqual(['crown']);
    expect(ids({ redEyes: 1 })).toEqual(['redeye']);
    expect(ids({ openness: [0.3, 0.06] })).toEqual(['eyes']);
    expect(ids({ tilt: -12 })).toEqual(['tilt']);
    expect(ids({ turn: 0.3 })).toEqual(['turn']);
    expect(ids({ light: 0.4 })).toEqual(['light']);
    expect(ids({ mouth: 0.2 })).toEqual(['mouth']);
    expect(ids({ mouth: 0.02 })).toEqual([]);
    // A 3x4 head of 66% of 40 mm at 300 dpi is 26.4 / 25.4 * 300 = 311.8 px.
    close(headNeeded(idFormat('3x4')), (40 * 0.66 * 300) / 25.4);
    expect(ids({ headPx: 200 })).toEqual(['small']);
    expect(ids({ headPx: 300 })).toEqual([]);
    for (const h of hints(reading({ crownCut: true, light: 1, tilt: 20 }))) expect(h.text.length).toBeLessThan(110);
  });

  it('says when the clothes were drawn on, and for the US that an edited photo may be refused', () => {
    expect(clothesHint(idFormat('3x4'), 0)).toBeNull();
    expect(clothesHint(idFormat('3x4'), MADE_UP_SHARE / 2)).toBeNull();
    const br = clothesHint(idFormat('3x4'), 0.2)!;
    expect(br.id).toBe('shoulders');
    expect(br.text).toContain('tire outra foto mostrando os ombros');
    expect(br.text).not.toContain('EUA');
    expect(clothesHint(idFormat('2x2'), 0.2)!.text).toContain('pode recusar foto editada');
  });
});

describe('the part of the frame drawn on', () => {
  it('counts only what lies outside the photo below the chin', () => {
    const f = frameFor(HEAD, idFormat('3x4'));
    const a = aspectOf(idFormat('3x4'));
    // A photo far larger than the frame: nothing is drawn on.
    expect(madeUpShare(f, a, 5000, 5000, 800)).toBe(0);
    // A photo that stops at the chin: the frame below it is drawn on, a bit less than what lies below the chin.
    const below = madeUpShare(f, a, 5000, 800, 800);
    const [, chinV] = toFrame(f, a, HEAD.chin);
    expect(below).toBeGreaterThan(0);
    close(below, 1 - chinV, 1);
    // Above the chin, outside the photo is only background.
    expect(madeUpShare(f, a, 5000, 800, 5000)).toBe(0);
  });
});

describe('what counts as a face for a document photo', () => {
  /** A face box in UV of a square photo of 1000 px, with level eyes unless `tilt`. */
  const boxFace = (size: number, aspect: number, tilt = 0) => {
    const w = size;
    const h = size * aspect;
    const outline: Pt[] = Array.from({ length: 36 }, (_, i) => {
      const t = (i / 36) * Math.PI * 2;
      return [0.5 + (Math.cos(t) * w) / 2, 0.5 + (Math.sin(t) * h) / 2] as Pt;
    });
    const dy = Math.tan((tilt * Math.PI) / 180) * w * 0.3;
    const eye = (cx: number, cy: number): Pt[] => Array.from({ length: 16 }, (_, i) => [cx + Math.cos((i / 16) * Math.PI * 2) * w * 0.08, cy + Math.sin((i / 16) * Math.PI * 2) * w * 0.03] as Pt);
    return makeFace(outline, { eyes: [eye(0.5 - w * 0.15, 0.45 - dy / 2), eye(0.5 + w * 0.15, 0.45 + dy / 2)], irises: [], innerLips: [], outerLips: [] });
  };

  it('takes a real face and refuses what only a screenshot shows', () => {
    // A face of a document photo: large, taller than wide, level.
    expect(plausibleFace(boxFace(0.5, 1.2), 1000, 1000)).toBe(true);
    // One oddity alone, as a small face or a leaning head, still counts.
    expect(plausibleFace(boxFace(0.05, 1.2), 1000, 1000)).toBe(true);
    expect(plausibleFace(boxFace(0.5, 1.2, 28), 1000, 1000)).toBe(true);
    // A small, square, leaning shape, as a detector finds in a screenshot: no face.
    expect(plausibleFace(boxFace(0.05, 0.95, 25), 1000, 1000)).toBe(false);
    expect(plausibleFace(boxFace(0.05, 0.95), 1000, 1000)).toBe(false);
  });

  it('counts another face only when it is a person beside, not a picture on the wall', () => {
    const big = boxFace(0.5, 1.2);
    const beside = boxFace(0.4, 1.2);
    const wall = boxFace(0.12, 1.2);
    expect(documentFaces([wall, big], 1000, 1000)).toEqual([big]);
    expect(documentFaces([big, beside], 1000, 1000)).toHaveLength(2);
    expect(documentFaces([boxFace(0.05, 0.95, 25)], 1000, 1000)).toEqual([]);
  });
});

describe('where a download went', () => {
  it('tells the device from the browser', () => {
    expect(deviceOf('Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 Chrome/126 Mobile Safari/537.36')).toBe('android');
    expect(deviceOf('Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148')).toBe('iphone');
    expect(deviceOf('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126 Safari/537.36')).toBe('computer');
  });

  it('names the folder of each device, and the chosen one when the person picked it', () => {
    expect(savedWhere('android', false)).toContain('Download');
    expect(savedWhere('iphone', false)).toContain('Arquivos');
    expect(savedWhere('computer', false)).toContain('Downloads');
    expect(savedWhere('android', true)).toBe('Está na pasta que você escolheu.');
  });

  it('asks the shop to print the sheet at its real size', () => {
    expect(PRINT_SHEET).toContain('10x15 em tamanho real');
    expect(PRINT_SHEET).toContain('sem ampliar nem cortar');
  });
});

describe('the cutout', () => {
  it('keeps only what is joined to the face', () => {
    const w = 60;
    const h = 40;
    const alpha = new Float32Array(w * h);
    // A person on the left and a pillow apart on the right.
    for (let y = 5; y < 35; y++) for (let x = 5; x < 25; x++) alpha[y * w + x] = 1;
    for (let y = 10; y < 20; y++) for (let x = 45; x < 55; x++) alpha[y * w + x] = 0.9;
    const kept = keepJoined(alpha, w, h, { x: 15, y: 15 });
    expect(kept[15 * w + 15]).toBe(1);
    expect(kept[15 * w + 50]).toBe(0);
    expect(keepJoined(alpha, w, h, null)).toBe(alpha);
  });

  it('takes the old background out of the colors of a soft edge', () => {
    const w = 64;
    const h = 64;
    const rgba = new Uint8ClampedArray(w * h * 4);
    const alpha = new Float32Array(w * h);
    // Dark wall (20) behind light hair (220); the right half is hair, with a soft column of 50% between.
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const a = x < 30 ? 0 : x === 30 ? 0.5 : 1;
        const v = a * 220 + (1 - a) * 20;
        const i = y * w + x;
        alpha[i] = a;
        rgba.set([v, v, v, 255], i * 4);
      }
    }
    const cut = unmix(rgba, alpha, w, h);
    const edge = (32 * w + 30) * 4;
    // The photo shows 120 there; taken apart, the hair comes back near 220 (the soft column itself lifts the
    // estimate of the wall a little), and the alpha is 50%.
    expect(rgba[edge]).toBe(120);
    expect(cut[edge]).toBeGreaterThan(190);
    expect(cut[edge + 3]).toBe(128);
  });
});

describe('the page of /3x4', () => {
  const index = '<!doctype html><html><head><meta name="description" content="x" /><title>Glowup</title></head><body></body></html>';

  it('has its own title, description and preview, and keeps the app', () => {
    const page = idPhotoPage(index);
    expect(page).toContain('<title>Foto 3x4 para documento, pronta para imprimir | Glowup</title>');
    expect(page).toContain('property="og:image" content="https://glowup.rascunhos.app/og-3x4.png"');
    expect(page).toContain('rel="canonical" href="https://glowup.rascunhos.app/3x4"');
    expect(page).toContain('<body></body>');
    expect(page.match(/name="description"/g)).toHaveLength(1);
  });

  it('does not repeat the address and the preview of the home page', () => {
    const page = idPhotoPage(readFileSync('index.html', 'utf8'));
    for (const tag of ['rel="canonical"', 'property="og:url"', 'property="og:title"', 'property="og:description"']) {
      expect(page.split(tag)).toHaveLength(2);
    }
    expect(page).not.toContain('"https://glowup.rascunhos.app/"');
  });

  it('refuses an index.html whose head changed, instead of shipping a page without them', () => {
    expect(() => idPhotoPage('<html><head></head></html>')).toThrow();
  });
});
