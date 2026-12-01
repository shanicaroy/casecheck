"use client";

/**
 * The landing (round 2, "Morph"): no header. The mark, one line, one white
 * field with a round send button, then the level chips and "How it works".
 * The field's border turns into the brand gradient on focus.
 *
 * Behance doesn't let tools read its pages, so a Behance link is caught here,
 * before anything runs: the send button stays off and a card offers the ways
 * that do work. The one that works today is a full-page screenshot, which the
 * browser cuts into sections (src/ui/tiles.ts); the field then grows to show
 * the screenshot and the sections that will be read.
 */
import { useRef, useState, type DragEvent, type FormEvent } from "react";
import { copy } from "@/content/copy";
import { ui, READER_BLOCKING_HOSTS } from "@/content/ui";
import { Mark } from "@/components/Mark";
import { Picker } from "@/components/Picker";
import { useFloat } from "@/src/ui/useFloat";
import { hostOf } from "@/src/ui/format";
import { cutScreenshots, type CutScreenshot } from "@/src/ui/tiles";
import type { Level } from "@/src/lib/levels";

export interface StartRequest {
  url: string;
  currentLevel?: Level;
  targetLevel?: Level;
  /** A full-page screenshot, already cut into sections, for a link Case Check can't read. */
  screenshot?: CutScreenshot;
}

const CURRENT_OPTIONS: Level[] = ["student", "junior", "mid", "senior"];
const TARGET_OPTIONS: Level[] = ["junior", "mid", "senior", "lead"];

