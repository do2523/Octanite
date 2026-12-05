import { useCallback, useEffect, useRef, useState } from 'react';
import { ACCOUNTS, BANK_ACCOUNTS, monthTotals } from '../../shared/finance.js';
import { localDate, parseDate } from '../../shared/time.js';
import { api } from '../api.js';
import BankSync from '../components/BankSync.jsx';
import DebtChart from '../components/DebtChart.jsx';
import { Duck } from '../components/Duck.jsx';
import { BalanceForm, DebtPanel, RecurringPanel, RowActions, toAmount, TransactionForm } from '../components/MoneyForms.jsx';
import Sheet from '../components/Sheet.jsx';
import SignInPrompt from '../components/SignInPrompt.jsx';
import { formatDay, formatMoney } from '../format.js';
import { useSession } from '../session.jsx';

const monthName = new Intl.DateTimeFormat(undefined, { month: 'long' });
// Only the lists are shortened. Everything stays saved, and monthly totals count all of it.
const SHOWN_TRANSACTIONS = 100;
const SHOWN_PAYMENTS = 10;

const Tag = ({ account }) => <span className={`tag ${account}`}>{ACCOUNTS[account]}</span>;

function Balance({ account, cents, synced, send }) {
  const [editing, setEditing] = useState(false);
  const name = `${ACCOUNTS[account]} balance`;
  return (
    <section className="panel balance" aria-label={name}>
      <h2>{name}</h2>
      {editing && !synced ? (
        <BalanceForm
          cents={cents}
          onCancel={() => setEditing(false)}
          onSubmit={async (v) => { await send(`/balances/${account}`, 'PUT', { ...v, today: localDate() }); setEditing(false); }}
        />
      ) : (
        <div className="balance-line">
          <p className={`balance-figure ${cents < 0 ? 'late' : ''}`}>{cents === null ? (synced ? 'Unavailable' : 'Not set') : formatMoney(cents)}</p>
          {synced ? <span className="hint">From your bank</span> : (
            <button type="button" className="link-button" onClick={() => setEditing(true)} aria-label={`${cents === null ? 'Set' : 'Update'} ${name}`}>
              {cents === null ? 'Set balance' : 'Update'}
            </button>
          )}
        </div>
      )}
    </section>
  );
}

function Transaction({ item, onEdit, onDelete, mixed }) {
  const fromBank = item.source === 'bank';
  const arriving = fromBank ? item.direction === 'in' : item.kind === 'income';
  const sign = arriving ? '+' : item.kind === 'transfer' && !fromBank ? '' : '−';
  const other = fromBank ? item.otherAccount : item.toAccount;
  return (
    <li className="transaction">
      <span className="when">{formatDay(item.date)}</span>
      <div className="what">
        <h3>{item.description}</h3>
        <p className="tags">
          <Tag account={item.account} />
          {other && <><span className="hint">{fromBank && arriving ? 'from' : 'to'}</span><Tag account={other} /></>}
          {item.kind === 'transfer' && <span className="hint">Transfer</span>}
          {item.pending && <span className="tag pending">Pending</span>}
          {mixed && !fromBank && <span className="hint">Added by you</span>}
        </p>
      </div>
      <strong className={`figure ${item.kind}`}>{sign}{formatMoney(item.amountCents)}</strong>
      {!fromBank && <RowActions name={item.description} onEdit={onEdit} onDelete={onDelete} />}
    </li>
  );
}

