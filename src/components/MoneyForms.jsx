import { useState } from 'react';
import { ACCOUNTS, BANK_ACCOUNTS, FREQUENCIES, KINDS, nextDue } from '../../shared/finance.js';
import { localDate } from '../../shared/time.js';
import { formatDay, formatMoney } from '../format.js';
import BillLogo from './BillLogo.jsx';

export const toAmount = (cents) => (cents / 100).toFixed(2);

/** Shared form behaviour: field binding, a busy state, and the server's error message. */
function Form({ initial, submitLabel, onSubmit, onCancel, children }) {
  const [values, setValues] = useState(initial);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const field = (name) => ({ value: values[name], onChange: (e) => setValues((v) => ({ ...v, [name]: e.target.value })) });

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onSubmit(values);
      setValues(initial);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="application-form" onSubmit={submit}>
      {children(field, values, setValues)}
      <div className="row">
        <button type="submit" className="button" disabled={busy}>{submitLabel}</button>
        {onCancel && <button type="button" className="button quiet" onClick={onCancel}>Cancel</button>}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  );
}

const money = { inputMode: 'decimal', placeholder: '0.00', required: true };
const options = (entries) => entries.map(([value, label]) => <option key={value} value={value}>{label}</option>);

export function BalanceForm({ cents, onSubmit, onCancel }) {
  return (
    <Form initial={{ amount: cents === null ? '' : toAmount(cents) }} submitLabel="Save balance" onSubmit={onSubmit} onCancel={onCancel}>
      {(field) => <label className="grow">Balance today<input {...field('amount')} {...money} autoFocus /></label>}
    </Form>
  );
}

function DebtForm({ initial = { name: '', balance: '' }, ...props }) {
  return (
    <Form initial={initial} {...props}>
      {(field) => (
        <>
          <label className="grow">Debt name<input {...field('name')} maxLength={120} required placeholder="Student loan" /></label>
          <label>Balance owed<input {...field('balance')} {...money} /></label>
        </>
      )}
    </Form>
  );
}

function RecurringForm({ initial = { name: '', amount: '', frequency: 'monthly', due: localDate() }, ...props }) {
  return (
    <Form initial={initial} {...props}>
      {(field) => (
        <>
          <label className="grow">Name<input {...field('name')} maxLength={120} required placeholder="Rent" /></label>
          <label>Amount<input {...field('amount')} {...money} /></label>
          <label>Billing frequency<select {...field('frequency')}>{options(Object.entries(FREQUENCIES))}</select></label>
          <label>Next due date<input type="date" {...field('due')} required /></label>
        </>
      )}
    </Form>
  );
}

export function TransactionForm({ initial, ...props }) {
  const today = localDate();
  const blank = { kind: 'expense', date: today, description: '', amount: '', account: 'checking', toAccount: 'savings' };
  const banks = BANK_ACCOUNTS.map((a) => [a, ACCOUNTS[a]]);
  return (
    <Form initial={{ ...blank, ...initial }} {...props}>
      {(field, values, setValues) => {
        const income = values.kind === 'income';
        const transfer = values.kind === 'transfer';
        const setKind = (e) => {
          const kind = e.target.value;
          setValues((v) => ({ ...v, kind, account: kind !== 'expense' && v.account === 'credit' ? 'checking' : v.account }));
        };
        const setFrom = (e) => {
          const account = e.target.value;
          setValues((v) => ({ ...v, account, toAccount: v.toAccount === account ? BANK_ACCOUNTS.find((a) => a !== account) : v.toAccount }));
        };
        return (
          <>
            <label className="full">Type<select value={values.kind} onChange={setKind}>{options(Object.entries(KINDS))}</select></label>
            <label className="full">{income ? 'Source' : 'Description'}
              <input {...field('description')} maxLength={120} required placeholder={income ? 'Paycheck' : transfer ? 'Move to savings' : 'Groceries'} />
            </label>
            <label>Amount<input {...field('amount')} {...money} /></label>
            <label>{income ? 'Date received' : 'Date'}<input type="date" {...field('date')} max={today} required /></label>
            <label>{income ? 'Destination account' : transfer ? 'From' : 'Account'}
              <select value={values.account} onChange={setFrom}>{options(values.kind === 'expense' ? Object.entries(ACCOUNTS) : banks)}</select>
            </label>
            {transfer && (
              <label>To<select {...field('toAccount')}>{options(Object.entries(ACCOUNTS).filter(([a]) => a !== values.account))}</select></label>
            )}
          </>
        );
      }}
    </Form>
  );
}

