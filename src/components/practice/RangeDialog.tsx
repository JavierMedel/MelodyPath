import { useId } from 'react';
import type { Arrangement } from '../../music/types';
import { Dialog } from '../ui';
import { measureName } from './model';

interface RangeDialogProps {
  open: boolean;
  arrangement: Arrangement;
  from: number;
  to: number;
  onChange: (from: number, to: number) => void;
  onClose: () => void;
}

/** Choose the measures to practise (section practice, or part of a piece in any mode). */
export function RangeDialog({ open, arrangement, from, to, onChange, onClose }: RangeDialogProps) {
  const fromId = useId();
  const toId = useId();
  const last = arrangement.measures.length - 1;
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Choose measures"
      footer={
        <>
          <button type="button" className="btn" onClick={() => onChange(0, last)}>
            Whole piece
          </button>
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Done
          </button>
        </>
      }
    >
      <p className="muted">
        Practise part of the piece. You can also tap a measure in the music, then a second one, to choose a section.
      </p>
      <div className="range-fields">
        <div className="field">
          <label className="field-label" htmlFor={fromId}>
            From
          </label>
          <select
            id={fromId}
            className="select"
            value={from}
            onChange={(e) => {
              const f = Number(e.target.value);
              onChange(f, Math.max(f, to));
            }}
          >
            {arrangement.measures.map((m) => (
              <option key={m.index} value={m.index}>
                {measureName(arrangement, m.index)}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label className="field-label" htmlFor={toId}>
            To
          </label>
          <select
            id={toId}
            className="select"
            value={to}
            onChange={(e) => {
              const t = Number(e.target.value);
              onChange(Math.min(from, t), t);
            }}
          >
            {arrangement.measures.map((m) => (
              <option key={m.index} value={m.index}>
                {measureName(arrangement, m.index)}
              </option>
            ))}
          </select>
        </div>
      </div>
    </Dialog>
  );
}
