import { useState } from 'react';
import { formatMoney } from '../format.js';

// Colour-blind-checked order. One colour per debt, in the order the debts were added.
const COLORS = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];
const debtColor = (i) => COLORS[i < COLORS.length ? i : 1 + ((i - COLORS.length) % (COLORS.length - 1))];

const R = 80;
const AROUND = 2 * Math.PI * R;

export default function DebtChart({ debts, onOpen }) {
  const [tip, setTip] = useState(null);
  const total = debts.reduce((sum, d) => sum + d.balanceCents, 0);
  const label = formatMoney(total);

  let start = 0;
  const owed = debts.map((d, i) => ({ ...d, color: debtColor(i) })).filter((d) => d.balanceCents > 0);
  const slices = owed.map((d) => {
    const length = (d.balanceCents / total) * AROUND;
    // A small gap keeps neighbouring slices apart; tiny debts stay wide enough to point at.
    const slice = { ...d, start, length: owed.length > 1 ? Math.max(length - 2, 1.5) : length };
    start += length;
    return slice;
  });
  const hovered = tip && slices.find((s) => s.id === tip.id);

  const follow = (id) => (event) => {
    if (event.pointerType === 'touch') return;
    const box = event.currentTarget.closest('button').getBoundingClientRect();
    setTip({ id, x: event.clientX - box.left, y: event.clientY - box.top });
  };

  return (
    <div className="debt-chart">
      <button
        type="button"
        className="donut"
        aria-haspopup="dialog"
        aria-label={debts.length ? `Total outstanding debt ${label}. Add or edit debts` : 'No debts yet. Add your first debt'}
        onClick={() => { setTip(null); onOpen(); }}
        onPointerLeave={() => setTip(null)}
      >
        <svg viewBox="0 0 200 200" aria-hidden="true">
          {slices.length === 0 && <circle cx="100" cy="100" r={R} className="donut-empty" />}
          {slices.map((s) => (
            <circle
              key={s.id}
              cx="100"
              cy="100"
              r={R}
              className={`slice ${hovered?.id === s.id ? 'over' : ''}`}
              stroke={s.color}
              strokeDasharray={`${s.length} ${AROUND - s.length}`}
              strokeDashoffset={-s.start}
              transform="rotate(-90 100 100)"
              onPointerMove={follow(s.id)}
              onPointerLeave={() => setTip(null)}
            />
          ))}
        </svg>
        <span className="donut-center">
          <strong className={label.length > 11 ? 'long' : ''}>{label}</strong>
          <span>{debts.length ? 'total debt' : 'Add your first debt'}</span>
        </span>
        {hovered && (
          <span className="chart-tip" style={{ left: tip.x, top: tip.y }} aria-hidden="true">
            <b>{hovered.name}</b>
            {formatMoney(hovered.balanceCents)}
          </span>
        )}
      </button>
      {debts.length > 0 && (
        <ul className="legend" aria-label="Debts">
          {debts.map((d, i) => (
            <li key={d.id}>
              <i style={{ background: debtColor(i) }} aria-hidden="true" />
              <span>{d.name}</span>
              <span className="sr-only">{formatMoney(d.balanceCents)}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="hint">{debts.length ? 'Select the chart to add or edit debts.' : 'Select the chart to get started.'}</p>
    </div>
  );
}
