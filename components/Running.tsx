"use client";

/**
 * The running view (round 2, "Morph"). Nothing on the landing goes away; it
 * changes job. The field becomes the progress bar, with a moving gradient
 * border while the review is alive and a plain one once it stops. The level
 * chips become the six steps. When the review is ready the field says so,
 * with a green tick, and offers to open it.
 *
 * Everything that moves is tied to something real:
 *  - the step chips follow the step events;
 *  - the line under the chips is the pipeline's latest note;
 *  - for a screenshot, the section strip ticks off sections as the server
 *    finishes reading them;
 *  - "taking longer than usual" appears only once a step passes twice its
 *    usual time, with the age of the last server heartbeat, so slow and stuck
 *    look different. Thirty seconds of silence means the stream is gone.
 */
import { useEffect, useRef, useState } from "react";
import { ui } from "@/content/ui";
import { activity } from "@/content/activity";
import { STEP_ORDER, type StepName } from "@/src/pipeline/steps";
import { DEFAULT_SECONDS, type StepTiming } from "@/src/lib/timings";
import type { RunState } from "@/src/ui/runState";
import { clock } from "@/src/ui/format";
import { Mark } from "@/components/Mark";
import { Tick } from "@/components/Glyph";
import { copy } from "@/content/copy";

const SILENT_MS = 30_000;