export function RowActions({ name, onEdit, onDelete }) {
  const [confirming, setConfirming] = useState(false);
  return (
    <div className="row actions">
      {confirming ? (
        <>
          <span>Delete for good?</span>
          <button type="button" className="button danger small" onClick={() => { setConfirming(false); onDelete(); }}>Delete</button>
          <button type="button" className="button quiet small" onClick={() => setConfirming(false)}>Keep</button>
        </>
      ) : (
        <>
          <button type="button" className="link-button" onClick={onEdit} aria-label={`Edit ${name}`}>Edit</button>
          <button type="button" className="link-button" onClick={() => setConfirming(true)} aria-label={`Delete ${name}`}>Delete</button>
        </>
      )}
    </div>
  );
}

/** One saved debt or bill inside a panel, with edit and delete. */
function Entry({ logo, title, detail, figure, EditForm, initial, onSave, onDelete }) {
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState(null);

  if (editing) {
    return (
      <li className="entry editing">
        <EditForm initial={initial} submitLabel="Save changes" onCancel={() => setEditing(false)} onSubmit={async (v) => { await onSave(v); setEditing(false); }} />
      </li>
    );
  }
  return (
    <li className="entry">
      <div className={logo ? 'with-logo' : undefined}>
        {logo}
        <div>
          <h3>{title}</h3>
          {detail && <p className="hint">{detail}</p>}
        </div>
      </div>
      <strong className="figure">{figure}</strong>
      <RowActions name={title} onEdit={() => setEditing(true)} onDelete={() => onDelete().catch((e) => setError(e.message))} />
      {error && <p className="error" role="alert">{error}</p>}
    </li>
  );
}

export function DebtPanel({ debts, send }) {
  return (
    <>
      {debts.length > 0 && (
        <ul className="entries">
          {debts.map((d) => (
            <Entry
              key={d.id}
              title={d.name}
              figure={formatMoney(d.balanceCents)}
              EditForm={DebtForm}
              initial={{ name: d.name, balance: toAmount(d.balanceCents) }}
              onSave={(v) => send(`/debts/${d.id}`, 'PUT', v)}
              onDelete={() => send(`/debts/${d.id}`, 'DELETE')}
            />
          ))}
        </ul>
      )}
      <h3 className="sheet-subhead">{debts.length ? 'Add a debt' : 'Add your first debt'}</h3>
      <DebtForm submitLabel="Add debt" onSubmit={(v) => send('/debts', 'POST', v)} />
    </>
  );
}

export function RecurringPanel({ bills, send }) {
  const today = localDate();
  // Most expensive first; equal amounts go by whichever is due sooner.
  const upcoming = bills.map((b) => ({ ...b, next: nextDue(b.due, b.frequency, today) }))
    .sort((a, b) => b.amountCents - a.amountCents || a.next.localeCompare(b.next));
  return (
    <>
      {upcoming.length === 0 && <p className="empty entries">Nothing here yet. Add rent, a subscription, or any cost that repeats.</p>}
      {upcoming.length > 0 && (
        <ul className="entries">
          {upcoming.map((b) => (
            <Entry
              key={b.id}
              logo={<BillLogo name={b.name} />}
              title={b.name}
              detail={`${FREQUENCIES[b.frequency]}. Next due ${b.next === today ? 'today' : formatDay(b.next)}.`}
              figure={formatMoney(b.amountCents)}
              EditForm={RecurringForm}
              initial={{ name: b.name, amount: toAmount(b.amountCents), frequency: b.frequency, due: b.next }}
              onSave={(v) => send(`/recurring/${b.id}`, 'PUT', v)}
              onDelete={() => send(`/recurring/${b.id}`, 'DELETE')}
            />
          ))}
        </ul>
      )}
      <h3 className="sheet-subhead">Add a subscription or bill</h3>
      <RecurringForm submitLabel="Add bill" onSubmit={(v) => send('/recurring', 'POST', v)} />
    </>
  );
}
