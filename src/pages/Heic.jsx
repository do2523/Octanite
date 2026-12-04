import { heicTo, isHeic } from 'heic-to/csp';
import { useEffect, useRef, useState } from 'react';
import { BATCH_LIMIT, stem, takeBatch } from '../../shared/files.js';
import { HeicArt } from '../components/Art.jsx';
import DropZone from '../components/DropZone.jsx';
import { formatBytes, saveBlob, saveZip } from '../download.js';
import { ToolPage } from './Tools.jsx';

const MAX_BYTES = 60 * 1024 * 1024;
let nextId = 0;

async function convert(file) {
  if (file.size > MAX_BYTES) throw new Error('This file is over 60 MB, too large to convert in the browser.');
  if (!(await isHeic(file).catch(() => false))) throw new Error('This isn’t a HEIC image.');
  try {
    return await heicTo({ blob: file, type: 'image/png' });
  } catch {
    throw new Error('Couldn’t convert this file. It may be damaged or incomplete.');
  }
}

export default function Heic() {
  const [rows, setRows] = useState([]);
  const [notice, setNotice] = useState(null);
  const [zipping, setZipping] = useState(false);
  const rowsRef = useRef(rows);
  const urls = useRef(new Map());
  const queue = useRef(Promise.resolve());
  const alive = useRef(true);

  const commit = (change) => {
    rowsRef.current = change(rowsRef.current);
    setRows(rowsRef.current);
  };
  const patch = (id, values) => commit((list) => list.map((r) => (r.id === id ? { ...r, ...values } : r)));

  useEffect(() => {
    alive.current = true;
    const made = urls.current;
    return () => {
      alive.current = false;
      made.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  const process = async (row) => {
    const wanted = () => alive.current && rowsRef.current.some((r) => r.id === row.id);
    if (!wanted()) return;
    patch(row.id, { status: 'converting' });
    try {
      const blob = await convert(row.file);
      if (!wanted()) return;
      const url = URL.createObjectURL(blob);
      urls.current.set(row.id, url);
      patch(row.id, { status: 'done', blob, url });
    } catch (error) {
      if (wanted()) patch(row.id, { status: 'failed', error: error.message });
    }
  };

  const add = (files) => {
    const { accepted, rejected } = takeBatch(rowsRef.current.length, files);
    setNotice(rejected.length
      ? `A batch holds ${BATCH_LIMIT} images. ${rejected.length} ${rejected.length === 1 ? 'file wasn’t' : 'files weren’t'} added: ${rejected.map((f) => f.name).join(', ')}. Clear the batch to convert more.`
      : null);
    const added = accepted.map((file) => ({ id: ++nextId, file, status: 'waiting' }));
    commit((list) => [...list, ...added]);
    // One at a time, so a batch of large photos doesn't exhaust memory.
    for (const row of added) queue.current = queue.current.then(() => process(row));
  };

  const drop = (ids) => {
    for (const id of ids) {
      URL.revokeObjectURL(urls.current.get(id));
      urls.current.delete(id);
    }
    commit((list) => list.filter((r) => !ids.includes(r.id)));
    setNotice(null);
  };

  const done = rows.filter((r) => r.status === 'done');
  const failed = rows.filter((r) => r.status === 'failed').length;
  const busy = rows.some((r) => r.status === 'waiting' || r.status === 'converting');
  const pngName = (r) => `${stem(r.file.name)}.png`;

  const downloadAll = async () => {
    setZipping(true);
    try {
      await saveZip(done.map((r) => ({ name: pngName(r), blob: r.blob })), 'ocanite-png-images.zip');
    } catch {
      setNotice('Couldn’t build the zip file. Download the images one at a time instead.');
    } finally {
      setZipping(false);
    }
  };

  return (
    <ToolPage title="HEIC to PNG" intro="Convert iPhone photos to PNG. Everything happens on your device." Art={HeicArt}>
      <DropZone
        accept=".heic,.heif,image/heic,image/heif"
        prompt={`Drop up to ${BATCH_LIMIT} HEIC images here`}
        button="Choose HEIC files"
        onFiles={add}
        count={rows.length}
      />
      {notice && <p className="banner warn" role="alert">{notice}</p>}
      {rows.length > 0 && (
        <section className="panel results" aria-label="Converted images">
          <div className="panel-head">
            <p role="status">
              {busy ? 'Converting… ' : ''}{done.length} of {rows.length} ready{failed ? `, ${failed} failed` : ''}
            </p>
            <div className="row">
              <button type="button" className="button" disabled={!done.length || busy || zipping} onClick={downloadAll}>
                {zipping ? 'Zipping…' : 'Download all (.zip)'}
              </button>
              <button type="button" className="button quiet" onClick={() => drop(rows.map((r) => r.id))}>Clear batch</button>
            </div>
          </div>
          <ul className="files">
            {rows.map((r) => (
              <li key={r.id} className={r.status}>
                <div className="thumb">{r.url && <img src={r.url} alt="" />}</div>
                <div className="file-info">
                  <strong>{r.status === 'done' ? pngName(r) : r.file.name}</strong>
                  {r.status === 'waiting' && <span>Waiting</span>}
                  {r.status === 'converting' && <span>Converting…</span>}
                  {r.status === 'done' && <span>PNG, {formatBytes(r.blob.size)}</span>}
                  {r.status === 'failed' && <span className="error">{r.error}</span>}
                </div>
                <div className="row">
                  {r.status === 'done' && <button type="button" className="button small" onClick={() => saveBlob(r.blob, pngName(r))}>Download</button>}
                  <button type="button" className="link-button" onClick={() => drop([r.id])} aria-label={`Remove ${r.file.name}`}>Remove</button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </ToolPage>
  );
}
