import { useState } from 'react';
import { AREAS, CATEGORIES, OPEN_CATEGORIES, SLOTS, STATUSES, fixedCategory, formatRange, normalizeCode, slotFor, suggestArea } from '../../shared/degree.js';
import { countLabel } from './DegreeChart.jsx';

const options = (entries) => entries.map(([value, label]) => <option key={value} value={value}>{label}</option>);
const categoryName = (id) => CATEGORIES.find((c) => c.id === id).name;

function creditLine(c) {
  const still = c.neededCredits[1] === 0 ? 'none left to add' : `${formatRange(c.neededCredits)} still to add`;
  return `${formatRange(c.requiredCredits)} credits needed, ${still}`;
}

export function CourseForm({ initial, submitLabel, onSubmit }) {
  const blank = { code: '', title: '', credits: '', term: '', status: 'completed', category: 'electives', area: '', gened: false, transfer: false, note: '' };
  const [v, setV] = useState({ ...blank, ...initial, area: initial?.area ?? '' });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const field = (name) => ({ value: v[name], onChange: (e) => setV((x) => ({ ...x, [name]: e.target.value })) });
  const tick = (name) => ({ type: 'checkbox', checked: v[name], onChange: (e) => setV((x) => ({ ...x, [name]: e.target.checked })) });

  const code = normalizeCode(v.code);
  const fixed = code ? fixedCategory(code) : null;
  const category = fixed ?? (OPEN_CATEGORIES.includes(v.category) ? v.category : 'electives');
  const known = code ? slotFor(code) : null;

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onSubmit({ ...v, category });
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };

  return (
    <form className="application-form" onSubmit={submit}>
      <label>Course code<input {...field('code')} required placeholder="COP 3330" autoFocus /></label>
      <label className="grow">Title<input {...field('title')} maxLength={120} required={!known} placeholder={known?.title ?? 'Course title'} /></label>
      <label>Credits<input {...field('credits')} inputMode="decimal" required={!known || known.pair?.includes(code)} placeholder={known ? String(known.credits) : '3'} /></label>
      <label>Term<input {...field('term')} maxLength={40} placeholder="Fall 2026" /></label>
      <label>Status<select {...field('status')}>{options(Object.entries(STATUSES))}</select></label>
      {fixed ? <p className="full hint">The flowchart counts this toward {categoryName(fixed)}.</p> : (
        <label className="full">Counts toward
          <select {...field('category')} value={category}>{options(OPEN_CATEGORIES.map((id) => [id, categoryName(id)]))}</select>
        </label>
      )}
      {(category === 'gened' || v.gened) && (
        <label>Gen Ed area<select {...field('area')}><option value="">Choose from the code</option>{options(Object.entries(AREAS))}</select></label>
      )}
      {!fixed && category === 'science' && <p className="full hint">Choose Science only if the course is accepted as one of your science requirements.</p>}
      {category !== 'gened' && <label className="check full"><input {...tick('gened')} />Also satisfies General Education (its credits still count once)</label>}
      <label className="check full"><input {...tick('transfer')} />Transfer credit</label>
      <label className="full">Note<input {...field('note')} maxLength={200} placeholder="Optional" /></label>
      <div className="row"><button type="submit" className="button" disabled={busy}>{submitLabel}</button></div>
      {error && <p className="error full" role="alert">{error}</p>}
    </form>
  );
}

function Row({ entry, onStatus, onEdit, onDelete }) {
  const [confirming, setConfirming] = useState(false);
  const { record } = entry;
  return (
    <li className="course">
      <b className="course-code">{entry.code}</b>
      <div className="course-title">
        <span>{entry.title}</span>
        <span className="hint">
          {[`${entry.credits} ${entry.credits === 1 ? 'credit' : 'credits'}`, record?.term || 'No term'].join(', ')}
          {entry.gate ? '. Requires the Foundation Exam.' : ''}
          {record?.note ? `. ${record.note}` : ''}
        </span>
        {(record?.transfer || record?.status === 'review') && (
          <span className="tags">
            {record.transfer && <span className="tag">Transfer</span>}
            {record.status === 'review' && <span className="tag review">Needs review</span>}
          </span>
        )}
      </div>
      <select aria-label={`Status of ${entry.code}`} className={`status ${record?.status ?? 'remaining'}`} value={record?.status ?? 'remaining'} onChange={(e) => onStatus(e.target.value)}>
        {options(Object.entries(STATUSES))}
      </select>
      <div className="row actions">
        {confirming ? (
          <>
            <button type="button" className="button danger small" onClick={() => { setConfirming(false); onDelete(); }}>Delete</button>
            <button type="button" className="button quiet small" onClick={() => setConfirming(false)}>Keep</button>
          </>
        ) : (
          <>
            <button type="button" className="link-button" onClick={onEdit} aria-label={`Edit ${entry.code}`}>{record ? 'Edit' : 'Add details'}</button>
            {record && <button type="button" className="link-button" onClick={() => setConfirming(true)} aria-label={`Delete ${entry.code}`}>Delete</button>}
          </>
        )}
      </div>
    </li>
  );
}

