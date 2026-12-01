/** Where a long screenshot is cut, and how much margin is trimmed. Pure functions, no browser. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { sectionStarts, trimBounds, fitWidth, SECTION_HEIGHT, SECTION_OVERLAP, SECTION_WIDTH, SECTION_CAP, MIN_WIDTH } from "../src/ui/tiles";

test("a short screenshot is one section", () => {
  assert.deepEqual(sectionStarts(800), [0]);
  assert.deepEqual(sectionStarts(SECTION_HEIGHT), [0]);
});

test("sections overlap, and a final sliver already covered by the overlap is skipped", () => {
  const step = SECTION_HEIGHT - SECTION_OVERLAP;
  assert.deepEqual(sectionStarts(step * 2 + SECTION_OVERLAP), [0, step]);
  assert.deepEqual(sectionStarts(step * 2 + SECTION_OVERLAP + 1), [0, step, step * 2]);
  // Every pixel row is inside some section.
  const h = 13_900;
  const starts = sectionStarts(h);
  assert.ok(starts.at(-1)! + SECTION_HEIGHT >= h);
});

test("plain side margins are trimmed only when they are wide enough to matter", () => {
  const cols = (l: number, content: number, r: number) => [...Array(l).fill(true), ...Array(content).fill(false), ...Array(r).fill(true)];
  const wide = trimBounds(cols(200, 1000, 200));
  assert.ok(wide.left > 150 && wide.left < 200);
  assert.ok(wide.right > 1200 && wide.right < 1250);
  assert.deepEqual(trimBounds(cols(10, 1000, 10)), { left: 0, right: 1020 });
  assert.deepEqual(trimBounds(cols(0, 0, 50)), { left: 0, right: 50 });
});

test("a page too long for the cap is narrowed before its end is dropped, never below the floor", () => {
  assert.equal(fitWidth([{ width: 1000, height: 5000 }]), SECTION_WIDTH);
  // 14,000px tall at 1000 wide is 13 sections; a little narrower fits in the cap.
  const w = fitWidth([{ width: 1000, height: 14_000 }]);
  assert.ok(w < SECTION_WIDTH && w >= MIN_WIDTH);
  assert.ok(sectionStarts(Math.round(14_000 * (w / 1000))).length <= SECTION_CAP);
  // Far too long: stops at the floor, and the end is dropped later.
  assert.equal(fitWidth([{ width: 1000, height: 60_000 }]), MIN_WIDTH);
});
