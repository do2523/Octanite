import { useSession } from '../session.jsx';

export default function ConnectButton({ className = '' }) {
  const { google } = useSession();
  const label = google?.needsReconnect ? 'Reconnect Google Calendar' : 'Connect Google Calendar';
  if (google && !google.configured) {
    return (
      <button type="button" className={`button ${className}`} disabled title="Google sign-in hasn’t been set up on this server yet. See README.md.">
        {label}
      </button>
    );
  }
  return <a className={`button ${className}`} href="/api/google/connect">{label}</a>;
}

/** Explains why the button is unavailable until the server has Google credentials. */
export function SetupNote() {
  const { google } = useSession();
  if (!google || google.configured) return null;
  return <p className="hint">Google sign-in isn’t set up on this server yet. Add the credentials described in README.md, then restart.</p>;
}
