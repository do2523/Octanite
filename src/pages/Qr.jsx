import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { checkLink } from '../../shared/link.js';
import { QrArt } from '../components/Art.jsx';
import { ToolPage } from './Tools.jsx';

const OPTIONS = { width: 1024, margin: 4, errorCorrectionLevel: 'M', color: { dark: '#111a38', light: '#ffffff' } };

export default function Qr() {
  const [input, setInput] = useState('');
  const [settled, setSettled] = useState(false);
  const [code, setCode] = useState(null);
  const [failure, setFailure] = useState(null);
  const result = checkLink(input);

  // Wait for a pause in typing before pointing out a problem.
  useEffect(() => {
    setSettled(false);
    const timer = setTimeout(() => setSettled(true), 900);
    return () => clearTimeout(timer);
  }, [input]);

  useEffect(() => {
    setFailure(null);
    if (!result.url) {
      setCode(null);
      return undefined;
    }
    let live = true;
    QRCode.toDataURL(result.url, OPTIONS)
      .then((image) => { if (live) setCode({ image, url: result.url }); })
      .catch(() => {
        if (!live) return;
        setCode(null);
        setFailure('That link is too long to fit in a QR code.');
      });
    return () => { live = false; };
  }, [result.url]);

  const ready = code && code.url === result.url ? code : null;
  const error = failure ?? (settled && input ? result.error : null);
  const fileName = ready ? `qr-${new URL(ready.url).hostname.replace(/[^a-z0-9.-]/gi, '')}.png` : '';

  return (
    <ToolPage title="Link to QR" intro="Paste a web address and download a code that any phone camera can scan." Art={QrArt}>
      <div className="qr-layout">
        <form className="panel" onSubmit={(e) => { e.preventDefault(); setSettled(true); }} noValidate>
          <label htmlFor="link">Link</label>
          <input
            id="link"
            type="url"
            inputMode="url"
            autoComplete="off"
            spellCheck="false"
            placeholder="https://example.com/portfolio"
            value={input}
            aria-invalid={Boolean(error)}
            aria-describedby="link-help"
            onChange={(e) => setInput(e.target.value)}
            onBlur={() => setSettled(true)}
          />
          <p id="link-help" className={error ? 'error' : 'hint'} role={error ? 'alert' : undefined}>
            {error
              ?? (ready
                ? `This code opens ${ready.url}${result.addedScheme ? ' (we added https:// for you)' : ''}`
                : 'The preview appears as soon as the link is complete.')}
          </p>
        </form>
        <div className="panel qr-preview">
          {ready
            ? <img src={ready.image} alt={`QR code that opens ${ready.url}`} width="280" height="280" />
            : <div className="qr-blank">Your QR code shows up here</div>}
          {ready
            ? <a className="button" href={ready.image} download={fileName}>Download PNG</a>
            : <button type="button" className="button" disabled>Download PNG</button>}
        </div>
      </div>
    </ToolPage>
  );
}
