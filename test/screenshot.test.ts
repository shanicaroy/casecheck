/** The screenshot intake: sections read with the cheap model, stitched in order, then the usual run. Stand-in model. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { runPipeline, type RunEvent } from "../src/pipeline/run";
import { fromScreenshot, narrativeWords, readSections, screenshotGaps, type SectionRead } from "../src/steps/screenshot";
import type { CallModel } from "../src/lib/model";
import type { Classification } from "../src/steps/classify";
import { DIMENSION_IDS, type PlanProposal } from "../src/steps/plan";
import type { ChecksProposal } from "../src/steps/checks";

// Three sections of one page. The second repeats the first's last line, as an overlap would.
const SECTION_TEXT: Record<number, string> = {
  1: "Relay: shift swaps for nurses\nNurses swap shifts through a WhatsApp group of 200 people.",
  2: "Nurses swap shifts through a WhatsApp group of 200 people.\nI spoke to nurses at two hospitals.\n[Image: three wireframes of the swap flow]",
  3: "Relay reduced missed shifts by 40% in its first month.\nTrust mattered more to nurses than speed.",
};
const section = { data: "AAAA", width: 1000, height: 1200 };

const present = (evidence: string) => ({ status: "present" as const, evidence });
const missing = { status: "missing" as const, evidence: null };
const classification: Classification = {
  page_kind: "single_case_study",
  page_kind_reason: "One case study.",
  case_studies: [{ title: "Relay", url: null, evidence: "Relay: shift swaps for nurses" }],
  problem_type: "zero_to_one",
  seniority: "junior",
  seniority_confidence: "medium",
  case_type: ["concept"],
  inventory: { problem: present("Nurses swap shifts through a WhatsApp group of 200 people."), research: present("I spoke to nurses at two hospitals."), design_decisions: missing, tradeoffs: missing, constraints: missing, role_clarity: missing, iteration: missing, outcome: present("Relay reduced missed shifts by 40% in its first month."), learnings: present("Trust mattered more to nurses than speed.") },
  external_case_study_links: [],
  assumptions: [],
  confidence: "medium",
  notes: "",
};
const plan: PlanProposal = {
  summary: "Press on the outcome.",
  dimensions: DIMENSION_IDS.map((id) => ({ id, emphasis: id === "H" ? "press_hard" : "normal", question: null, reason: "test" })),
};
const checks: ChecksProposal = {
  findings: DIMENSION_IDS.map((id) => ({
    id,
    verdict: id === "H" ? "weak" : "present",
    evidence_kind: "quote",
    quote: id === "H" ? "Relay reduced missed shifts by 40% in its first month." : "I spoke to nurses at two hospitals.",
    image_index: null,
    image_note: null,
    confidence: "high",
    confidence_reason: null,
    reasoning: "test",
    answer_to_question: null,
    level_gap: null,
    trust_issue: id === "H",
  })),
  images_read: [],
  could_not_judge: [],
};

function fake(failSection?: number): CallModel {
  return async (call) => {
    const sectionMatch = /screenshot reading step/.test(call.system) ? /Section (\d+) of/.exec(call.user) : null;
    if (sectionMatch && Number(sectionMatch[1]) === failSection) throw new Error("vision call failed");
    const answer = sectionMatch
      ? { text: SECTION_TEXT[Number(sectionMatch[1])] }
      : /planning step/.test(call.system)
        ? plan
        : /check step/.test(call.system)
          ? checks
          : /verification step/.test(call.system)
            ? { answer: "supports", reason: "The quote shows it." }
            : /report step/.test(call.system)
              ? {
                  weakest_part: { chosen_id: "H", headline: "The outcome can't be true yet.", why_weak: "w", why_it_matters: "m", why_it_outranks: "o" },
                  one_fix: "Replace the 40% with what you tested.",
                  one_fix_detail: "d",
                  one_fix_cites: ["H"],
                  toward_target: "t",
                  toward_target_cites: ["H"],
                  secondary: [],
                }
              : classification;
    return { data: call.schema.parse(answer), usage: { tier: call.tier, model: "fake", inputTokens: 10, outputTokens: 5, cacheReadTokens: 0, durationMs: 1 } };
  };
}

test("each section is read once and yielded as it finishes", async () => {
  const reads: SectionRead[] = [];
  for await (const r of readSections([section, section, section], { callModel: fake(), concurrency: 2 })) reads.push(r);
  assert.deepEqual(reads.map((r) => r.index).sort(), [1, 2, 3]);
  assert.ok(reads.every((r) => r.ok));
});

test("stitched in page order, the overlap kept once, bracketed image lines not counted as narrative", async () => {
  const reads: SectionRead[] = [3, 1, 2].map((i) => ({ index: i, ok: true, text: SECTION_TEXT[i], words: 0, usage: null, error: null }));
  const page = fromScreenshot(reads, { sections: [], sourceUrl: "https://www.behance.net/gallery/1/relay" }, 5);
  const lines = page.text.split("\n");
  assert.equal(lines[0], "Relay: shift swaps for nurses");
  assert.equal(lines.filter((l) => l.startsWith("Nurses swap shifts")).length, 1);
  assert.equal(page.finalUrl, "https://www.behance.net/gallery/1/relay");
  assert.equal(page.images.length, 0);
  assert.equal(page.narrativeWordCount, narrativeWords(page.text));
  assert.ok(page.narrativeWordCount < page.wordCount);
});

test("a full run from a screenshot: sections announced, confidence held at medium, the source named", async () => {
  const events: RunEvent[] = [];
  const screenshot = { sections: [section, section, section], sourceUrl: "https://www.behance.net/gallery/1/relay", omitted: 1 };
  for await (const e of runPipeline(screenshot.sourceUrl, { screenshot }, { callModel: fake(), limits: { thinFloorWords: 10 } })) events.push(e);

  const sectionEvents = events.filter((e) => e.type === "step" && e.status === "section");
  assert.equal(sectionEvents.length, 3);
  const doneAt = events.findIndex((e) => e.type === "step" && e.step === "fetch" && e.status === "done");
  assert.ok(events.findIndex((e) => e.type === "step" && e.status === "section") < doneAt, "sections arrive before fetch is done");
  assert.equal(events.at(-1)?.type === "run" && events.at(-1)?.status, "complete");

  const report = events.find((e) => e.type === "step" && e.step === "report" && e.status === "done");
  assert.ok(report && report.type === "step" && report.step === "report" && report.status === "done");
  const r = report.result.report;
  assert.equal(r.weakest_part?.id, "H");
  assert.equal(r.weakest_part?.confidence, "medium");
  assert.match(r.assumptions.join("\n"), /full-page screenshot in 3 sections/);
  assert.match(r.could_not_judge.join("\n"), /last 1 section of your screenshot was past the limit/);
});

test("a section that fails is named in the limits; the rest still runs", async () => {
  const events: RunEvent[] = [];
  const screenshot = { sections: [section, section, section] };
  for await (const e of runPipeline("screenshot:sections", { screenshot }, { callModel: fake(2), limits: { thinFloorWords: 10 } })) events.push(e);
  const failed = events.filter((e) => e.type === "step" && e.status === "section" && !e.ok);
  assert.equal(failed.length, 1);
  const report = events.find((e) => e.type === "step" && e.step === "report" && e.status === "done");
  assert.ok(report && report.type === "step" && report.step === "report" && report.status === "done");
  assert.match(report.result.report.could_not_judge.join("\n"), /Section 2 of your screenshot couldn't be read/);
});

test("gaps are worded for one, several, and omitted sections", () => {
  const r = (index: number, ok: boolean): SectionRead => ({ index, ok, text: "", words: 0, usage: null, error: null });
  assert.deepEqual(screenshotGaps([r(1, true), r(2, true)], 0), []);
  assert.deepEqual(screenshotGaps([r(3, false), r(1, false)], 2), ["Sections 1, 3 of your screenshot couldn't be read.", "The last 2 sections of your screenshot were past the limit and not read."]);
});
