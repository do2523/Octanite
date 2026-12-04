import { Link } from 'react-router-dom';
import { HeicArt, QrArt, ResizeArt } from './Art.jsx';

export const TOOLS = [
  { to: '/tools/heic-to-png', name: 'HEIC to PNG', blurb: 'Turn iPhone photos into PNGs that open anywhere.', Art: HeicArt },
  { to: '/tools/resize-images', name: 'Resize images', blurb: 'Set exact pixel sizes for up to 10 pictures at once.', Art: ResizeArt },
  { to: '/tools/link-to-qr', name: 'Link to QR', blurb: 'Make a code for a flyer, a slide, or a resume.', Art: QrArt },
];

export default function Shortcuts() {
  return (
    <ul className="shortcuts">
      {TOOLS.map(({ to, name, blurb, Art }) => (
        <li key={to}>
          <Link to={to} className="shortcut">
            <Art />
            <span>
              <strong>{name}</strong>
              <span>{blurb}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
