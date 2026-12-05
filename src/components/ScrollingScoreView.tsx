/**
 * Real-time animated scrolling sheet-music view.
 *
 * Renders a sticky left staff header (brace, clefs, key & time signature),
 * a fixed vertical playhead, and a GPU-translated continuous VexFlow strip
 * that scrolls smoothly from right to left synchronized with the Web Audio
 * transport clock at 60 FPS with zero cumulative drift.
 */
import {
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent,
  type Ref,
  type WheelEvent,
} from 'react';
import type { HandsOption } from '../music/timeline';
import type { Arrangement } from '../music/types';
import { ensureNotationFonts } from '../notation/renderer';
import {
  measureAtScrollX,
  renderScrollingScore,
  scrollOffsetForX,
  xAtScrollTick,
  type RenderedScrollScore,
} from '../notation/scrollRenderer';
import { handName, measureTexts } from '../notation/textView';
import type { NotationScale, ScoreHandle } from './ScoreView';

const SCROLL_SCALE: Record<NotationScale, number> = { small: 0.86, medium: 1.0, large: 1.2 };

export interface ScrollingScoreViewProps {
  arrangement: Arrangement;
  scale: NotationScale;
  showFingering: boolean;
  showNoteNames: boolean;
  /** Which hand(s) are currently being practised (non-active hand is gently dimmed). */
  activeHands?: HandsOption;
  /** Whether to show blue upcoming cues and target hints. */
  showVisualHints?: boolean;
  /** True in Wait/Practice mode so step advances glide smoothly instead of snapping. */
  smoothStep?: boolean;
  /** True while the transport is actively playing or counting in. */
  playing?: boolean;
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
  reduceMotion?: boolean;
  showTextView?: boolean;
  ref?: Ref<ScoreHandle>;
}

type HighlightClass = 'is-target' | 'is-upcoming' | 'is-demo' | 'is-hit' | 'is-missed' | 'is-wrong-flash';

