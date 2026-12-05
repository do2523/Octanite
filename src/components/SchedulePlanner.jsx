import { useState } from 'react';
import { BASE_TERMS, MAX_TERMS, planOptions, termName } from '../../shared/degree.js';
import Sheet from './Sheet.jsx';

const credits = (n) => `${n} ${n === 1 ? 'credit' : 'credits'}`;

function OtherCourse({ onSubmit }) {
  const [v, setV] = useState({ code: '', title: '', credits: '3' });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const field = (name) => ({ value: v[name], onChange: (e) => setV((x) => ({ ...x, [name]: e.target.value })) });
  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onSubmit(v);
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };
  return (
    <form className="application-form" onSubmit={submit}>
      <label>Course code<input {...field('code')} placeholder="Optional" autoFocus /></label>
      <label className="grow">Title<input {...field('title')} maxLength={120} required placeholder="Course title" /></label>
      <label>Credits<input {...field('credits')} inputMode="decimal" required /></label>
      <div className="row"><button type="submit" className="button" disabled={busy}>Add to schedule</button></div>
      {error && <p className="error full" role="alert">{error}</p>}
    </form>
  );
}

/** A semester-by-semester plan. It is only a plan: nothing here changes progress until a course's status does. */
export default function SchedulePlanner({ summary, courses, plan, send }) {
  const [other, setOther] = useState(null); // the semester a custom course is being added to
  const [error, setError] = useState(null);
  const options = planOptions(summary.categories, courses, plan.courses);
  const attempt = (...args) => { setError(null); send(...args).catch((e) => setError(e.message)); };
  const terms = Array.from({ length: plan.terms }, (_, i) => i);
  const last = plan.terms - 1;

  const pick = (term, value) => {
    if (value === 'other') setOther(term);
    else if (value !== '') attempt('/plan', 'POST', { term, ...options.flatMap((g) => g.courses)[Number(value)] });
  };

  let index = 0;
  const menu = options.map((g) => (
    <optgroup key={g.name} label={g.name}>
      {g.courses.map((c) => <option key={`${c.code}${c.title}`} value={index++}>{c.code ? `${c.code} ${c.title}` : c.title} ({c.credits} cr)</option>)}
    </optgroup>
  ));

  return (
    <section className="planner" aria-labelledby="planner-title">
      <div className="panel-head">
        <h2 id="planner-title">Schedule builder</h2>
        <button type="button" className="button small" disabled={plan.terms >= MAX_TERMS} onClick={() => attempt('/plan-terms', 'PUT', { terms: plan.terms + 1 })}>
          <span aria-hidden="true">+</span> Add semester
        </button>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="terms">
        {terms.map((term) => {
          const mine = plan.courses.filter((c) => c.term === term);
          const total = Math.round(mine.reduce((n, c) => n + c.credits, 0) * 100) / 100;
          return (
            <section key={term} className="panel term" aria-label={termName(term)}>
              <div className="term-head">
                <h3>{termName(term)}</h3>
                <span className="hint">{credits(total)}</span>
              </div>
              {mine.length === 0 && <p className="hint">Nothing planned yet.</p>}
              <ul>
                {mine.map((c) => (
                  <li key={c.id}>
                    <span>{c.code && <b>{c.code} </b>}{c.title} <span className="hint nowrap">({c.credits} cr)</span></span>
                    <button type="button" className="link-button" onClick={() => attempt(`/plan/${c.id}`, 'DELETE')} aria-label={`Remove ${c.code || c.title} from ${termName(term)}`}>Remove</button>
                  </li>
                ))}
              </ul>
              <select value="" aria-label={`Add a class to ${termName(term)}`} onChange={(e) => pick(term, e.target.value)}>
                <option value="">Add a class…</option>
                {menu}
                <option value="other">Other course…</option>
              </select>
              {term === last && term >= BASE_TERMS && mine.length === 0 && (
                <button type="button" className="link-button" onClick={() => attempt('/plan-terms', 'PUT', { terms: last })}>Remove semester</button>
              )}
            </section>
          );
        })}
      </div>
      {other !== null && (
        <Sheet title={`Add to ${termName(other)}`} onClose={() => setOther(null)}>
          <OtherCourse onSubmit={async (v) => { await send('/plan', 'POST', { term: other, ...v }); setOther(null); }} />
        </Sheet>
      )}
    </section>
  );
}
