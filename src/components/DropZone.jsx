import { useEffect, useRef, useState } from 'react';
import { BATCH_LIMIT } from '../../shared/files.js';

export default function DropZone({ accept, prompt, button, onFiles, count }) {
  const [over, setOver] = useState(false);
  const input = useRef(null);

  // A file dropped just outside the box shouldn't navigate the tab away and lose the batch.
  useEffect(() => {
    const block = (e) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); };
    window.addEventListener('dragover', block);
    window.addEventListener('drop', block);
    return () => {
      window.removeEventListener('dragover', block);
      window.removeEventListener('drop', block);
    };
  }, []);

  const take = (list) => { if (list?.length) onFiles([...list]); };

  return (
    <div
      className={`dropzone${over ? ' over' : ''}`}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(false); }}
      onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files); }}
    >
      <p className="dropzone-prompt">{over ? 'Let go to add them' : prompt}</p>
      <button type="button" className="button" onClick={() => input.current.click()}>{button}</button>
      <p className="hint">{count} of {BATCH_LIMIT} in this batch</p>
      <input
        ref={input}
        type="file"
        accept={accept}
        multiple
        hidden
        onChange={(e) => { take(e.target.files); e.target.value = ''; }}
      />
    </div>
  );
}
