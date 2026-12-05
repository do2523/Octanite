import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useSession } from '../session.jsx';
import ConnectButton from './ConnectButton.jsx';
import { DuckHead } from './Duck.jsx';

const ICONS = {
  Today: 'M5 6h14v14H5zM5 10h14M9 3v5M15 3v5',
  Applications: 'M4 8h16v11H4zM9 8V5h6v3M4 13h16',
  Assignments: 'M6 4h12v16H6zM9 10l2 2 4-4M9 16h6',
  Academic: 'M2 9l10-5 10 5-10 5zM6 11v5c3 3 9 3 12 0v-5M22 9v6',
  Financial: 'M12 3v18M16 7h-5.5a2.5 2.5 0 000 5h3a2.5 2.5 0 010 5H8',
  Tools: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
};
const PAGES = [['/', 'Today'], ['/applications', 'Applications'], ['/assignments', 'Assignments'], ['/academic', 'Academic'], ['/financial', 'Financial'], ['/tools', 'Tools']];

function AccountMenu() {
  const { user, google, apply, refresh } = useSession();
  const [error, setError] = useState(null);
  const menu = useRef(null);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => { if (menu.current) menu.current.open = false; }, [location]);
  useEffect(() => {
    const close = (event) => {
      if (!menu.current?.open) return;
      if (event.type === 'keydown' ? event.key === 'Escape' : !menu.current.contains(event.target)) menu.current.open = false;
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
    };
  }, []);

  const run = async (action) => {
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(e.message);
    }
  };
  const logOut = () => run(async () => {
    apply(await api('/auth/logout', { method: 'POST' }));
    navigate('/');
  });
  const disconnect = () => run(async () => {
    await api('/google/disconnect', { method: 'POST' });
    await refresh();
  });

  return (
    <details className="account" ref={menu}>
      <summary>
        <span className="avatar" aria-hidden="true">{[...user.firstName][0].toUpperCase()}</span>
        <span className="account-name">{user.firstName}</span>
      </summary>
      <div className="account-panel">
        <p>
          <strong>{user.firstName} {user.lastName}</strong>
          <span>{user.email}</span>
        </p>
        {google?.connected ? (
          <>
            <p><span>Google Calendar connected{google.email ? ` as ${google.email}` : ''}</span></p>
            <button type="button" className="button quiet" onClick={disconnect}>Disconnect Google Calendar</button>
          </>
        ) : <ConnectButton />}
        <button type="button" className="button quiet" onClick={logOut}>Log out</button>
        {error && <p className="error" role="alert">{error}</p>}
      </div>
    </details>
  );
}

export default function Header() {
  const { user, google, loading } = useSession();
  return (
    <header className="header">
      <Link to="/" className="brand">
        <DuckHead className="brand-duck" />
        <span>Ocanite</span>
      </Link>
      <nav className="nav" aria-label="Main">
        {PAGES.map(([to, name]) => (
          <NavLink key={to} to={to} end={to === '/'}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[name]} /></svg>
            <span>{name}</span>
          </NavLink>
        ))}
      </nav>
      <div className="header-side">
        {!loading && !user && (
          <>
            <Link to="/login" className="text-link">Log in</Link>
            <Link to="/signup" className="button small">Sign up</Link>
          </>
        )}
        {user && (
          <>
            {google && !google.connected && <ConnectButton className="header-connect small" />}
            <AccountMenu />
          </>
        )}
      </div>
    </header>
  );
}
