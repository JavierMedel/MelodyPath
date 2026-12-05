/** Original illustration: both hands seen from above, fingers numbered 1–5 from the thumb. */

interface Finger {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Fingertip label position. */
  lx: number;
  ly: number;
  n: number;
}

// Right hand, palm down, in a 150 × 180 box. The left hand is its mirror image.
const FINGERS: Finger[] = [
  { x: 38, y: 34, w: 22, h: 70, lx: 49, ly: 50, n: 2 },
  { x: 62, y: 22, w: 22, h: 82, lx: 73, ly: 38, n: 3 },
  { x: 86, y: 30, w: 22, h: 74, lx: 97, ly: 46, n: 4 },
  { x: 110, y: 50, w: 20, h: 56, lx: 120, ly: 66, n: 5 },
];
const THUMB = { x: 26, y: 82, w: 22, h: 56, pivotX: 37, pivotY: 134, angle: -40, lx: 15, ly: 106 };
const BOX = 150;
const GAP = 40;

function HandShape() {
  return (
    <>
      <rect x={36} y={92} width={96} height={78} rx={26} />
      {FINGERS.map((f) => (
        <rect key={f.n} x={f.x} y={f.y} width={f.w} height={f.h} rx={f.w / 2} />
      ))}
      <rect
        x={THUMB.x}
        y={THUMB.y}
        width={THUMB.w}
        height={THUMB.h}
        rx={THUMB.w / 2}
        transform={`rotate(${THUMB.angle} ${THUMB.pivotX} ${THUMB.pivotY})`}
      />
    </>
  );
}

function Labels({ mirror, offset }: { mirror: boolean; offset: number }) {
  const all = [...FINGERS.map((f) => ({ n: f.n, x: f.lx, y: f.ly })), { n: 1, x: THUMB.lx, y: THUMB.ly }];
  return (
    <>
      {all.map(({ n, x, y }) => {
        const cx = offset + (mirror ? BOX - x : x);
        return (
          <g key={n}>
            <circle cx={cx} cy={y} r={9.5} className="finger-dot" />
            <text x={cx} y={y + 4.2} textAnchor="middle" className="finger-num">
              {n}
            </text>
          </g>
        );
      })}
    </>
  );
}

export function FingersIllustration() {
  const right = BOX + GAP;
  return (
    <svg
      className="fingers-svg"
      viewBox={`0 0 ${BOX * 2 + GAP} 200`}
      role="img"
      aria-label="Left and right hands seen from above. In both hands the thumb is finger 1, then index 2, middle 3, ring 4 and little finger 5."
    >
      <g className="hand-shape" transform={`translate(${BOX} 0) scale(-1 1)`}>
        <HandShape />
      </g>
      <g className="hand-shape" transform={`translate(${right} 0)`}>
        <HandShape />
      </g>
      <Labels mirror offset={0} />
      <Labels mirror={false} offset={right} />
      <text x={BOX / 2 + 6} y={194} textAnchor="middle" className="hand-name">
        Left hand
      </text>
      <text x={right + BOX / 2 - 6} y={194} textAnchor="middle" className="hand-name">
        Right hand
      </text>
    </svg>
  );
}
