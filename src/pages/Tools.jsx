import { Link } from 'react-router-dom';
import { Duck } from '../components/Duck.jsx';
import Shortcuts from '../components/Shortcuts.jsx';

export default function Tools() {
  return (
    <div className="page">
      <div className="page-title with-duck">
        <div>
          <h1>Tools</h1>
          <p>Free for everyone. Your images and links are processed in your browser and aren’t uploaded.</p>
        </div>
        <Duck pose="wave" className="title-duck" />
      </div>
      <div className="tool-list"><Shortcuts /></div>
    </div>
  );
}

/** Shared frame for a single tool page. */
export function ToolPage({ title, intro, Art, children }) {
  return (
    <div className="page tool">
      <Link to="/tools" className="text-link back">All tools</Link>
      <div className="page-title with-duck">
        <div>
          <h1>{title}</h1>
          <p>{intro}</p>
        </div>
        <Art />
      </div>
      {children}
    </div>
  );
}
