import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { localDate } from '../../shared/time.js';
import { Duck } from '../components/Duck.jsx';
import SignInPrompt from '../components/SignInPrompt.jsx';
import { formatDay } from '../format.js';
import { useSession } from '../session.jsx';

const STATUSES = ['Applied', 'Interview', 'Accepted'];
const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const byDate = (a, b) => b.appliedOn.localeCompare(a.appliedOn) || b.id - a.id;

const blank = () => ({ company: '', appliedOn: localDate(), hourlyPay: '' });

/** The same fields for adding and editing. Status only appears when editing. */
function ApplicationForm({ initial, submitLabel, onSubmit, onCancel }) {
  const [values, setValues] = useState(initial);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const field = (name) => ({ value: values[name], onChange: (e) => setValues((v) => ({ ...v, [name]: e.target.value })) });

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onSubmit({ ...values, hourlyPay: String(values.hourlyPay).replace(/[$,\s]/g, '') });
      if (!onCancel) setValues(blank());
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="application-form" onSubmit={submit}>
      <label className="grow">Company<input {...field('company')} maxLength={120} required autoFocus={Boolean(onCancel)} /></label>
      <label>Date applied<input type="date" {...field('appliedOn')} required /></label>
      <label>Hourly pay (optional)<input {...field('hourlyPay')} inputMode="decimal" placeholder="Not listed" /></label>
      {onCancel && (
        <label>Status<select {...field('status')}>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select></label>
      )}
      <div className="row">
        <button type="submit" className="button" disabled={busy}>{submitLabel}</button>
        {onCancel && <button type="button" className="button quiet" onClick={onCancel}>Cancel</button>}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  );
}

function Row({ item, onSave, onDelete }) {
  const [mode, setMode] = useState('view');

  if (mode === 'edit') {
    return (
      <li className="application editing">
        <ApplicationForm
          initial={{ ...item, hourlyPay: item.hourlyPay ?? '' }}
          submitLabel="Save changes"
          onCancel={() => setMode('view')}
          onSubmit={async (values) => { await onSave(item.id, values); setMode('view'); }}
        />
      </li>
    );
  }

  return (
    <li className="application">
      <div className="application-main">
        <h3>{item.company}</h3>
        <p>
          <span>Applied {formatDay(item.appliedOn)}</span>
          <span>{item.hourlyPay === null ? 'Pay not listed' : `${money.format(item.hourlyPay)} per hour`}</span>
        </p>
      </div>
      <select
        className={`status ${item.status.toLowerCase()}`}
        aria-label={`Status for ${item.company}`}
        value={item.status}
        onChange={(e) => onSave(item.id, { status: e.target.value }).catch(() => {})}
      >
        {STATUSES.map((s) => <option key={s}>{s}</option>)}
      </select>
      <div className="row">
        {mode === 'confirm' ? (
          <>
            <span>Delete for good?</span>
            <button type="button" className="button danger small" onClick={() => onDelete(item.id)}>Delete</button>
            <button type="button" className="button quiet small" onClick={() => setMode('view')}>Keep</button>
          </>
        ) : (
          <>
            <button type="button" className="link-button" onClick={() => setMode('edit')} aria-label={`Edit ${item.company}`}>Edit</button>
            <button type="button" className="link-button" onClick={() => setMode('confirm')} aria-label={`Delete ${item.company}`}>Delete</button>
          </>
        )}
      </div>
    </li>
  );
}

function Tracker() {
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    try {
      setItems((await api('/applications')).applications);
      setError(null);
    } catch (e) {
      setError(e.message);
    }
  }, []);

  useEffect(() => {
    load();
    window.addEventListener('focus', load);
    return () => window.removeEventListener('focus', load);
  }, [load]);

  const add = async (values) => {
    const { application } = await api('/applications', { method: 'POST', body: values });
    setItems((list) => [...(list ?? []), application].sort(byDate));
  };
  const save = async (id, values) => {
    try {
      const { application } = await api(`/applications/${id}`, { method: 'PATCH', body: values });
      setItems((list) => list.map((a) => (a.id === id ? application : a)).sort(byDate));
      setError(null);
    } catch (e) {
      setError(e.message);
      throw e;
    }
  };
  const remove = async (id) => {
    try {
      await api(`/applications/${id}`, { method: 'DELETE' });
      setItems((list) => list.filter((a) => a.id !== id));
      setError(null);
    } catch (e) {
      setError(e.message);
    }
  };

  const count = (status) => items.filter((a) => a.status === status).length;

  return (
    <div className="page">
      <div className="page-title with-duck">
        <div>
          <h1>Job applications</h1>
          <p>Log each one as you send it. If an answer is no, delete the entry.</p>
        </div>
        <Duck pose="sit" className="title-duck" />
      </div>
      <section className="panel" aria-labelledby="add-title">
        <h2 id="add-title">Add an application</h2>
        <ApplicationForm initial={blank()} submitLabel="Add application" onSubmit={add} />
      </section>
      <section className="panel" aria-labelledby="list-title">
        <div className="panel-head">
          <h2 id="list-title">Your applications</h2>
          {items?.length > 0 && (
            <ul className="tallies">
              {STATUSES.map((s) => <li key={s} className={s.toLowerCase()}><b>{count(s)}</b> {s}</li>)}
            </ul>
          )}
        </div>
        {error && (
          <p className="error" role="alert">{error} <button type="button" className="link-button" onClick={load}>Reload</button></p>
        )}
        {!items && !error && <p className="loading" role="status">Loading your applications…</p>}
        {items?.length === 0 && <p className="empty">No applications yet. Add the first one above.</p>}
        {items?.length > 0 && (
          <ul className="applications">
            {items.map((a) => <Row key={a.id} item={a} onSave={save} onDelete={remove} />)}
          </ul>
        )}
      </section>
    </div>
  );
}

export default function Applications() {
  const { user } = useSession();
  if (!user) {
    return <SignInPrompt title="Keep track of every application">Log in to record companies, dates, pay, and where each application stands.</SignInPrompt>;
  }
  return <Tracker />;
}
