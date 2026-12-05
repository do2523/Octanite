import { useEffect, useId, useRef, useState } from 'react';
import { classCount } from '../../shared/degree.js';

/** How many flowchart classes are still to finish. Hover, tap, or focus the number to see which. */
export default function ClassesLeft({ categories }) {
  const { done, total, left, inProgress, groups, genedCredits } = classCount(categories);
  const [open, setOpen] = useState(null); // 'peek' while hovering or focused, 'pinned' after a tap
  const box = useRef(null);
  const listId = useId();

  useEffect(() => {
    const close = (e) => {
      if (e.type === 'keydown' ? e.key === 'Escape' : !box.current.contains(e.target)) setOpen(null);
    };
    document.addEventListener('keydown', close);
    document.addEventListener('pointerdown', close);
    return () => {
      document.removeEventListener('keydown', close);
      document.removeEventListener('pointerdown', close);
    };
  }, []);

  const peek = () => setOpen((o) => o ?? 'peek');
  const unpeek = () => setOpen((o) => (o === 'peek' ? null : o));

  return (
    <section className="panel classes-left" aria-labelledby="classes-title">
      <h2 id="classes-title">Classes left</h2>
      <div ref={box} className="classes-peek" onPointerLeave={(e) => { if (e.pointerType === 'mouse') unpeek(); }}>
        <button
          type="button"
          className="class-number"
          aria-expanded={open !== null}
          aria-controls={listId}
          aria-label={`${left} classes left. Show which ones.`}
          onPointerEnter={(e) => { if (e.pointerType === 'mouse') peek(); }}
          onClick={() => setOpen((o) => (o === 'pinned' ? null : 'pinned'))}
          onBlur={(e) => { if (!box.current.contains(e.relatedTarget)) unpeek(); }}
        >
          {left}
        </button>
        <span>left, {done} of {total} done</span>
        <div id={listId}>
          {open && (
            <div className="degree-tip class-list">
              {groups.length === 0 && <p>Every class is done.</p>}
              {groups.map((g) => (
                <div key={g.name}>
                  <p className="class-section">{g.name}</p>
                  <ul>
                    {g.classes.map((c, n) => (
                      <li key={`${c.code}${n}`}>
                        {c.code && <b>{c.code}</b>} {c.title}
                        {c.now && <span className="tag taking">In progress</span>}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      {inProgress > 0 && <p>{inProgress} of those {inProgress === 1 ? 'is' : 'are'} in progress now.</p>}
      <p className="hint">
        Counts flowchart classes, with a lecture and lab as one and electives as 3 credits each.
        {genedCredits > 0 ? ` General Education also needs ${genedCredits} more credits.` : ' General Education is complete.'}
      </p>
    </section>
  );
}
