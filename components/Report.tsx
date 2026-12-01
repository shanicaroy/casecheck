"use client";

/**
 * The review (round 2, iteration 3: "your story at a glance first").
 *
 * Top: the weakest part as the headline, then a bar of the nine story parts,
 * coloured present, weak or missing, with the weakest one ringed, and the
 * verification line. Below: five tabs that switch the section in view, in the
 * §14 order: the weakest part, the one fix, how it reads, what's inside, and
 * the next step (where Case Check stops, its limits and assumptions, and the
 * criteria it used). All panels are in the page, so printing shows them all.
 *
 * Status reads by shape as well as colour (solid, striped, outlined). Owner
 * mode (only with ?owner) adds the telemetry panel under the summary.
 */
import { useRef, useState, type KeyboardEvent } from "react";
import { copy } from "@/content/copy";
import { ui } from "@/content/ui";
import dimensions from "@/rubric/dimensions.json";
import type { RunState } from "@/src/ui/runState";
import type { ReportOk } from "@/src/steps/report";
import type { SurvivingFinding } from "@/src/steps/verify";
import { LEVELS } from "@/src/lib/levels";
import { capital, levelWord } from "@/src/ui/format";
import { Tick, Chevron } from "@/components/Glyph";
import { Mark } from "@/components/Mark";

const TABS = ["weak", "fix", "reads", "inside", "next"] as const;
type Tab = (typeof TABS)[number];

