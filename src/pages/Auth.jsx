import { useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { Duck } from '../components/Duck.jsx';
import { useSession } from '../session.jsx';

export default function Auth({ mode }) {
  const signup = mode === 'signup';
  const { user, apply } = useSession();
  const [params] = useSearchParams();
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const wanted = params.get('next') ?? '/';
  const next = /^\/(?!\/)[\w\-/]*$/.test(wanted) ? wanted : '/';
  if (user) return <Navigate to={next} replace />;

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      apply(await api(`/auth/${mode}`, { method: 'POST', body: Object.fromEntries(new FormData(event.currentTarget)) }));
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };

  return (
    <div className="page narrow auth">
      <Duck pose="sit" className="auth-duck" />
      <form className="panel" onSubmit={submit} key={mode}>
        <h1>{signup ? 'Create your planner' : 'Welcome back'}</h1>
        {signup && (
          <div className="pair">
            <label>First name<input name="firstName" autoComplete="given-name" maxLength={60} required /></label>
            <label>Last name<input name="lastName" autoComplete="family-name" maxLength={60} required /></label>
          </div>
        )}
        <label>Email<input name="email" type="email" autoComplete="email" maxLength={254} required /></label>
        <label>
          Password
          <input
            name="password"
            type="password"
            autoComplete={signup ? 'new-password' : 'current-password'}
            minLength={signup ? 8 : undefined}
            maxLength={200}
            required
            aria-describedby={signup ? 'password-help' : undefined}
          />
        </label>
        {signup && <p id="password-help" className="hint">At least 8 characters.</p>}
        {error && <p className="error" role="alert">{error}</p>}
        <button type="submit" className="button" disabled={busy}>
          {signup ? (busy ? 'Creating account…' : 'Sign up') : (busy ? 'Logging in…' : 'Log in')}
        </button>
        <p className="hint">
          {signup ? 'Already have an account? ' : 'New to Ocanite? '}
          <Link to={`${signup ? '/login' : '/signup'}?next=${encodeURIComponent(next)}`} className="text-link">
            {signup ? 'Log in' : 'Sign up'}
          </Link>
        </p>
      </form>
    </div>
  );
}
