/**
 * Cuts a full-page screenshot into sections the vision model can read.
 *
 * A full-page screenshot of a case study is very tall (often 15,000px or more).
 * Sent whole, the model would shrink it until the text is unreadable. So the
 * browser cuts it, top to bottom, into sections of SECTION_WIDTH ×
 * SECTION_HEIGHT with a small overlap, so a line split by a cut is whole in
 * one of the two sections. Plain side margins (Behance centres its content)
 * are trimmed first, so the text is as large as it can be. A screenshot too
 * long for the section cap is narrowed (never below MIN_WIDTH) before the end
 * is dropped, because the end is usually the outcome and the learnings.
 *
 * Runs in the browser only. The section images go to the server for the run
 * and are never stored (§9). The small thumbnails stay on the page.
 */
import type { PastedImage } from "@/src/steps/pasted";

export const SECTION_WIDTH = 1000;
export const SECTION_HEIGHT = 1200;
export const SECTION_OVERLAP = 60;
/** Below this width, text in a typical case study gets too small to read reliably. */
export const MIN_WIDTH = 700;
/** Mirrors limits.screenshotSectionCap in config/limits.ts; the server enforces the real one. */
export const SECTION_CAP = 12;
/** The whole request must stay under the host's 4.5 MB body limit. */
const MAX_TOTAL_B64 = 3_800_000;
const QUALITIES = [0.72, 0.58, 0.45];

export interface CutScreenshot {
  name: string;
  sections: PastedImage[];
  /** Small previews for the page, one per section. */
  thumbs: string[];
  /** Sections past the cap, not sent. */
  omitted: number;
}

/** Where each section starts, top to bottom. A final sliver already covered by the overlap is skipped. */
export function sectionStarts(height: number, tile = SECTION_HEIGHT, overlap = SECTION_OVERLAP): number[] {
  const step = Math.max(1, tile - overlap);
  const starts: number[] = [];
  for (let y = 0; y < height; y += step) {
    if (y > 0 && height - y <= overlap) break;
    starts.push(y);
  }
  return starts.length ? starts : [0];
}

/**
 * The widest section width, from SECTION_WIDTH down to MIN_WIDTH in 50px
 * steps, at which every page fits within the cap. Pages narrower than the
 * width keep their own width. If none fits, MIN_WIDTH, and the end is dropped.
 */
export function fitWidth(pages: { width: number; height: number }[], cap = SECTION_CAP): number {
  const count = (w: number) =>
    pages.reduce((n, p) => {
      const scale = Math.min(1, w / p.width);
      return n + sectionStarts(Math.round(p.height * scale)).length;
    }, 0);
  for (let w = SECTION_WIDTH; w > MIN_WIDTH; w -= 50) if (count(w) <= cap) return w;
  return MIN_WIDTH;
}

/**
 * Columns to keep, from a per-column "is this plain margin" test. Only trims
 * when both sides together are at least 8% of the width, and keeps a little
 * padding so nothing at the edge of the content is cut.
 */
export function trimBounds(plainColumns: boolean[]): { left: number; right: number } {
  const w = plainColumns.length;
  let left = 0;
  while (left < w && plainColumns[left]) left += 1;
  let right = w;
  while (right > left && plainColumns[right - 1]) right -= 1;
  if (right <= left || left + (w - right) < w * 0.08) return { left: 0, right: w };
  const pad = Math.round(w * 0.015);
  return { left: Math.max(0, left - pad), right: Math.min(w, right + pad) };
}

/** Cut one or more screenshots, in the order given, into sections. */
export async function cutScreenshots(files: File[]): Promise<CutScreenshot> {
  const pieces: { bitmap: ImageBitmap; sx: number; sy: number; sw: number; sh: number; dh: number }[] = [];
  const bitmaps: ImageBitmap[] = [];
  try {
    const pages: { bitmap: ImageBitmap; left: number; cropW: number }[] = [];
    for (const file of files) {
      const bitmap = await createImageBitmap(file);
      bitmaps.push(bitmap);
      const { left, right } = trimBounds(plainColumns(bitmap));
      pages.push({ bitmap, left, cropW: right - left });
    }
    const width = fitWidth(pages.map((p) => ({ width: p.cropW, height: p.bitmap.height })));
    for (const { bitmap, left, cropW } of pages) {
      const scale = Math.min(1, width / cropW);
      const scaledH = Math.round(bitmap.height * scale);
      for (const y of sectionStarts(scaledH)) {
        const dh = Math.min(SECTION_HEIGHT, scaledH - y);
        pieces.push({ bitmap, sx: left, sy: y / scale, sw: cropW, sh: dh / scale, dh });
      }
    }
    const kept = pieces.slice(0, SECTION_CAP);
    const omitted = pieces.length - kept.length;

    let sections: PastedImage[] = [];
    for (const q of QUALITIES) {
      sections = kept.map((p) => draw(p.bitmap, p.sx, p.sy, p.sw, p.sh, Math.round(Math.min(width, p.sw)), p.dh, q));
      if (sections.reduce((n, s) => n + s.data.length, 0) <= MAX_TOTAL_B64) break;
    }
    const thumbs = kept.map((p) => {
      const tw = 104;
      const th = Math.max(1, Math.round((p.dh / Math.min(width, p.sw)) * tw));
      return `data:image/jpeg;base64,${draw(p.bitmap, p.sx, p.sy, p.sw, p.sh, tw, th, 0.7).data}`;
    });
    const name = files.length === 1 ? files[0].name : `${files.length} screenshots`;
    return { name, sections, thumbs, omitted };
  } finally {
    for (const b of bitmaps) b.close();
  }
}

function draw(bitmap: ImageBitmap, sx: number, sy: number, sw: number, sh: number, dw: number, dh: number, quality: number): PastedImage {
  const canvas = document.createElement("canvas");
  canvas.width = dw;
  canvas.height = dh;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No canvas");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, dw, dh);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, dw, dh);
  return { data: canvas.toDataURL("image/jpeg", quality).split(",")[1] ?? "", width: dw, height: dh };
}

/**
 * Which columns are plain margin: the whole screenshot squashed to a small
 * grid, and a column counts as margin when every sample in it matches the
 * colour of the top-left corner.
 */
function plainColumns(bitmap: ImageBitmap): boolean[] {
  const cols = Math.min(400, bitmap.width);
  const rows = 160;
  const canvas = document.createElement("canvas");
  canvas.width = cols;
  canvas.height = rows;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return new Array(bitmap.width).fill(false);
  ctx.drawImage(bitmap, 0, 0, cols, rows);
  const px = ctx.getImageData(0, 0, cols, rows).data;
  const base = [px[0], px[1], px[2]];
  const plain: boolean[] = [];
  for (let x = 0; x < cols; x += 1) {
    let ok = true;
    for (let y = 0; y < rows && ok; y += 1) {
      const i = (y * cols + x) * 4;
      ok = Math.abs(px[i] - base[0]) < 8 && Math.abs(px[i + 1] - base[1]) < 8 && Math.abs(px[i + 2] - base[2]) < 8;
    }
    plain.push(ok);
  }
  // Back to the screenshot's own pixel columns.
  const out: boolean[] = new Array(bitmap.width);
  for (let x = 0; x < bitmap.width; x += 1) out[x] = plain[Math.min(cols - 1, Math.floor((x / bitmap.width) * cols))];
  return out;
}