function Income({ transactions, onAdd }) {
  const today = localDate();
  const totals = monthTotals(transactions, today);
  const payments = transactions.filter((t) => t.kind === 'income' && !t.pending);
  return (
    <section className="panel" aria-labelledby="income-title">
      <div className="panel-head">
        <h2 id="income-title">Income received</h2>
        <button type="button" className="button quiet small" onClick={onAdd}>Add payment</button>
      </div>
      <p className="income-total">
        <strong>{formatMoney(totals.income)}</strong>
        <span>received in {monthName.format(parseDate(today))}</span>
      </p>
      <p className="transfer-total">
        <span>Moved between your accounts this month, not counted as income</span>
        <b>{formatMoney(totals.transfer)}</b>
      </p>
      {payments.length === 0 && <p className="empty">No payments recorded yet. Paychecks you add appear here and in Transactions.</p>}
      {payments.length > SHOWN_PAYMENTS && <p className="hint">Showing the latest {SHOWN_PAYMENTS} payments.</p>}
      {payments.length > 0 && (
        <ul className="payments">
          {payments.slice(0, SHOWN_PAYMENTS).map((p) => (
            <li key={p.id}>
              <h3>{p.description}</h3>
              <strong className="figure income">{formatMoney(p.amountCents)}</strong>
              <span className="hint">Received {formatDay(p.date)}</span>
              <span className="to"><span className="sr-only">into </span><Tag account={p.account} /></span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Dashboard() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [sheet, setSheet] = useState(null);
  const writes = useRef(0);

  const load = useCallback(async () => {
    const seen = writes.current;
    try {
      const next = await api('/finance');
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

  // Every change answers with the whole picture, so balances and totals stay in step.
  const send = async (path, method, body) => {
    writes.current += 1;
    setData(await api(`/finance${path}`, { method, body }));
    setError(null);
  };

  // For bank actions: ignore any page reload that started before or during the change.
  const update = async (request) => {
    writes.current += 1;
    const next = await request();
    writes.current += 1;
    const { failures: _, ...picture } = next;
    setData(picture);
    setError(null);
    return next;
  };

  const close = () => setSheet(null);
  const addTransaction = (kind) => setSheet({ type: 'transaction', initial: { kind } });
  const editTransaction = (t) => setSheet({
    type: 'transaction',
    id: t.id,
    initial: {
      kind: t.kind, date: t.date, description: t.description, amount: toAmount(t.amountCents), account: t.account,
      toAccount: t.toAccount ?? BANK_ACCOUNTS.find((a) => a !== t.account),
    },
  });

  return (
    <div className="page">
      <div className="page-title with-duck">
        <div>
          <h1>Financial</h1>
          <p>What you owe, what you have, and what has come in. Connect your bank, or enter things yourself.</p>
        </div>
        <Duck pose="sit" className="title-duck" />
      </div>
      {error && (
        <p className="banner warn" role="alert">{error} <button type="button" className="link-button" onClick={load}>Reload</button></p>
      )}
      {!data && !error && <p className="loading" role="status">Loading your money…</p>}
      {data && (
        <>
          <BankSync bank={data.bank} update={update} />
          <div className="overview">
            <section className="panel" aria-labelledby="debt-title">
              <h2 id="debt-title">Debt overview</h2>
              <DebtChart debts={data.debts} onOpen={() => setSheet({ type: 'debts' })} />
            </section>
            <div className="balances">
              {BANK_ACCOUNTS.map((a) => <Balance key={a} account={a} cents={data.balances[a]} synced={data.synced.includes(a)} send={send} />)}
              <div className="panel bills-bar">
                <div>
                  <h2>Subscriptions and recurring bills</h2>
                  <p className="hint">{data.recurring.length === 0 ? 'None added yet.' : `${data.recurring.length} tracked.`}</p>
                </div>
                <button type="button" className="button" aria-haspopup="dialog" onClick={() => setSheet({ type: 'bills' })}>More</button>
              </div>
            </div>
          </div>
          <div className="money-grid">
            <section className="panel" aria-labelledby="transactions-title">
              <div className="panel-head">
                <h2 id="transactions-title">Transactions</h2>
                <button type="button" className="button small" onClick={() => addTransaction('expense')}>Add transaction</button>
              </div>
              {data.transactions.length === 0 && <p className="empty">No transactions yet. Add a purchase, a paycheck, or a transfer.</p>}
              {data.transactions.length > SHOWN_TRANSACTIONS && <p className="hint">Showing the latest {SHOWN_TRANSACTIONS} transactions.</p>}
              {data.transactions.length > 0 && (
                <ul>
                  {data.transactions.slice(0, SHOWN_TRANSACTIONS).map((t) => (
                    <Transaction
                      key={t.id}
                      item={t}
                      mixed={data.bank.items.length > 0}
                      onEdit={() => editTransaction(t)}
                      onDelete={() => send(`/transactions/${t.id}`, 'DELETE').catch((e) => setError(e.message))}
                    />
                  ))}
                </ul>
              )}
            </section>
            <Income transactions={data.transactions} onAdd={() => addTransaction('income')} />
          </div>
        </>
      )}
      {sheet?.type === 'debts' && <Sheet title="Your debts" onClose={close}><DebtPanel debts={data.debts} send={send} /></Sheet>}
      {sheet?.type === 'bills' && <Sheet title="Subscriptions and recurring bills" onClose={close}><RecurringPanel bills={data.recurring} send={send} /></Sheet>}
      {sheet?.type === 'transaction' && (
        <Sheet title={sheet.id ? 'Edit transaction' : 'Add a transaction'} onClose={close}>
          <TransactionForm
            initial={sheet.initial}
            submitLabel={sheet.id ? 'Save changes' : 'Add transaction'}
            onSubmit={async (v) => { await send(sheet.id ? `/transactions/${sheet.id}` : '/transactions', sheet.id ? 'PUT' : 'POST', v); close(); }}
          />
        </Sheet>
      )}
    </div>
  );
}

export default function Financial() {
  const { user } = useSession();
  if (!user) {
    return <SignInPrompt title="See where your money stands">Log in to track debts, balances, transactions, bills, and income.</SignInPrompt>;
  }
  return <Dashboard />;
}
