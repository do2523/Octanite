import { Link, useLocation } from 'react-router-dom';
import { Duck } from './Duck.jsx';

export default function SignInPrompt({ title, children }) {
  const { pathname } = useLocation();
  const next = `?next=${encodeURIComponent(pathname)}`;
  return (
    <div className="page narrow">
      <div className="panel invitation">
        <Duck pose="wave" className="invitation-duck" />
        <h1>{title}</h1>
        <p>{children}</p>
        <div className="row center">
          <Link to={`/signup${next}`} className="button">Create an account</Link>
          <Link to={`/login${next}`} className="button quiet">Log in</Link>
        </div>
      </div>
    </div>
  );
}
