import { lazy, Suspense, useEffect } from 'react';
import { Link, Route, Routes, useLocation } from 'react-router-dom';
import { AssignmentsProvider } from './assignments.jsx';
import Header from './components/Header.jsx';
import Academic from './pages/Academic.jsx';
import Applications from './pages/Applications.jsx';
import Assignments from './pages/Assignments.jsx';
import Auth from './pages/Auth.jsx';
import Financial from './pages/Financial.jsx';
import Today from './pages/Today.jsx';
import Tools from './pages/Tools.jsx';
import { useSession } from './session.jsx';

// Each tool carries its own library, loaded only when the page is opened.
const Heic = lazy(() => import('./pages/Heic.jsx'));
const Resize = lazy(() => import('./pages/Resize.jsx'));
const Qr = lazy(() => import('./pages/Qr.jsx'));

const TITLES = {
  '/': 'Today', '/applications': 'Applications', '/assignments': 'Assignments', '/academic': 'Academic', '/financial': 'Financial', '/tools': 'Tools',
  '/tools/heic-to-png': 'HEIC to PNG', '/tools/resize-images': 'Resize images', '/tools/link-to-qr': 'Link to QR',
  '/login': 'Log in', '/signup': 'Sign up',
};

function NotFound() {
  return (
    <div className="page narrow">
      <h1>That page isn’t here</h1>
      <p><Link to="/" className="text-link">Go to Today</Link></p>
    </div>
  );
}

export default function App() {
  const { user, loading, error, refresh } = useSession();
  const { pathname } = useLocation();

  useEffect(() => {
    document.title = `${TITLES[pathname] ?? 'Page not found'} · Ocanite`;
    window.scrollTo(0, 0);
  }, [pathname]);

  return (
    <>
      <a className="skip" href="#content">Skip to content</a>
      <Header />
      <main id="content">
        {error && (
          <p className="banner warn" role="alert">
            {error} <button type="button" className="link-button" onClick={refresh}>Retry</button>
          </p>
        )}
        {loading ? <p className="loading page" role="status">Opening Ocanite…</p> : (
          // Keyed by account so one person's data never lingers after switching.
          <AssignmentsProvider key={user?.email ?? 'signed-out'}>
            <Suspense fallback={<p className="loading page" role="status">Loading…</p>}>
              <Routes>
                <Route path="/" element={<Today />} />
                <Route path="/applications" element={<Applications />} />
                <Route path="/assignments" element={<Assignments />} />
                <Route path="/academic" element={<Academic />} />
                <Route path="/financial" element={<Financial />} />
                <Route path="/tools" element={<Tools />} />
                <Route path="/tools/heic-to-png" element={<Heic />} />
                <Route path="/tools/resize-images" element={<Resize />} />
                <Route path="/tools/link-to-qr" element={<Qr />} />
                <Route path="/login" element={<Auth mode="login" />} />
                <Route path="/signup" element={<Auth mode="signup" />} />
                <Route path="*" element={<NotFound />} />
              </Routes>
            </Suspense>
          </AssignmentsProvider>
        )}
      </main>
    </>
  );
}