export function ScrollingScoreView({
  arrangement,
  scale,
  showFingering,
  showNoteNames,
  activeHands = 'both',
  showVisualHints = true,
  smoothStep = false,
  playing = false,
  target,
  upcoming,
  demo,
  hit,
  missed,
  wrongFlash,
  range,
  currentMeasure,
  onMeasureTap,
  reduceMotion = false,
  showTextView = true,
  ref,
}: ScrollingScoreViewProps) {
  const outerRef = useRef<HTMLDivElement>(null);
  const laneRef = useRef<HTMLDivElement>(null);
  const headerHostRef = useRef<HTMLDivElement>(null);
  const stripHostRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);

  const [viewportWidth, setViewportWidth] = useState(0);
  const [fontsReady, setFontsReady] = useState(false);
  const [score, setScore] = useState<RenderedScrollScore | null>(null);
  const [error, setError] = useState<string | null>(null);

  const applied = useRef<{ score: RenderedScrollScore | null; sets: Map<HighlightClass, Set<string>> }>({
    score: null,
    sets: new Map(),
  });

  // Imperative 60 FPS transform state (never triggers React renders during playback).
  const cursorTickRef = useRef<number | null>(null);
  const displayedOffsetRef = useRef<number>(0);
  const targetOffsetRef = useRef<number>(0);
  const manualNudgeRef = useRef<number>(0);
  const dragRef = useRef<{ pointerId: number; startX: number; startOffset: number; dragged: boolean } | null>(null);
  const suppressClickRef = useRef<boolean>(false);
  const animRafRef = useRef<number>(0);
  const scoreRef = useRef<RenderedScrollScore | null>(null);
  const playheadRelXRef = useRef<number>(120);
  const smoothStepRef = useRef<boolean>(smoothStep);
  const reduceMotionRef = useRef<boolean>(reduceMotion);

  scoreRef.current = score;
  smoothStepRef.current = smoothStep;
  reduceMotionRef.current = reduceMotion;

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
    setViewportWidth(Math.floor(el.clientWidth));
    const ro = new ResizeObserver((entries) => {
      const w = Math.floor(entries[0]?.contentRect.width ?? el.clientWidth);
      setViewportWidth((prev) => (Math.abs(prev - w) > 8 ? w : prev));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Compute responsive scale and fixed playhead offset inside the lane (right of header).
  const effectiveScale = useMemo(() => {
    const base = SCROLL_SCALE[scale];
    if (viewportWidth > 0 && viewportWidth < 520) return Math.min(base, 0.84);
    return base;
  }, [scale, viewportWidth]);

  useLayoutEffect(() => {
    const headerHost = headerHostRef.current;
    const stripHost = stripHostRef.current;
    if (!fontsReady || !headerHost || !stripHost) return;
    try {
      const rendered = renderScrollingScore(headerHost, stripHost, arrangement, {
        scale: effectiveScale,
        showFingering,
        showNoteNames,
      });
      setScore(rendered);
      setError(null);
    } catch (err) {
      headerHost.replaceChildren();
      stripHost.replaceChildren();
      setScore(null);
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [fontsReady, arrangement, effectiveScale, showFingering, showNoteNames]);

  const headerWidth = score?.headerWidth ?? 112;
  const laneWidth = Math.max(180, viewportWidth - headerWidth);
  const playheadRelX = useMemo(() => {
    const ratio = viewportWidth > 0 && viewportWidth < 560 ? 0.18 : 0.23;
    return Math.max(36, Math.min(200, Math.round(laneWidth * ratio)));
  }, [laneWidth, viewportWidth]);
  playheadRelXRef.current = playheadRelX;

  const commitTransform = (offset: number) => {
    displayedOffsetRef.current = offset;
    const track = trackRef.current;
    if (track) track.style.transform = `translate3d(${offset.toFixed(2)}px, 0, 0)`;
  };

  const stopEasing = () => {
    if (animRafRef.current) {
      cancelAnimationFrame(animRafRef.current);
      animRafRef.current = 0;
    }
  };

  const easeToOffset = (nextOffset: number) => {
    targetOffsetRef.current = nextOffset;
    if (reduceMotionRef.current || Math.abs(nextOffset - displayedOffsetRef.current) < 0.75) {
      stopEasing();
      commitTransform(nextOffset);
      return;
    }
    if (animRafRef.current) return; // loop already running toward updated targetOffsetRef
    let lastTs = performance.now();
    const step = (ts: number) => {
      const dt = Math.min(50, Math.max(1, ts - lastTs));
      lastTs = ts;
      const diff = targetOffsetRef.current - displayedOffsetRef.current;
      if (Math.abs(diff) < 0.5) {
        animRafRef.current = 0;
        commitTransform(targetOffsetRef.current);
        return;
      }
      // Critically damped exponential ease (~150ms response) for crisp, silky step transitions.
      const alpha = 1 - Math.exp(-dt / 42);
      commitTransform(displayedOffsetRef.current + diff * alpha);
      animRafRef.current = requestAnimationFrame(step);
    };
    animRafRef.current = requestAnimationFrame(step);
  };

  const positionForTick = (tick: number | null, animate: boolean) => {
    const sc = scoreRef.current;
    if (!sc) return;
    const effectiveTick = tick ?? (sc.anchors[0]?.tick ?? 0);
    const noteX = xAtScrollTick(sc.anchors, sc.pxPerTick, effectiveTick);
    const offset = scrollOffsetForX(playheadRelXRef.current, noteX);
    manualNudgeRef.current = 0;
    if (animate) {
      easeToOffset(offset);
    } else {
      stopEasing();
      targetOffsetRef.current = offset;
      commitTransform(offset);
    }
  };

  useEffect(() => () => stopEasing(), []);

  // Re-align whenever layout or playhead position changes.
  useLayoutEffect(() => {
    positionForTick(cursorTickRef.current, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [score, playheadRelX]);

  // Diff note highlight classes cleanly on SVG elements.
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

  useImperativeHandle(ref, () => ({
    setCursor(tick: number | null) {
      const prev = cursorTickRef.current;
      cursorTickRef.current = tick;
      // Smoothly ease step jumps in Practice (wait) mode; track clock 1:1 in continuous modes.
      const shouldEase = smoothStepRef.current && prev !== null && tick !== null && tick !== prev;
      positionForTick(tick, shouldEase);
    },
    scrollToMeasure(measure: number) {
      const box = scoreRef.current?.measures.find((b) => b.measure === measure);
      if (!box) return;
      cursorTickRef.current = box.startTick;
      positionForTick(box.startTick, !reduceMotionRef.current);
    },
  }));

  const onLaneClick = (e: MouseEvent<HTMLDivElement>) => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    if (!score || !onMeasureTap || !laneRef.current) return;
    const rect = laneRef.current.getBoundingClientRect();
    const stripX = e.clientX - rect.left - displayedOffsetRef.current;
    const m = measureAtScrollX(score.measures, stripX);
    if (m !== null) onMeasureTap(m);
  };

  const clampManualOffset = (next: number, stripWidth: number) => {
    const minOffset = playheadRelX - stripWidth + 40;
    const maxOffset = playheadRelX + 40;
    return Math.max(minOffset, Math.min(maxOffset, next));
  };

  // Allow inspecting the piece by horizontal wheel/trackpad scrolling when not actively playing.
  const onLaneWheel = (e: WheelEvent<HTMLDivElement>) => {
    if (playing || !score) return;
    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.shiftKey ? e.deltaY : 0;
    if (delta === 0) return;
    e.preventDefault();
    stopEasing();
    const next = clampManualOffset(displayedOffsetRef.current - delta, score.stripWidth);
    manualNudgeRef.current = next - targetOffsetRef.current;
    commitTransform(next);
  };

  // Allow touch or mouse horizontal drag scrubbing when paused or ready.
  const onLanePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (playing || !score) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startOffset: displayedOffsetRef.current,
      dragged: false,
    };
  };

  const onLanePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId || playing || !score) return;
    const dx = e.clientX - drag.startX;
    if (!drag.dragged && Math.abs(dx) > 6) {
      drag.dragged = true;
      stopEasing();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture is unsupported.
      }
    }
    if (!drag.dragged) return;
    const next = clampManualOffset(drag.startOffset + dx, score.stripWidth);
    manualNudgeRef.current = next - targetOffsetRef.current;
    commitTransform(next);
  };

  const onLanePointerEnd = (e: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    if (drag.dragged) suppressClickRef.current = true;
    dragRef.current = null;
  };

  const shades = useMemo(() => {
    if (!score || !range) return [];
    return score.measures.filter((b) => b.measure < range.from || b.measure > range.to);
  }, [score, range]);

  const loopRangeBox = useMemo(() => {
    if (!score || !range) return null;
    const first = score.measures.find((b) => b.measure === range.from);
    const last = score.measures.find((b) => b.measure === range.to);
    if (!first || !last) return null;
    return { x0: first.x0, x1: last.x1, top: first.top, bottom: first.bottom };
  }, [score, range]);

  const currentBox =
    score && currentMeasure !== null && currentMeasure !== undefined
      ? score.measures.find((b) => b.measure === currentMeasure)
      : undefined;

  const texts = useMemo(() => (showTextView || error ? measureTexts(arrangement) : []), [arrangement, showTextView, error]);
  const hasWrong = (wrongFlash?.size ?? 0) > 0;
  const hasTarget = (target?.size ?? 0) > 0;
  const handClass =
    arrangement.staves.length > 1 && activeHands !== 'both' ? `hand-only-${activeHands}` : '';

  return (
    <div ref={outerRef} className="scroll-score-outer">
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
        className={`scroll-score-stage ${handClass}`}
        style={{ height: score ? `${score.height}px` : undefined }}
        data-testid="scrolling-score-stage"
      >
        {/* Sticky left header: brace, clefs, key signature, time signature */}
        <div className="scroll-score-header" style={{ width: `${headerWidth}px` }}>
          <div ref={headerHostRef} />
        </div>

        {/* Clipped scrolling lane with fixed vertical playhead */}
        <div
          ref={laneRef}
          className="scroll-score-lane"
          style={{ cursor: onMeasureTap ? 'pointer' : undefined, touchAction: 'pan-y' }}
          onClick={onLaneClick}
          onWheel={onLaneWheel}
          onPointerDown={onLanePointerDown}
          onPointerMove={onLanePointerMove}
          onPointerUp={onLanePointerEnd}
          onPointerCancel={onLanePointerEnd}
        >
          {/* Full-width background staff lines so staves stay seamless during count-in and outro */}
          {score ? (
            <svg className="scroll-staff-bg" width="100%" height={score.height} aria-hidden="true">
              {score.staffLinesY.map((y, idx) => (
                <line key={idx} x1="0" y1={y} x2="100%" y2={y} className="scroll-staff-bg-line" />
              ))}
            </svg>
          ) : null}

          {/* GPU-translated continuous measure strip */}
          <div
            ref={trackRef}
            className="scroll-score-track"
            style={{ width: score ? `${score.stripWidth}px` : undefined, height: score ? `${score.height}px` : undefined }}
            data-testid="scrolling-score-track"
          >
            {currentBox ? (
              <div
                className="score-current-measure"
                style={{
                  left: currentBox.x0,
                  top: currentBox.top,
                  width: currentBox.x1 - currentBox.x0,
                  height: currentBox.bottom - currentBox.top,
                }}
              />
            ) : null}
            {loopRangeBox ? (
              <div
                className="scroll-loop-bracket"
                style={{
                  left: loopRangeBox.x0,
                  top: loopRangeBox.top - 8,
                  width: loopRangeBox.x1 - loopRangeBox.x0,
                  height: loopRangeBox.bottom - loopRangeBox.top + 16,
                }}
              />
            ) : null}
            <div ref={stripHostRef} />
            {shades.map((b) => (
              <div
                key={b.measure}
                className="score-shade"
                style={{ left: b.x0, top: b.top - 4, width: b.x1 - b.x0, height: b.bottom - b.top + 8 }}
              />
            ))}
          </div>

          {/* Fixed vertical playhead */}
          {score ? (
            <div
              className={`scroll-playhead ${playing ? 'is-playing' : ''} ${hasTarget ? 'is-waiting' : ''} ${hasWrong ? 'is-wrong' : ''}`}
              style={{
                left: `${playheadRelX}px`,
                top: `${Math.max(4, score.staffTop - 16)}px`,
                height: `${score.staffBottom - score.staffTop + 32}px`,
              }}
              aria-hidden="true"
              data-testid="scrolling-playhead"
            >
              <span className="scroll-playhead-cap" />
              <span className="scroll-playhead-beam" />
              <span className="scroll-playhead-foot" />
            </div>
          ) : null}
        </div>
      </div>

      <div className="scroll-score-legend" aria-hidden="true">
        <div className="scroll-score-legend-items">
          <span className="legend-dot is-current">Current</span>
          <span className="legend-dot is-upcoming">Upcoming</span>
          <span className="legend-dot is-hit">Correct</span>
          <span className="legend-dot is-missed">Missed / wrong</span>
        </div>
        <span>Click any measure to jump or set loop range</span>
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