const fromRecord = (r) => ({ key: r.id, code: r.code, title: r.title, credits: r.credits, gate: slotFor(r.code)?.gate, record: r });
const fromSlot = (s) => ({ key: s.code, code: s.code, title: s.title, credits: s.credits, gate: s.gate, record: null });

/** The rows of one category: every flowchart course, with the user's records laid over them. */
function groupsFor(category, courses) {
  if (category.id === 'gened') {
    const mine = courses.filter((c) => c.category === 'gened' || c.gened);
    // Flowchart courses in this section stay listed before they are taken, so they can be marked.
    const unrecorded = SLOTS.filter((s) => s.category === 'gened' && !courses.some((c) => slotFor(c.code) === s));
    return Object.entries(AREAS).map(([id, title]) => ({
      title,
      rows: [...mine.filter((c) => c.area === id).map(fromRecord), ...unrecorded.filter((s) => suggestArea(s.code) === id).map(fromSlot)],
    }));
  }
  const slots = SLOTS.filter((s) => s.category === category.id);
  const rowsFor = (list) => list.flatMap((s) => {
    const mine = courses.filter((c) => slotFor(c.code) === s);
    return mine.length ? mine.map(fromRecord) : [fromSlot(s)];
  });
  const others = courses.filter((c) => c.category === category.id && !slotFor(c.code)).map(fromRecord);
  if (!category.choose) return [{ rows: [...rowsFor(slots), ...others] }];
  return [
    { title: 'Required', rows: rowsFor(slots.filter((s) => !s.choice)) },
    {
      title: `Choose ${category.choose}`,
      hint: category.id === 'math' ? 'Any 4000 or 5000 level STA, MAA, MAD, or MAS course also qualifies. Add it with Add course.' : '',
      rows: [...rowsFor(slots.filter((s) => s.choice)), ...others],
    },
  ];
}

export default function CourseList({ categories, courses, genedComplete, onStatus, onEdit, onDelete, onSettings }) {
  return categories.map((category) => {
    const groups = groupsFor(category, courses);
    const empty = groups.every((g) => g.rows.length === 0);
    const reviews = groups.flatMap((g) => g.rows).filter((r) => r.record?.status === 'review').length;
    return (
      <details key={category.id} className="panel breakdown">
        <summary>
          <h3>{category.name}</h3>
          <span className="hint">{countLabel(category)}</span>
          <span className="credit-need">{creditLine(category)}</span>
          {reviews > 0 && <span className="tag review">{reviews} need{reviews === 1 ? 's' : ''} review</span>}
        </summary>
        {category.id === 'gened' && (
          <label className="check">
            <input type="checkbox" checked={genedComplete} onChange={(e) => onSettings({ genedComplete: e.target.checked })} />
            My UCF transcript marks General Education complete
          </label>
        )}
        {category.id === 'tech' && <p className="hint">18 credits from UCF’s approved CS technical elective list, with a 2.5 GPA or better in them.</p>}
        {category.id === 'electives' && category.segments.completed.concat(category.segments.progress).filter((c) => c.note?.startsWith('Extra')).map((c) => (
          <p key={c.code} className="hint">Also counted here: {c.code} {c.title}, an extra approved course.</p>
        ))}
        {empty && <p className="empty">No courses recorded here yet.</p>}
        {groups.filter((g) => g.rows.length).map((g) => (
          <div key={g.title ?? 'all'}>
            {g.title && <h4>{g.title}</h4>}
            {g.hint && <p className="hint">{g.hint}</p>}
            <ul>
              {g.rows.map((entry) => (
                <Row key={entry.key} entry={entry} onStatus={(s) => onStatus(entry, s)} onEdit={() => onEdit(entry, category.id)} onDelete={() => onDelete(entry)} />
              ))}
            </ul>
          </div>
        ))}
      </details>
    );
  });
}
