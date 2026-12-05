/**
 * Sheet-music view backed by the VexFlow renderer.
 *
 * Re-draws when the available width or display options change, keeps note
 * highlight classes in sync by diffing, positions a playback cursor
 * imperatively (no React render per animation frame), shades measures outside
 * the practice range and turns a tap on a measure into a start position.
 */
import { useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type Ref, type RefObject } from 'react';
import type { HandsOption } from '../music/timeline';
import type { Arrangement } from '../music/types';
import { cursorAt, ensureNotationFonts, measureAtPoint, renderScore, type RenderedScore } from '../notation/renderer';
import { handName, measureTexts } from '../notation/textView';

export type NotationScale = 'small' | 'medium' | 'large';

const SCALE: Record<NotationScale, number> = { small: 0.85, medium: 1.02, large: 1.25 };

export interface ScoreHandle {
  /** Move the playback cursor (null hides it). Cheap enough to call every frame. */
  setCursor(tick: number | null): void;
  /** Scroll so a measure's system is visible. */
  scrollToMeasure(measure: number): void;
}

export interface ScoreViewProps {
  arrangement: Arrangement;
  scale: NotationScale;
  showFingering: boolean;
  showNoteNames: boolean;
  activeHands?: HandsOption;
  showVisualHints?: boolean;
  target?: ReadonlySet<string>;
  upcoming?: ReadonlySet<string>;
  demo?: ReadonlySet<string>;
  hit?: ReadonlySet<string>;
  missed?: ReadonlySet<string>;
  wrongFlash?: ReadonlySet<string>;
  /** Practice range (measure indexes, inclusive). Measures outside are shaded. */
  range?: { from: number; to: number } | null;
  currentMeasure?: number | null;
  onMeasureTap?: (measure: number) => void;
  scrollRef?: RefObject<HTMLElement | null>;
  reduceMotion?: boolean;
  showTextView?: boolean;
  ref?: Ref<ScoreHandle>;
}

type HighlightClass = 'is-target' | 'is-upcoming' | 'is-demo' | 'is-hit' | 'is-missed' | 'is-wrong-flash';

