/**
 * The screenshot intake, for pages Case Check is not allowed to read.
 *
 * Behance (and any page behind a login) can't be fetched, so the designer adds
 * a full-page screenshot of their own case study instead. The browser cuts it
 * into sections, top to bottom, with a small overlap (src/ui/tiles.ts). This
 * step reads each section's text with the cheap vision model, a few at a time,
 * and stitches the text back together in page order.
 *
 * The result has the same shape the fetch step produces, so every later step
 * runs unchanged. The sections themselves are not passed on as page images:
 * their text is what gets reviewed, and visual craft is not judged. Nothing is
 * fetched and nothing is stored (§9).
 */
import { z } from "zod";
import type { FetchOk } from "./fetch";
import type { PastedImage } from "./pasted";
import { cleanText, wordCount } from "../lib/text";
import { loadPrompt } from "../lib/prompts";
import { callModel as defaultCallModel, type CallModel, type ModelUsage } from "../lib/model";

/** Stands in for a URL when the designer gave no link with the screenshot. */
export const SCREENSHOT_SOURCE = "screenshot:sections";

export interface ScreenshotInput {
  /** The sections, top to bottom, already cut and downscaled in the browser. */
  sections: PastedImage[];
  /** The link the screenshot is of, when there is one (a Behance page). Shown, never fetched. */
  sourceUrl?: string;
  /** Sections the browser cut but did not send, because the screenshot was longer than the cap. */
  omitted?: number;
}

export const SectionSchema = z.object({
  /** The section's case-study text, one block per line, in reading order. */
  text: z.string(),
});

export interface SectionRead {
  /** 1-based, top to bottom. */
  index: number;
  ok: boolean;
  text: string;
  words: number;
  usage: ModelUsage | null;
  error: string | null;
}

export interface ReadDeps {
  callModel?: CallModel;
  /** How many sections are read at once. */
  concurrency?: number;
}

/** Read one section. Never throws: a section that fails is reported, and the run carries on without it. */
export async function readSection(section: PastedImage, index: number, total: number, deps: ReadDeps = {}): Promise<SectionRead> {
  const callModel = deps.callModel ?? defaultCallModel;
  try {
    const { data, usage } = await callModel({
      tier: "cheap",
      system: loadPrompt("read-screenshot"),
      user: `Section ${index} of ${total} of a full-page screenshot of a UX case study, read top to bottom.`,
      images: [{ label: `Section ${index} of ${total}, ${section.width}×${section.height}:`, mediaType: "image/jpeg", data: section.data }],
      schema: SectionSchema,
      effort: "low",
      maxTokens: 4_000,
    });
    const text = cleanText(data.text);
    return { index, ok: true, text, words: narrativeWords(text), usage, error: null };
  } catch (err) {
    return { index, ok: false, text: "", words: 0, usage: null, error: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * Read every section, a few at a time, yielding each as it finishes (not in
 * page order), so the running view can tick sections off as they land.
 */
export async function* readSections(sections: PastedImage[], deps: ReadDeps = {}): AsyncGenerator<SectionRead> {
  const total = sections.length;
  const limit = Math.max(1, deps.concurrency ?? 4);
  const waiting = sections.map((_, i) => i);
  const inFlight = new Map<number, Promise<SectionRead>>();
  while (waiting.length > 0 || inFlight.size > 0) {
    while (waiting.length > 0 && inFlight.size < limit) {
      const i = waiting.shift()!;
      inFlight.set(i + 1, readSection(sections[i], i + 1, total, deps));
    }
    const done = await Promise.race(inFlight.values());
    inFlight.delete(done.index);
    yield done;
  }
}

/** Stitch the sections back together in page order, in the shape the fetch step produces. */
export function fromScreenshot(reads: SectionRead[], input: ScreenshotInput, durationMs: number): FetchOk {
  const ordered = [...reads].sort((a, b) => a.index - b.index);
  // Joined first, then cleaned, so a line repeated across an overlap is kept once.
  const text = cleanText(ordered.filter((r) => r.ok).map((r) => r.text).join("\n"));
  const firstLine = text.split("\n").find((l) => l && !l.startsWith("[")) ?? "";
  const source = input.sourceUrl || SCREENSHOT_SOURCE;
  return {
    ok: true,
    requestedUrl: source,
    finalUrl: source,
    status: 200,
    title: firstLine.slice(0, 120) || "Case study from a screenshot",
    text,
    wordCount: wordCount(text),
    imageCount: 0,
    narrativeWordCount: narrativeWords(text),
    links: [],
    images: [],
    imageCandidates: 0,
    embeds: [],
    fetchedAt: new Date().toISOString(),
    durationMs,
  };
}

/** Words of real narrative: the bracketed lines the reader adds for images and unreadable text don't count toward the floor. */
export function narrativeWords(text: string): number {
  return wordCount(text.split("\n").filter((l) => !/^\[.*\]$/.test(l.trim())).join("\n"));
}

/** One usage line for the whole step, so the owner view shows its real cost. */
export function sumUsage(reads: SectionRead[], durationMs: number): ModelUsage | undefined {
  const used = reads.map((r) => r.usage).filter((u): u is ModelUsage => u !== null);
  if (used.length === 0) return undefined;
  return {
    tier: "cheap",
    model: used[0].model,
    inputTokens: used.reduce((n, u) => n + u.inputTokens, 0),
    outputTokens: used.reduce((n, u) => n + u.outputTokens, 0),
    cacheReadTokens: used.reduce((n, u) => n + u.cacheReadTokens, 0),
    durationMs,
  };
}

/** What the review couldn't see because of the screenshot itself, for the report's limits. */
export function screenshotGaps(reads: SectionRead[], omitted: number): string[] {
  const gaps: string[] = [];
  const failed = reads.filter((r) => !r.ok).map((r) => r.index).sort((a, b) => a - b);
  if (failed.length === 1) gaps.push(`Section ${failed[0]} of your screenshot couldn't be read.`);
  if (failed.length > 1) gaps.push(`Sections ${failed.join(", ")} of your screenshot couldn't be read.`);
  if (omitted > 0) gaps.push(`The last ${omitted} section${omitted === 1 ? " of your screenshot was" : "s of your screenshot were"} past the limit and not read.`);
  return gaps;
}