export function Report({ run, reported, fromScreenshot, ownerAvailable, ownerOn, onToggleOwner, onRerun, onAnother }: {
  run: RunState;
  reported: ReportOk;
  fromScreenshot: boolean;
  ownerAvailable: boolean;
  ownerOn: boolean;
  onToggleOwner: () => void;
  onRerun: () => void;
  onAnother: () => void;
}) {
  const r = reported.report;
  const c = copy.report;
  const u = ui.report;
  const rv = ui.review;
  const [tab, setTab] = useState<Tab>("weak");
  const [answer, setAnswer] = useState<"yes" | "not_quite" | null>(null);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const plan = run.plan && run.plan.ok ? run.plan.plan : null;
  const verified = run.verify && run.verify.ok ? run.verify : null;
  const winner: SurvivingFinding | null = r.weakest_part && verified ? verified.surviving.find((f) => f.id === r.weakest_part!.id) ?? null : null;
  const planned = winner && plan ? plan.dimensions.find((d) => d.id === winner.id) ?? null : null;
  const target = levelWord(r.reads_as.target);
  const byId = new Map(dimensions.map((d) => [d.id, d]));
  const weakestPart = r.weakest_part ? rv.dimPart[r.weakest_part.id] ?? null : null;
  const counts = { present: 0, weak: 0, missing: 0 };
  for (const i of r.inventory) counts[i.status] += 1;
  const v = r.verification;

  function send(a: "yes" | "not_quite") {
    setAnswer(a);
    if (!run.log) return;
    void fetch("/api/feedback", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ runId: run.log.runId, answer: a }) }).catch(() => {});
  }

  function onTabKey(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft" && e.key !== "Home" && e.key !== "End") return;
    e.preventDefault();
    const i = TABS.indexOf(tab);
    const next = e.key === "Home" ? 0 : e.key === "End" ? TABS.length - 1 : (i + (e.key === "ArrowRight" ? 1 : -1) + TABS.length) % TABS.length;
    setTab(TABS[next]);
    tabRefs.current[next]?.focus();
  }

  const panel = (id: Tab) => ({ id: `p-${id}`, role: "tabpanel" as const, "aria-labelledby": `t-${id}`, hidden: tab !== id, className: "rv-panel" });

  return (
    <main className="rv">
      <div className="rv-aurora" aria-hidden="true"><span className="a1" /><span className="a2" /><span className="a3" /></div>

      <header className="rv-top">
        <button type="button" className="icon-btn" onClick={onAnother} aria-label={rv.newReview}>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 3v10M3 8h10" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
          <span className="t">{rv.newReview}</span>
        </button>
        <div className="right">
          {ownerAvailable && <button type="button" className="icon-btn owner-btn" aria-pressed={ownerOn} onClick={onToggleOwner}>Owner</button>}
          <button type="button" className="icon-btn" onClick={() => window.print()} aria-label={ui.header.print}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M4.5 6V2.5h7V6M4.5 11.5h-2V6h11v5.5h-2" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" /><rect x="4.5" y="9.5" width="7" height="4.5" stroke="currentColor" strokeWidth="1.3" /></svg>
            <span className="t">{ui.header.print}</span>
          </button>
          <button type="button" className="icon-btn" onClick={onRerun} aria-label={rv.rerun}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M13 8a5 5 0 1 1-1.5-3.6M13 2.5v3h-3" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
            <span className="t">{rv.rerun}</span>
          </button>
        </div>
      </header>

      <div className="rv-col">
        <div className="rv-mark" aria-hidden="true"><div className="halo" /><Mark id="review" /></div>
        <p className="rv-kicker">{r.weakest_part ? rv.weakestIs(r.weakest_part.name) : rv.noneIs}</p>
        <h1>{r.weakest_part ? r.weakest_part.headline : c.noWeakest}</h1>

        <section className="glance" aria-label={rv.glance}>
          <div className="glance-head">
            <span className="t">{rv.glance}</span>
            <span className="legend">
              <span><i className="sw present" />{rv.count.present(counts.present)}</span>
              <span><i className="sw weak" />{rv.count.weak(counts.weak)}</span>
              <span><i className="sw missing" />{rv.count.missing(counts.missing)}</span>
            </span>
          </div>
          <ol className="bar" aria-label={rv.glanceLabel(r.inventory.map((i) => `${i.part} ${c.statusWord[i.status].toLowerCase()}${i.part === weakestPart ? `, ${rv.weakestTag.toLowerCase()}` : ""}`).join(", "))}>
            {r.inventory.map((i) => {
              const key = i.part === weakestPart;
              return (
                <li key={i.part} className={key ? "key" : undefined} aria-hidden="true">
                  <span className={`seg ${i.status}`} />
                  <span className="nm">{rv.shortPart[i.part] ?? capital(i.part)}</span>
                  {key && <span className="tag">{rv.weakestTag}</span>}
                </li>
              );
            })}
          </ol>
          <p className="glance-foot">
            <ShieldIcon />
            <span>{v.dropped ? `${u.verifiedStrong(v.verified, v.made)}${u.verifiedRest(v.dropped)}` : u.verifiedAll(v.made)}</span>
          </p>
        </section>

        {ownerOn && <Owner run={run} reported={reported} />}

        <div className="seg-tabs" role="tablist" aria-label={rv.tabsLabel} onKeyDown={onTabKey}>
          {TABS.map((id, i) => (
            <button
              key={id}
              ref={(el) => { tabRefs.current[i] = el; }}
              id={`t-${id}`}
              type="button"
              role="tab"
              aria-selected={tab === id}
              aria-controls={`p-${id}`}
              tabIndex={tab === id ? 0 : -1}
              onClick={() => setTab(id)}
            >
              {rv.tabs[id]}
            </button>
          ))}
        </div>

        <div className="rv-card">
          <section {...panel("weak")}>
            <h2 className="print-only">{rv.tabs.weak}</h2>
            {r.weakest_part ? (
              <>
                <p className="lead2">{r.weakest_part.why_weak}</p>
                <figure className="quote3">
                  <span className="qm" aria-hidden="true">“</span>
                  {r.weakest_part.evidence.kind === "quote" ? (
                    <>
                      <blockquote>{r.weakest_part.evidence.text}</blockquote>
                      <figcaption><Tick />{fromScreenshot ? rv.readFrom : u.foundOnPage}</figcaption>
                    </>
                  ) : (
                    <blockquote>{c.restsOnImage(r.weakest_part.evidence.index, r.weakest_part.evidence.note)}</blockquote>
                  )}
                </figure>
                {winner?.verdict === "not_on_this_page" && <p className="muted2">{c.notOnThisPage}</p>}
                <div className="cols2">
                  <div><h3>{c.whyMatters}</h3><p>{r.weakest_part.why_it_matters}</p></div>
                  <div><h3>{c.whyFirst}</h3><p>{r.weakest_part.why_it_outranks}</p></div>
                </div>
                {winner && (
                  <details className="why2">
                    <summary><span className="grow">{c.reasoning.summary}</span><Chevron /></summary>
                    <dl className="kv">
                      <div><dt>{c.reasoning.dimension}</dt><dd>{winner.name}</dd></div>
                      {planned && (
                        <div><dt>Where the plan pressed</dt><dd>{planned.emphasis === "press_hard" ? c.reasoning.pressed(planned.reason) : planned.emphasis === "light" ? c.reasoning.light(planned.reason) : c.reasoning.normal(planned.reason)}</dd></div>
                      )}
                      <div><dt>{c.reasoning.question}</dt><dd>{winner.question ?? c.reasoning.noQuestion}</dd></div>
                      <div><dt>{c.reasoning.confidence}</dt><dd>{capital(winner.confidence)}.{winner.confidenceReason ? ` ${winner.confidenceReason}` : ""}</dd></div>
                      <div><dt>{c.reasoning.verified}</dt><dd>{winner.evidence.kind === "image" ? c.reasoning.imageRead(winner.evidence.index) : winner.verification === "supports" ? c.reasoning.quoteFound : c.reasoning.quotePartial}</dd></div>
                    </dl>
                  </details>
                )}
              </>
            ) : (
              <p className="lead2">{c.noWeakestBody}</p>
            )}
          </section>

          <section {...panel("fix")}>
            <h2 className="print-only">{rv.tabs.fix}</h2>
            {r.one_fix ? (
              <>
                <span className="tag-pill present"><TickSmall />{u.fixTag}</span>
                <p className="fix-t">{r.one_fix.text}</p>
                <p className="lead2">{r.one_fix.detail}</p>
                <p className="muted2">{c.fixFrame(target.toLowerCase())}</p>
              </>
            ) : <p className="fix-t">{c.noFix}</p>}
          </section>

          <section {...panel("reads")}>
            <h2 className="print-only">{rv.tabs.reads}</h2>
            <div className="reads2">
              <p className="fix-t">{r.reads_as.level === "unclear" ? u.readsUnclear : `${u.readsLabel} ${levelWord(r.reads_as.level).toLowerCase()}`}</p>
              {r.reads_as.level !== "unclear" && <span className="tag-pill">{u.confidence[r.reads_as.confidence] ?? capital(r.reads_as.confidence)}</span>}
            </div>
            <Ladder reads={r.reads_as.level} target={r.reads_as.target} />
            <p className="lead2">{r.reads_as.what_is_missing || c.nothingMissing(target.toLowerCase())}</p>
            <p className="muted2">{c.readsEstimate}</p>
          </section>

          <section {...panel("inside")}>
            <h2 className="print-only">{rv.tabs.inside}</h2>
            <div className="inv2">
              {r.inventory.map((i) => (
                <div className="row" key={i.part}>
                  <span className="part">{capital(i.part)}</span>
                  <span className="st"><span className={`tag-pill ${i.status}`}>{c.statusWord[i.status]}</span></span>
                  <span className={`ev${i.evidence ? "" : " none"}`}>{i.evidence ? `“${i.evidence}”` : c.noEvidence}</span>
                </div>
              ))}
            </div>
            {r.secondary.length > 0 && (
              <>
                <h3 className="sub">{rv.alsoTitle}</h3>
                <div className="also">
                  {r.secondary.map((s) => <div key={s.id}><b>{s.name}</b><span>{s.note}</span></div>)}
                </div>
              </>
            )}
          </section>

          <section {...panel("next")}>
            <h2 className="print-only">{rv.tabs.next}</h2>
            <div className="stops2">
              <span className="mk" aria-hidden="true"><Mark id="stops" /></span>
              <div>
                <p className="fix-t small">{c.stopsTitle}</p>
                <p className="lead2">{c.stopsBody}</p>
              </div>
            </div>
            <div className="acts2">
              <a className="b-round" href={c.requestHref}>{c.request}</a>
              <button type="button" className="b-round ghost" onClick={onRerun}>{c.rerun}</button>
            </div>
            <div className="limits3">
              <div>
                <h3>{c.couldNot}</h3>
                <ul>{r.could_not_judge.map((t, i) => <li key={i}>{t}</li>)}</ul>
              </div>
              <div>
                <h3>{c.assumptions}</h3>
                <ul>{r.assumptions.length === 0 ? <li>{c.noAssumptions}</li> : r.assumptions.map((a, i) => <li key={i}>{a}</li>)}</ul>
              </div>
            </div>
            <div className="fb2">
              <span>{answer ? u.feedbackThanks : u.feedbackQ}</span>
              {!answer && (
                <div className="btns">
                  <button type="button" className="pill-btn" onClick={() => send("yes")}>{u.feedbackYes}</button>
                  <button type="button" className="pill-btn" onClick={() => send("not_quite")}>{u.feedbackNo}</button>
                </div>
              )}
            </div>
            <details className="crits2">
              <summary><span className="grow">{rv.criteria}</span><Chevron /></summary>
              <p className="muted2">{c.howLede}</p>
              <div className="crit-list">
                {c.howOrder.map((id) => {
                  const d = byId.get(id)!;
                  return (
                    <div className="crit2" key={id}>
                      <b>{c.howShortNames[id] ?? d.name}{d.star && <i>{copy.landing.brain.weighted}</i>}</b>
                      <span>{c.howLines[id as keyof typeof c.howLines]}</span>
                    </div>
                  );
                })}
              </div>
            </details>
          </section>
        </div>

        <p className="rv-foot">{u.footer}</p>
      </div>
    </main>
  );
}

