import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { BATCH_LIMIT, stem, takeBatch } from '../../shared/files.js';
import { targetSize } from '../../shared/resize.js';
import { ResizeArt } from '../components/Art.jsx';
import DropZone from '../components/DropZone.jsx';
import { saveBlob, saveZip } from '../download.js';
import { extension, inspect, resizeImage } from '../resizeImage.js';
import { ToolPage } from './Tools.jsx';

let nextId = 0;
const isHeicName = (file) => /\.(heic|heif)$/i.test(file.name);

export default function Resize() {
  const [rows, setRows] = useState([]);
  const [settings, setSettings] = useState({ width: '', height: '', locked: true, driver: 'width' });
  const [notice, setNotice] = useState(null);
  const [working, setWorking] = useState(false);
  const rowsRef = useRef(rows);

  const commit = (change) => {
    rowsRef.current = change(rowsRef.current);
    setRows(rowsRef.current);
  };
  const patch = (id, values) => commit((list) => list.map((r) => (r.id === id ? { ...r, ...values } : r)));

  const add = async (files) => {
    const { accepted, rejected } = takeBatch(rowsRef.current.length, files);
    setNotice(rejected.length
      ? `A batch holds ${BATCH_LIMIT} images. ${rejected.length} ${rejected.length === 1 ? 'file wasn’t' : 'files weren’t'} added: ${rejected.map((f) => f.name).join(', ')}. Clear the batch to resize more.`
      : null);
    const added = accepted.map((file) => ({ id: ++nextId, file, status: 'reading' }));
    commit((list) => [...list, ...added]);
    for (const row of added) {
      try {
        const info = await inspect(row.file);
        patch(row.id, { status: 'ready', ...info });
        // Start from the first image's own size so the fields are never mystifying.
        setSettings((s) => (s.width || s.height ? s : { ...s, width: String(info.width), height: String(info.height) }));
      } catch {
        patch(row.id, {
          status: 'failed',
          heic: isHeicName(row.file),
          error: isHeicName(row.file) ? 'HEIC files need converting first.' : 'Your browser can’t read this as an image.',
        });
      }
    }
  };

  const ready = rows.filter((r) => r.status === 'ready');
  const first = ready[0];
  // With the lock on, the field you didn't type in shows what the first image will get.
  const preview = settings.locked && first ? targetSize(first, settings) : null;
  const shownValue = (side) => {
    if (settings.locked && settings.driver !== side && first) return preview.error ? '' : String(preview[side]);
    return settings[side];
  };
  const type = (side) => (e) => {
    const value = e.target.value.replace(/[^\d]/g, '').slice(0, 5);
    setSettings((s) => ({ ...s, [side]: value, driver: side }));
  };
  const toggleLock = (e) => {
    const locked = e.target.checked;
    // Unlocking keeps the numbers currently on screen.
    setSettings((s) => ({ ...s, locked, ...(locked ? {} : { width: shownValue('width'), height: shownValue('height') }) }));
  };

  const sizes = new Map(ready.map((r) => [r.id, targetSize(r, settings)]));
  const valid = ready.filter((r) => !sizes.get(r.id).error);
  const outputName = (r) => `${stem(r.file.name)}-${sizes.get(r.id).width}x${sizes.get(r.id).height}.${extension(r.file)}`;

  const run = async (action) => {
    setWorking(true);
    setNotice(null);
    try {
      await action();
    } catch (error) {
      setNotice(error.message || 'Resizing didn’t work. Try again.');
    } finally {
      setWorking(false);
    }
  };
  const downloadOne = (r) => run(async () => saveBlob(await resizeImage(r.file, sizes.get(r.id)), outputName(r)));
  const downloadAll = () => run(async () => {
    const files = [];
    const failures = [];
    for (const r of valid) {
      try {
        files.push({ name: outputName(r), blob: await resizeImage(r.file, sizes.get(r.id)) });
      } catch {
        failures.push(r.file.name);
      }
    }
    if (files.length) await saveZip(files, 'ocanite-resized-images.zip');
    if (failures.length) throw new Error(`Couldn’t resize: ${failures.join(', ')}.`);
  });

  return (
    <ToolPage title="Resize images" intro="Set a target size in pixels. Your images stay on your device." Art={ResizeArt}>
      <DropZone
        accept="image/*"
        prompt={`Drop up to ${BATCH_LIMIT} images here`}
        button="Choose images"
        onFiles={add}
        count={rows.length}
      />
      {notice && <p className="banner warn" role="alert">{notice}</p>}
      {rows.length > 0 && (
        <section className="panel results" aria-label="Resize settings and images">
          <div className="size-controls">
            <label>
              Width (px)
              <input inputMode="numeric" value={shownValue('width')} onChange={type('width')} />
            </label>
            <span aria-hidden="true" className="times">×</span>
            <label>
              Height (px)
              <input inputMode="numeric" value={shownValue('height')} onChange={type('height')} />
            </label>
            <label className="check">
              <input type="checkbox" checked={settings.locked} onChange={toggleLock} />
              Lock aspect ratio
            </label>
          </div>
          <p className="hint">
            {settings.locked
              ? `Every image keeps its own shape. The ${settings.driver} you type applies to all of them and the ${settings.driver === 'width' ? 'height' : 'width'} follows.`
              : 'Every image becomes exactly this size, even if that stretches it.'}
          </p>
          <div className="panel-head">
            <p role="status">{valid.length} of {rows.length} ready to download</p>
            <div className="row">
              <button type="button" className="button" disabled={!valid.length || working || rows.some((r) => r.status === 'reading')} onClick={downloadAll}>
                {working ? 'Resizing…' : 'Download all (.zip)'}
              </button>
              <button type="button" className="button quiet" onClick={() => { commit(() => []); setNotice(null); setSettings((s) => ({ ...s, width: '', height: '', driver: 'width' })); }}>
                Clear batch
              </button>
            </div>
          </div>
          <ul className="files">
            {rows.map((r) => {
              const size = sizes.get(r.id);
              return (
                <li key={r.id} className={r.status}>
                  <div className="thumb">{r.thumb && <img src={r.thumb} alt="" />}</div>
                  <div className="file-info">
                    <strong>{r.file.name}</strong>
                    {r.status === 'reading' && <span>Reading…</span>}
                    {r.status === 'failed' && (
                      <span className="error">{r.error} {r.heic && <Link to="/tools/heic-to-png">Open HEIC to PNG</Link>}</span>
                    )}
                    {size && !size.error && (
                      <span className="dimensions">{r.width} × {r.height} becomes <b>{size.width} × {size.height} px</b></span>
                    )}
                    {size?.error && <span className="error">{size.error}</span>}
                  </div>
                  <div className="row">
                    {size && !size.error && <button type="button" className="button small" disabled={working} onClick={() => downloadOne(r)}>Download</button>}
                    <button type="button" className="link-button" onClick={() => commit((list) => list.filter((x) => x.id !== r.id))} aria-label={`Remove ${r.file.name}`}>Remove</button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </ToolPage>
  );
}