/** The reader-blocking host a link belongs to, and whether it's a profile rather than one case study. */
export function blockedHost(url: string): { label: string; profile: boolean } | null {
  const host = hostOf(url);
  if (!host) return null;
  const hit = Object.entries(READER_BLOCKING_HOSTS).find(([h]) => host === h || host.endsWith(`.${h}`));
  if (!hit) return null;
  return { label: hit[1], profile: hit[0] === "behance.net" && !/\/gallery\//i.test(url) };
}

export function Landing({ onStart, onHow, onPasteInstead, busy, problem }: {
  onStart: (req: StartRequest) => void;
  onHow: () => void;
  onPasteInstead: (url: string) => void;
  busy: boolean;
  problem: string | null;
}) {
  const [url, setUrl] = useState("");
  const [current, setCurrent] = useState<Level | "">("");
  const [target, setTarget] = useState<Level | "">("");
  const [shot, setShot] = useState<CutScreenshot | null>(null);
  const [cutting, setCutting] = useState(false);
  const [shotProblem, setShotProblem] = useState<string | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const avatarRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  useFloat(avatarRef);
  const l = copy.landing;
  const u = ui.landing;

  const trimmed = url.trim();
  const looksLikeLink = /\S+\.\S+/.test(trimmed);
  const blocked = looksLikeLink ? blockedHost(trimmed) : null;
  const canSend = looksLikeLink && !busy && !cutting && (!blocked || !!shot);
  const levelOptions = (list: Level[]) => list.map((lv) => ({ value: lv, label: l.levels[lv] }));

  async function addFiles(list: FileList | File[] | null) {
    const files = Array.from(list ?? []).filter((f) => f.type.startsWith("image/"));
    if (files.length === 0) {
      if (list && Array.from(list).length) setShotProblem(u.shot.failed);
      return;
    }
    setShotProblem(null);
    setCutting(true);
    try {
      setShot(await cutScreenshots(files));
    } catch {
      setShotProblem(u.shot.failed);
    } finally {
      setCutting(false);
    }
  }

  function onDrop(e: DragEvent<HTMLFormElement>) {
    if (!blocked) return;
    e.preventDefault();
    void addFiles(e.dataTransfer.files);
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!canSend) return;
    onStart({
      url: trimmed,
      currentLevel: current || undefined,
      targetLevel: target || undefined,
      screenshot: blocked && shot ? shot : undefined,
    });
  }

  return (
    <main className="landing">
      <div className="aurora" aria-hidden="true"><span className="a1" /><span className="a2" /><span className="a3" /><span className="a4" /></div>
      <section className="hero">
        <div className="avatar" aria-hidden="true" ref={avatarRef}><Mark id="avatar" /></div>
        <h1>{l.hero.title}</h1>

        <form
          className={`field${shot || cutting ? " grown" : ""}`}
          onSubmit={submit}
          onDragOver={(e) => { if (blocked) e.preventDefault(); }}
          onDrop={onDrop}
        >
          <div className="field-row">
            <LinkIcon />
            <label className="sr" htmlFor="url">{l.hero.placeholder}</label>
            <input
              id="url"
              type="text"
              inputMode="url"
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              placeholder={l.hero.placeholder}
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              disabled={busy}
            />
            <button className="send" type="submit" aria-label={u.send} disabled={!canSend}>
              <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true"><path d="M3.5 9h11M10 4.5L14.5 9 10 13.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
          </div>

          {blocked && (cutting || shot) && (
            <div className="attach">
              {cutting && <p className="attach-wait" role="status"><span className="spin" aria-hidden="true" />{u.shot.preparing}</p>}
              {shot && (
                <>
                  <div className="attach-head">
                    <span className="attach-thumb" aria-hidden="true" style={{ backgroundImage: `url(${shot.thumbs[0]})` }} />
                    <span className="attach-name">
                      <b>{shot.name}</b>
                      <span>{u.shot.sections(shot.sections.length)}{shot.omitted ? ` ${u.shot.omitted(shot.omitted)}` : ""}</span>
                    </span>
                    <button type="button" className="x" aria-label={u.shot.remove} onClick={() => setShot(null)}>
                      <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="M3 3l8 8M11 3l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
                    </button>
                  </div>
                  {shot.sections.length > 1 && (
                    <ol className="strip" aria-label={u.shot.stripLabel}>
                      {shot.thumbs.map((t, i) => (
                        <li key={i}>
                          <span className="tile" style={{ backgroundImage: `url(${t})` }} aria-label={u.shot.section(i + 1)} role="img" />
                          <span className="n">{i + 1}</span>
                        </li>
                      ))}
                    </ol>
                  )}
                  <div className="attach-foot">
                    <span>{u.shot.note}</span>
                    <button type="button" className="b-link" aria-expanded={helpOpen} onClick={() => setHelpOpen((v) => !v)}>{u.shot.howTo}</button>
                  </div>
                  {helpOpen && <HowTo />}
                </>
              )}
            </div>
          )}
        </form>

        {blocked && !shot && !cutting && (
          <div className="bcard" role="region" aria-label={u.behance.title}>
            <div className="bcard-head">
              <InfoIcon />
              <div>
                <p className="t">{blocked.label === "Behance" ? u.behance.title : `${blocked.label} doesn't let tools read its pages.`}</p>
                <p className="b">{u.behance.body}</p>
              </div>
            </div>
            <div className="routes2">
              <button type="button" className="route2" onClick={() => fileRef.current?.click()}>
                <span className="ic warm"><ImageIcon /></span>
                <span className="tx"><b>{u.behance.shotTitle}</b><span>{u.behance.shotBody}</span></span>
              </button>
              <div className="route2 off" aria-disabled="true">
                <span className="ic cool"><Mark id="route-mark" /></span>
                <span className="tx"><b>{u.behance.buttonTitle}<i className="soon">{u.behance.soon}</i></b><span>{u.behance.buttonBody}</span></span>
              </div>
            </div>
            {helpOpen && <HowTo />}
            <p className="bcard-foot">
              {blocked.profile && <span>{u.behance.profile} </span>}
              <button type="button" className="b-link" aria-expanded={helpOpen} onClick={() => setHelpOpen((v) => !v)}>{u.shot.howTo}</button>
              <button type="button" className="b-link" onClick={() => onPasteInstead(trimmed)}>{u.behance.pasteInstead}</button>
            </p>
          </div>
        )}
        {shotProblem && <p className="problem" role="alert">{shotProblem}</p>}
        <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => { void addFiles(e.target.files); e.target.value = ""; }} />

        <div className="chips-row">
          <Picker id="current" label={l.hero.currentLevel} picked={(x) => x} options={levelOptions(CURRENT_OPTIONS)} value={current} onChange={setCurrent} menuLabel={u.levelMenu(l.hero.currentLevel)} disabled={busy} />
          <Picker id="target" label={l.hero.targetLevel} picked={u.targetPicked} options={levelOptions(TARGET_OPTIONS)} value={target} onChange={setTarget} menuLabel={u.levelMenu(l.hero.targetLevel)} disabled={busy} />
          <a className="chip-btn" href="#how" onClick={(e) => { e.preventDefault(); onHow(); }}>{u.howChip}</a>
        </div>

        <p className="trust">
          <svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><rect x="3" y="7" width="10" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.3" /><path d="M5 7V5a3 3 0 0 1 6 0v2" stroke="currentColor" strokeWidth="1.3" /></svg>
          {l.hero.trust}
        </p>
        {problem && <p className="problem" role="alert">{problem}</p>}
      </section>
    </main>
  );
}

function HowTo() {
  return (
    <ol className="howto">
      {ui.landing.shot.howToLines.map((line, i) => <li key={i}>{line}</li>)}
    </ol>
  );
}

function LinkIcon() {
  return (
    <svg className="link-ic" width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path d="M8.5 11.5a3.5 3.5 0 0 0 5 0l2.5-2.5a3.5 3.5 0 0 0-5-5l-1 1" stroke="#8E8E93" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M11.5 8.5a3.5 3.5 0 0 0-5 0L4 11a3.5 3.5 0 0 0 5 5l1-1" stroke="#8E8E93" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

function InfoIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true" style={{ flexShrink: 0, marginTop: 1 }}>
      <circle cx="10" cy="10" r="8" stroke="#1D1D1F" strokeWidth="1.5" />
      <path d="M10 9v5" stroke="#1D1D1F" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="10" cy="6.3" r="1" fill="#1D1D1F" />
    </svg>
  );
}

function ImageIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 28 28" fill="none" aria-hidden="true">
      <rect x="3.5" y="5.5" width="21" height="17" rx="3" stroke="#B4532A" strokeWidth="1.8" />
      <circle cx="10" cy="11.5" r="2" stroke="#B4532A" strokeWidth="1.8" />
      <path d="M5 20l6-5.5 4 3.5 3.5-3 5 4.5" stroke="#B4532A" strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  );
}