/** Five stops, student to lead: a filled dot where the page reads, a ring at the target, the gap between them in the brand gradient. */
function Ladder({ reads, target }: { reads: string; target: string }) {
  const u = ui.report;
  const at = (l: string) => LEVELS.indexOf(l as (typeof LEVELS)[number]);
  const ri = at(reads);
  const ti = at(target);
  const lo = ri >= 0 ? Math.min(ri, ti) : -1;
  const hi = ri >= 0 ? Math.max(ri, ti) : -1;
  const label = u.ladderLabel(ri >= 0 ? levelWord(reads).toLowerCase() : "unclear", levelWord(target).toLowerCase());
  return (
    <div className="ladder" role="img" aria-label={label}>
      <div className="track" />
      {lo >= 0 && hi > lo && <div className="span grad" style={{ left: `${lo * 20 + 10}%`, width: `${(hi - lo) * 20}%` }} />}
      <div className="stops">
        {LEVELS.map((l, i) => {
          const isNow = i === ri;
          const isAim = i === ti;
          const cls = isNow && isAim ? "both" : isNow ? "now" : isAim ? "aim" : "";
          return (
            <div className={`stop${cls ? " key" : ""}`} key={l}>
              <div className={`dot${cls ? ` ${cls}` : ""}`} />
              <div className="nm">{levelWord(l)}</div>
              {isNow && <div className="tag">{u.readsLabel}</div>}
              {isAim && !isNow && <div className="tag">{u.targetLabel}</div>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Owner({ run, reported }: { run: RunState; reported: ReportOk }) {
  const c = copy.report;
  const verified = run.verify && run.verify.ok ? run.verify : null;
  if (!run.log || !verified) return null;
  return (
    <div className="owner2">
      <h4>{c.owner.heading}</h4>
      <table>
        <tbody>
          <tr><th>{c.owner.step}</th><th>{c.owner.model}</th><th>{c.owner.tokens}</th><th>{c.owner.time}</th></tr>
          {run.log.steps.map((s, i) => (
            <tr key={`${s.step}-${i}`}>
              <td>{copy.running.steps[s.step]}</td>
              <td>{s.usage ? (s.step === "verify" ? c.owner.verifyModel(s.usage.model) : s.usage.model) : c.owner.none}</td>
              <td>{s.usage ? `${s.usage.inputTokens.toLocaleString()} in / ${s.usage.outputTokens.toLocaleString()} out` : "0"}</td>
              <td>{(s.durationMs / 1000).toFixed(1)}s</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h4>{c.owner.removed}</h4>
      {verified.dropped.length === 0 ? <ul><li>{copy.verify.sentenceNoneDropped.replace("{made}", String(verified.claimsMade))}</li></ul> : (
        <ul>
          {verified.dropped.map((d) => (
            <li key={d.id}>
              {d.quote ? `"${d.quote}" ` : `${d.name}: `}
              {d.stage === "quote_not_found" ? c.owner.quoteNotFound : d.stage === "does_not_support" ? c.owner.noSupport : d.stage === "image_not_found" ? c.owner.imageMissing : c.owner.noEvidence}
              {d.stage === "does_not_support" && d.reason ? ` ${d.reason}` : ""}
            </li>
          ))}
        </ul>
      )}
      <h4>{c.owner.ranking}</h4>
      <table>
        <tbody>
          {reported.choice.ranking.map((row) => (
            <tr key={row.id}>
              <td>{row.id} {row.name}</td>
              <td>{row.verdict}, {row.emphasis}, {row.confidence}{row.trustIssue ? ", trust" : ""}</td>
              <td>{row.candidate ? `score ${row.score.join(".")}` : row.excludedBecause}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {reported.adjustments.length > 0 && <ul style={{ marginTop: 10 }}>{reported.adjustments.map((a, i) => <li key={i}>{a}</li>)}</ul>}
    </div>
  );
}

function TickSmall() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="M2.5 6.2l2.2 2.2L9.5 3.6" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg>
  );
}

function ShieldIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 20 20" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
      <path d="M10 2l6.5 2.6v4.8c0 4-2.8 7.2-6.5 8.6-3.7-1.4-6.5-4.6-6.5-8.6V4.6L10 2z" stroke="var(--present)" strokeWidth="1.7" strokeLinejoin="round" />
      <path d="M7 10.2l2.2 2.2L13.4 8" stroke="var(--present)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
