import { useCallback, useEffect, useRef, useState } from 'react';
import { DEGREE_CREDITS, FOUNDATION, summarize } from '../../shared/degree.js';
import { api } from '../api.js';
import ClassesLeft from '../components/ClassesLeft.jsx';
import CourseList, { CourseForm } from '../components/CourseList.jsx';
import DegreeChart from '../components/DegreeChart.jsx';
import { Duck } from '../components/Duck.jsx';
import SchedulePlanner from '../components/SchedulePlanner.jsx';
import Sheet from '../components/Sheet.jsx';
import SignInPrompt from '../components/SignInPrompt.jsx';
import { useSession } from '../session.jsx';

function Planner() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [sheet, setSheet] = useState(null);
  const writes = useRef(0);

  const load = useCallback(async () => {
    const seen = writes.current;
    try {
      const next = await api('/academic');
      if (seen === writes.current) {
        setData(next);
        setError(null);
      }
    } catch (e) {
      setError(e.message);
    }
  }, []);

  useEffect(() => {
    load();
    window.addEventListener('focus', load);
    return () => window.removeEventListener('focus', load);
  }, [load]);

  // Every change answers with all records, so the chart is recalculated from what was saved.
  const send = async (path, method, body) => {
    writes.current += 1;
    setData(await api(`/academic${path}`, { method, body }));
    setError(null);
  };
  const attempt = (...args) => send(...args).catch((e) => setError(e.message));

  const summary = data && summarize(data.courses, data);
  const setStatus = (entry, status) => (entry.record
    ? attempt(`/courses/${entry.record.id}`, 'PUT', { status })
    : attempt('/courses', 'POST', { code: entry.code, status }));
  const edit = (entry) => setSheet(entry.record
    ? { id: entry.record.id, initial: { ...entry.record, credits: String(entry.record.credits) } }
    : { initial: { code: entry.code, title: entry.title, credits: String(entry.credits) } });

  return (
    <div className="page">
      <div className="page-title with-duck">
        <div>
          <h1>Academic</h1>
          <p>Your path through the UCF B.S. in Computer Science, based on the 2023-2024 flowchart.</p>
        </div>
        <Duck pose="sit" className="title-duck" />
      </div>
      {error && <p className="banner warn" role="alert">{error} <button type="button" className="link-button" onClick={load}>Reload</button></p>}
      {!data && !error && <p className="loading" role="status">Loading your degree…</p>}
      {data && (
        <>
          <div className="degree-top">
            <section className="panel" aria-labelledby="progress-title">
              <h2 id="progress-title">Degree progress</h2>
              <DegreeChart categories={summary.categories} />
            </section>
            <div className="degree-side">
              <ClassesLeft categories={summary.categories} />
              <section className={`panel milestone ${data.foundation}`} aria-labelledby="exam-title">
                <h2 id="exam-title">CS Foundation Exam</h2>
                <label>Status
                  <select value={data.foundation} onChange={(e) => attempt('/settings', 'PUT', { foundation: e.target.value })}>
                    {Object.entries(FOUNDATION).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                </label>
                <p className="hint">COT 3960, 0 credits. Pass it within one year of completing COP 3502C. It’s required before COP 4331C, COT 4210, and Senior Design.</p>
              </section>
            </div>
          </div>

          <SchedulePlanner summary={summary} courses={data.courses} plan={data.plan} send={send} />

          <div className="panel-head breakdown-head">
            <h2>Course breakdown</h2>
            <button type="button" className="button small" onClick={() => setSheet({})}>Add course</button>
          </div>
          <p className="hint">“Still to add” assumes your in-progress courses pass. Sections overlap, since one course can meet two requirements, so their needed credits add up to more than {DEGREE_CREDITS}.</p>
          {data.courses.length === 0 && <p className="empty">No coursework recorded yet. Change a status below, or use Add course for transfer credit and other classes.</p>}
          <div className="breakdowns">
            <CourseList
              categories={summary.categories}
              courses={data.courses}
              genedComplete={data.genedComplete}
              onStatus={setStatus}
              onEdit={edit}
              onDelete={(entry) => attempt(`/courses/${entry.record.id}`, 'DELETE')}
              onSettings={(body) => attempt('/settings', 'PUT', body)}
            />
          </div>

          <section className="panel context" aria-labelledby="context-title">
            <h2 id="context-title">Transfer and flowchart notes</h2>
            <ul>
              <li>The FSW Associate in Arts (2021-2022 catalog) is 60 credits: 36 General Education and 24 electives. It is background only; credit counts here when the course is in your records.</li>
              <li>Mark a transfer course Needs review when it’s unclear what it satisfies. Its credits count toward 120, but it fills no requirement bar until you decide.</li>
              <li>COT 4210 is listed as 3 credits on the flowchart and 4 on the semester plan. Check your audit and edit the course if it differs.</li>
              <li>Prerequisites uses the 6 free-elective credits in the semester plan. Your degree audit has the final word, including GPA and university requirements.</li>
            </ul>
          </section>
        </>
      )}
      {sheet && (
        <Sheet title={sheet.id ? 'Edit course' : 'Add a course'} onClose={() => setSheet(null)}>
          <CourseForm
            initial={sheet.initial}
            submitLabel={sheet.id ? 'Save changes' : 'Add course'}
            onSubmit={async (v) => { await send(sheet.id ? `/courses/${sheet.id}` : '/courses', sheet.id ? 'PUT' : 'POST', v); setSheet(null); }}
          />
        </Sheet>
      )}
    </div>
  );
}

export default function Academic() {
  const { user } = useSession();
  if (!user) return <SignInPrompt title="See how far along your degree is">Log in to track requirements, transfer credit, and milestones.</SignInPrompt>;
  return <Planner />;
}
