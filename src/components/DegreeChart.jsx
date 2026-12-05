import { useEffect, useId, useState } from 'react';

const PARTS = [['completed', 'Completed'], ['progress', 'In progress'], ['remaining', 'Remaining']];

export function countLabel(c) {
  if (c.waived) return 'Complete, marked on your transcript';
  const doing = c.progress ? `, ${c.progress} in progress` : '';
  return `${c.completed} of ${c.target} ${c.target === 1 ? c.unit.slice(0, -1) : c.unit} complete${doing}`;
}

function Bar({ category, open, setOpen }) {
  const tipId = useId();
  const shown = open?.id === category.id ? open : null;
  const label = shown && PARTS.find(([key]) => key === shown.part)[1];
  const preview = (part) => (e) => { if (e.pointerType === 'mouse' && !open?.pinned) setOpen({ id: category.id, part }); };

  return (
    <li className="degree-row" onPointerLeave={() => { if (shown && !shown.pinned) setOpen(null); }}>
      <div className="degree-label">
        <h3>{category.name}</h3>
        <span>{countLabel(category)}</span>
      </div>
      <div className="degree-bar">
        {PARTS.map(([part, name]) => category[part] > 0 && (
          <button
            key={part}
            type="button"
            className={`segment ${part}`}
            style={{ flexGrow: category[part] }}
            aria-label={`${category.name}: ${name}, ${category[part]} ${category.unit}. Show courses.`}
            aria-expanded={shown?.part === part}
            aria-controls={tipId}
            onPointerEnter={preview(part)}
            onClick={() => setOpen(shown?.pinned && shown.part === part ? null : { id: category.id, part, pinned: true })}
          />
        ))}
      </div>
      <div id={tipId} aria-live="polite">
        {shown && category[shown.part] > 0 && (
          <div className="degree-tip">
            <p><strong>{label}</strong> in {category.name}</p>
            <ul>
              {category.segments[shown.part].map((c, n) => (
                <li key={`${c.code}${n}`}>
                  {c.code && <b>{c.code}</b>} {c.title}
                  {c.code && <span className="hint"> {c.credits} cr{c.term ? `, ${c.term}` : ''}{c.note ? `. ${c.note}` : ''}</span>}
                </li>
              ))}
              {category.segments[shown.part].length === 0 && <li>No courses recorded.</li>}
            </ul>
          </div>
        )}
      </div>
    </li>
  );
}

/** One stacked bar per category. Hover to peek at a segment's courses; tap or click to keep them open. */
export default function DegreeChart({ categories }) {
  const [open, setOpen] = useState(null);

  useEffect(() => {
    const close = (e) => {
      if (e.type === 'keydown' ? e.key === 'Escape' : !e.target.closest?.('.degree-row')) setOpen(null);
    };
    document.addEventListener('keydown', close);
    document.addEventListener('pointerdown', close);
    return () => {
      document.removeEventListener('keydown', close);
      document.removeEventListener('pointerdown', close);
    };
  }, []);

  return (
    <>
      <ul className="degree-legend" aria-label="Legend">
        {PARTS.map(([part, name]) => <li key={part}><span className={`swatch ${part}`} aria-hidden="true" />{name}</li>)}
      </ul>
      <ul className="degree-chart">
        {categories.map((c) => <Bar key={c.id} category={c} open={open} setOpen={setOpen} />)}
      </ul>
    </>
  );
}
