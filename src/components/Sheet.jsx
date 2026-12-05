import { useEffect, useId, useRef } from 'react';

/** A modal panel. Escape, the Close button, or a click outside dismisses it. */
export default function Sheet({ title, onClose, children }) {
  const dialog = useRef(null);
  const pressedOutside = useRef(false);
  const heading = useId();

  useEffect(() => { if (!dialog.current.open) dialog.current.showModal(); }, []);

  return (
    <dialog
      ref={dialog}
      className="sheet"
      aria-labelledby={heading}
      onClose={onClose}
      onPointerDown={(e) => { pressedOutside.current = e.target === dialog.current; }}
      onClick={(e) => { if (pressedOutside.current && e.target === dialog.current) dialog.current.close(); }}
    >
      <div className="sheet-body">
        <div className="panel-head">
          <h2 id={heading}>{title}</h2>
          <button type="button" className="button quiet small" onClick={() => dialog.current.close()}>Close</button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