export function Running({ run, running, startedAt, endedAt, shots, onCancel, onRetry, onOpenReport }: {
  run: RunState;
  running: boolean;
  startedAt: number;
  endedAt: number | null;
  /** Thumbnails of the screenshot sections, when the run reads a screenshot. */
  shots: string[] | null;
  onCancel: () => void;
  onRetry: () => void;
  onOpenReport: () => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  const [usual, setUsual] = useState<Record<StepName, number>>(DEFAULT_SECONDS);
  const readyRef = useRef<HTMLButtonElement>(null);
  const m = ui.morph;

  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [running]);

  // "Usually about a minute": medians of logged runs, defaults until enough exist.
  useEffect(() => {
    let cancelled = false;
    fetch("/api/timings")
      .then((r) => (r.ok ? (r.json() as Promise<StepTiming[]>) : Promise.reject(new Error(String(r.status)))))
      .then((rows) => {
        if (cancelled) return;
        const next = { ...DEFAULT_SECONDS };
        for (const row of rows) next[row.step] = row.seconds;
        setUsual(next);
      })
      .catch(() => { /* defaults stay */ });
    return () => { cancelled = true; };
  }, []);

  const report = run.report && run.report.ok ? run.report : null;
  const ready = !!report;
  useEffect(() => {
    if (ready) readyRef.current?.focus({ preventScroll: true });
  }, [ready]);

  const failedStep = STEP_ORDER.find((s) => run.steps[s] === "failed") ?? null;
  const silent = running && now - run.lastEventAt > SILENT_MS;
  const stopped = (!running && !ready) || silent;
  const alive = running && !silent;

  const activeIndex = STEP_ORDER.findIndex((s) => run.steps[s] === "running");
  const active = activeIndex >= 0 ? STEP_ORDER[activeIndex] : null;
  const shownStep = activeIndex >= 0 ? activeIndex + 1 : STEP_ORDER.filter((s) => run.steps[s] !== "pending").length || 1;
  const totalUsual = STEP_ORDER.reduce((sum, s) => sum + usual[s], 0);
  const elapsed = (endedAt ?? now) - startedAt;
  const since = active && run.startedAt[active] ? Math.max(0, Math.round((now - run.startedAt[active]!) / 1000)) : 0;
  const slow = !!active && alive && since > Math.max(usual[active] * 2, usual[active] + 10);

  // Screenshot progress, from the server's own section events.
  const sec = run.sections;
  const total = sec?.total ?? shots?.length ?? 0;
  const doneSet = new Set(sec?.done ?? []);
  const failedSet = new Set(sec?.failed ?? []);
  const readingShots = !!shots && run.steps.fetch !== "done" && !stopped;
  const finished = doneSet.size + failedSet.size;
  const liveSection = readingShots ? Array.from({ length: total }, (_, i) => i + 1).find((i) => !doneSet.has(i) && !failedSet.has(i)) ?? null : null;

  const classification = run.classify && run.classify.ok ? run.classify : null;
  const title = (classification && classification.selectedIndex !== null && classification.classification.case_studies[classification.selectedIndex]?.title) || null;

  let headline: string = title ? ui.running.reviewing(title) : readingShots ? m.readingTitle : ui.running.reviewingFallback;
  if (ready) headline = ui.running.readyHeadline;

  let doing = active ? activity.active[active] : "";
  if (readingShots) doing = finished >= total && total > 0 ? m.sectionsDone(total) : m.readingSection(Math.min(finished + 1, total || 1), total || 1);

  let meta = `${ui.running.step(shownStep)} ${readingShots ? m.shotsMeta : ui.running.total(totalUsual)}`;
  if (ready) {
    const v = report.report.verification;
    meta = ui.running.readySub(v.verified, v.made, v.dropped);
  } else if (stopped) {
    meta = silent ? ui.running.silentBody : ui.running.stoppedBody;
  }

  // The latest real fact the pipeline has said, for the line under the chips.
  const fact = shots
    ? sec
      ? run.steps.fetch === "done" ? m.wordsFrom(sec.words, sec.done.length) : sec.words > 0 ? m.wordsSoFar(sec.words) : m.starting
      : m.starting
    : latestLine(run);

  return (
    <main className="morph">
      <div className="aurora quiet" aria-hidden="true"><span className="a1" /><span className="a2" /><span className="a3" /></div>
      <section className="morph-col">
        <div className="mk-xl" aria-hidden="true">
          {alive && <div className="halo" />}
          <Mark id="run" />
        </div>
        <h1>{headline}</h1>

        <div className={`edge${ready ? " calm" : stopped ? " stopped" : ""}`}>
          <div className="edge-in" aria-live="polite">
            {!ready && !stopped && (
              <>
                <span className="spin" aria-hidden="true" />
                <span className="doing shim">{doing}</span>
                <span className="clock">{clock(elapsed)}</span>
              </>
            )}
            {ready && (
              <>
                <GreenTick />
                <span className="doing">{report.report.weakest_part ? m.ready(report.report.weakest_part.name) : m.readyNone}</span>
                <button ref={readyRef} type="button" className="read-it" onClick={onOpenReport}>{m.readIt}</button>
              </>
            )}
            {stopped && (
              <>
                <FailIcon />
                <span className="doing">{silent ? ui.running.silentTitle : m.stopped}</span>
                <button type="button" className="read-it" onClick={onRetry}>{ui.running.retry}</button>
              </>
            )}
          </div>
        </div>

        <ol className="step-chips" aria-label="Review steps">
          {STEP_ORDER.map((s) => {
            const st = run.steps[s];
            const done = st === "done" || st === "needs_choice";
            const cls = done ? "done" : st === "running" ? (alive ? "live" : "idle") : st === "failed" ? "failed" : "idle";
            return (
              <li key={s} className={`sc ${cls}`} aria-current={st === "running" ? "step" : undefined}>
                {done && <Tick />}
                {s === "fetch" && shots ? m.chipShot : m.chip[s]}
              </li>
            );
          })}
        </ol>

        {shots && (
          <ol className="shot-strip" aria-label={ui.landing.shot.stripLabel}>
            {shots.slice(0, total || shots.length).map((t, i) => {
              const n = i + 1;
              const state = doneSet.has(n) ? "done" : failedSet.has(n) ? "failed" : n === liveSection ? "live" : run.steps.fetch === "done" ? "done" : "idle";
              return (
                <li key={n} className={state}>
                  <span className="tile" style={{ backgroundImage: `url(${t})` }} role="img" aria-label={`${ui.landing.shot.section(n)}, ${state === "done" ? "read" : state === "live" ? "reading" : state === "failed" ? "couldn't be read" : "waiting"}`}>
                    {state === "done" && <GreenTick small />}
                  </span>
                  <span className="n">{n}</span>
                </li>
              );
            })}
          </ol>
        )}

        {fact && !stopped && <p className="fact">{!shots && <Tick />}{fact}</p>}

        {slow && active && (
          <div className="notice" role="status">
            <b>{ui.running.slowTitle}</b>
            <span><i className="beat" aria-hidden="true" />{ui.running.slowBody(Math.max(0, Math.round((now - run.lastEventAt) / 1000)), usual[active])}</span>
          </div>
        )}

        <div className="morph-meta">
          <span>{meta}</span>
          {running && !ready && !stopped && <button type="button" className="b-quiet" onClick={onCancel}>{ui.running.cancel}</button>}
          {stopped && <button type="button" className="b-quiet" onClick={onCancel}>{ui.header.newReview}</button>}
        </div>

        <div className="sr" aria-live="polite">
          {ready ? ui.running.readyHeadline : failedStep ? ui.running.stoppedTitle : active ? `${ui.running.step(activeIndex + 1)} ${copy.running.steps[active]}` : ""}
        </div>
      </section>
    </main>
  );
}

/** The newest note from the newest step that has one. */
function latestLine(run: RunState): string | null {
  for (let i = STEP_ORDER.length - 1; i >= 0; i -= 1) {
    const lines = run.lines[STEP_ORDER[i]];
    if (lines.length) return lines[lines.length - 1];
  }
  return null;
}

function GreenTick({ small = false }: { small?: boolean }) {
  const s = small ? 18 : 22;
  return (
    <svg className={small ? "badge" : "done-ic"} width={s} height={s} viewBox="0 0 20 20" aria-hidden="true">
      <circle cx="10" cy="10" r="10" fill="var(--present)" />
      <path d="M6 10.2l2.7 2.7L14 7.6" fill="none" stroke="#fff" strokeWidth={small ? 2 : 1.8} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function FailIcon() {
  return (
    <svg className="done-ic" width="22" height="22" viewBox="0 0 20 20" aria-hidden="true">
      <circle cx="10" cy="10" r="9.25" fill="none" stroke="var(--missing)" strokeWidth="1.5" />
      <path d="M10 5.5v5.5" stroke="var(--missing)" strokeWidth="1.7" strokeLinecap="round" />
      <circle cx="10" cy="14" r="1" fill="var(--missing)" />
    </svg>
  );
}