export function ScoreView({
  arrangement,
  scale,
  showFingering,
  showNoteNames,
  activeHands = 'both',
  showVisualHints = true,
  target,
  upcoming,
  demo,
  hit,
  missed,
  wrongFlash,
  range,
  currentMeasure,
  onMeasureTap,
  scrollRef,
  reduceMotion,
  showTextView = true,
  ref,
}: ScoreViewProps) {
  const outerRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const svgHostRef = useRef<HTMLDivElement>(null);
  const cursorRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [fontsReady, setFontsReady] = useState(false);
  const [score, setScore] = useState<RenderedScore | null>(null);
  const [error, setError] = useState<string | null>(null);
  const applied = useRef<{ score: RenderedScore | null; sets: Map<HighlightClass, Set<string>> }>({ score: null, sets: new Map() });
  const lastSystem = useRef<number | null>(null);
  const cursorTick = useRef<number | null>(null);

  useEffect(() => {
    let alive = true;
    void ensureNotationFonts().then(() => {
      if (alive) setFontsReady(true);
    });
    return () => {
      alive = false;
    };
  }, []);

  useLayoutEffect(() => {
    const el = outerRef.current;
    if (!el) return;
    setWidth(Math.floor(el.clientWidth));
    const ro = new ResizeObserver((entries) => {
      const w = Math.floor(entries[0]?.contentRect.width ?? el.clientWidth);
      // Ignore tiny changes (scrollbars appearing etc.) to avoid re-layout loops.
      setWidth((prev) => (Math.abs(prev - w) > 12 ? w : prev));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useLayoutEffect(() => {
    const host = svgHostRef.current;
    if (!fontsReady || width <= 0 || !host) return;
    try {
      const rendered = renderScore(host, arrangement, {
        width: Math.max(280, width),
        scale: SCALE[scale],
        showFingering,
        showNoteNames,
        maxMeasuresPerSystem: width < 560 ? 2 : 4,
      });
      lastSystem.current = null;
      setScore(rendered);
      setError(null);
    } catch (err) {
      host.replaceChildren();
      setScore(null);
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [fontsReady, width, arrangement, scale, showFingering, showNoteNames]);

  // Keep highlight classes in sync with the practice state.
  useLayoutEffect(() => {
    if (!score) return;
    if (applied.current.score !== score) applied.current = { score, sets: new Map() };
    const sets = applied.current.sets;
    const apply = (cls: HighlightClass, ids: ReadonlySet<string> | undefined) => {
      const prev = sets.get(cls) ?? new Set<string>();
      const next = new Set(ids ?? []);
      for (const id of prev) if (!next.has(id)) score.elements.get(id)?.classList.remove(cls);
      for (const id of next) if (!prev.has(id)) score.elements.get(id)?.classList.add(cls);
      sets.set(cls, next);
    };
    apply('is-hit', hit);
    apply('is-missed', missed);
    apply('is-wrong-flash', wrongFlash);
    apply('is-demo', demo);
    apply('is-upcoming', showVisualHints ? upcoming : undefined);
    apply('is-target', target);
  }, [score, target, upcoming, demo, hit, missed, wrongFlash, showVisualHints]);

  const scrollToSystem = (systemIndex: number, force: boolean) => {
    const sc = scrollRef?.current;
    const host = hostRef.current;
    const sys = score?.systems[systemIndex];
    if (!sc || !host || !sys) return;
    const hostTop = host.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop;
    const top = hostTop + sys.top;
    const bottom = hostTop + sys.bottom;
    const visible = top >= sc.scrollTop && bottom <= sc.scrollTop + sc.clientHeight;
    if (visible && !force) return;
    sc.scrollTo({ top: Math.max(0, top - 12), behavior: reduceMotion ? 'auto' : 'smooth' });
  };

  const placeCursor = (tick: number | null) => {
    const el = cursorRef.current;
    if (!el) return;
    const pos = score && tick !== null ? cursorAt(score, tick) : null;
    if (!pos) {
      el.style.display = 'none';
      return;
    }
    el.style.display = 'block';
    el.style.transform = `translate(${pos.x}px, ${pos.top}px)`;
    el.style.height = `${pos.bottom - pos.top}px`;
    if (pos.system !== lastSystem.current) {
      lastSystem.current = pos.system;
      scrollToSystem(pos.system, false);
    }
  };

  // A new layout (fonts loaded, resize, zoom) moves every note: re-place the cursor.
  useLayoutEffect(() => {
    placeCursor(cursorTick.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [score]);

  useImperativeHandle(ref, () => ({
    setCursor(tick: number | null) {
      cursorTick.current = tick;
      placeCursor(tick);
    },
    scrollToMeasure(measure: number) {
      const box = score?.measures.find((b) => b.measure === measure);
      if (box) scrollToSystem(box.system, false);
    },
  }));

  const onClick = (e: MouseEvent<HTMLDivElement>) => {
    if (!score || !onMeasureTap || !hostRef.current) return;
    const rect = hostRef.current.getBoundingClientRect();
    const m = measureAtPoint(score, e.clientX - rect.left, e.clientY - rect.top);
    if (m !== null) onMeasureTap(m);
  };

  const shades = useMemo(() => {
    if (!score || !range) return [];
    return score.measures.filter((b) => b.measure < range.from || b.measure > range.to);
  }, [score, range]);

  const current = score && currentMeasure !== null && currentMeasure !== undefined ? score.measures.find((b) => b.measure === currentMeasure) : undefined;
  const texts = useMemo(() => (showTextView || error ? measureTexts(arrangement) : []), [arrangement, showTextView, error]);
  const handClass = arrangement.staves.length > 1 && activeHands !== 'both' ? `hand-only-${activeHands}` : '';

  return (
    <div ref={outerRef} className={`score-outer ${handClass}`}>
      {error ? (
        <div className="notice notice-error score-error" role="alert">
          <div className="notice-body">
            <p>
              <strong>The sheet music could not be drawn on this device.</strong> You can still listen and practise – the notes are listed as text
              below.
            </p>
            <p className="small muted">Details: {error}</p>
          </div>
        </div>
      ) : null}
      {!fontsReady && !error ? <p className="muted">Preparing the sheet music…</p> : null}
      <div
        ref={hostRef}
        className="score-host"
        style={{ width: score ? `${score.width}px` : undefined, cursor: onMeasureTap ? 'pointer' : undefined }}
        onClick={onClick}
      >
        {current ? (
          <div
            className="score-current-measure"
            style={{ left: current.x0, top: current.top, width: current.x1 - current.x0, height: current.bottom - current.top }}
          />
        ) : null}
        <div ref={svgHostRef} />
        {shades.map((b) => (
          <div key={b.measure} className="score-shade" style={{ left: b.x0, top: b.top - 4, width: b.x1 - b.x0, height: b.bottom - b.top + 8 }} />
        ))}
        <div ref={cursorRef} className="score-cursor" style={{ left: 0, top: 0 }} />
      </div>
      {showTextView || error ? (
        <details className="score-text-view" open={!!error}>
          <summary>Read the notes as text</summary>
          <ol className="list-plain">
            {texts.map((m) => (
              <li key={m.index}>
                <strong>{m.isPickup ? 'Pickup' : `Measure ${m.number}`}:</strong>{' '}
                {m.parts.map((p, i) => (
                  <span key={i}>
                    {arrangement.staves.length > 1 ? `${handName(p.hand)}: ` : ''}
                    {p.text}
                    {i < m.parts.length - 1 ? '. ' : '.'}
                  </span>
                ))}
              </li>
            ))}
          </ol>
        </details>
      ) : null}
    </div>
  );
}
