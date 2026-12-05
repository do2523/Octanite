import { useState } from 'react';
import { ACCOUNTS } from '../../shared/finance.js';
import { api } from '../api.js';
import { formatMoney, formatStamp } from '../format.js';
import { openLink } from '../plaidLink.js';

/** The oldest of the banks' sync times, so the label never overstates how fresh the page is. */
function lastSynced(items) {
  if (!items.length || items.some((i) => !i.lastSyncedAt)) return null;
  return Math.min(...items.map((i) => i.lastSyncedAt));
}

export default function BankSync({ bank, update }) {
  const [busy, setBusy] = useState(null);
  const [failures, setFailures] = useState([]);
  const [confirming, setConfirming] = useState(null);
  // What the Retry button should run again.
  const [retry, setRetry] = useState(null);

  const run = async (label, action) => {
    setBusy(label);
    setFailures([]);
    setRetry(null);
    try {
      await action();
    } catch (e) {
      setFailures([{ message: e.message }]);
      setRetry(() => () => run(label, action));
    } finally {
      setBusy(null);
    }
  };

  const syncNow = async () => {
    const { failures: failed, ...data } = await update(() => api('/plaid/sync', { method: 'POST' }));
    setFailures(failed);
    if (failed.length) setRetry(() => () => run('sync', syncNow));
    return data;
  };
  const sync = () => run('sync', syncNow);

  const connect = (itemId) => run('connect', async () => {
    const { linkToken } = await api('/plaid/link-token', { method: 'POST', body: itemId ? { itemId } : {} });
    const result = await openLink(linkToken);
    if (!result) return;
    if (!itemId) await update(() => api('/plaid/connect', { method: 'POST', body: result }));
    // Run as its own action, so Retry repeats the sync rather than reopening Plaid.
    await run('sync', syncNow);
  });

  const disconnect = (id) => run('disconnect', async () => {
    await update(() => api(`/plaid/items/${id}`, { method: 'DELETE' }));
    setConfirming(null);
  });

  const stamp = lastSynced(bank.items);
  const preparing = bank.items.some((i) => i.history === 'NOT_READY');
  const olderComing = !preparing && bank.items.some((i) => i.history === 'INITIAL_UPDATE_COMPLETE');

  return (
    <section className="panel sync" aria-labelledby="sync-title" aria-busy={Boolean(busy)}>
      <div className="sync-head">
        <div>
          <h2 id="sync-title">Bank accounts</h2>
          <p className="hint">{stamp ? `Last synced ${formatStamp(stamp)}` : 'Last synced: never'}</p>
        </div>
        <div className="row">
          <button type="button" className="button" onClick={sync} disabled={Boolean(busy) || !bank.configured || !bank.items.length}>
            {busy === 'sync' && <span className="spinner" aria-hidden="true" />}
            {busy === 'sync' ? 'Syncing…' : 'Sync'}
          </button>
          <button type="button" className="button quiet" onClick={() => connect()} disabled={Boolean(busy) || !bank.configured}>
            {busy === 'connect' ? 'Opening Plaid…' : 'Connect account'}
          </button>
        </div>
      </div>

      <p className="sr-only" role="status">{busy === 'sync' ? 'Syncing your bank accounts' : ''}</p>
      {failures.length > 0 && (
        <div className="banner warn" role="alert">
          {failures.map((f) => <p key={f.itemId ?? f.message}>{f.name ? `${f.name}: ` : ''}{f.message}</p>)}
          {retry && <button type="button" className="button small" onClick={retry} disabled={Boolean(busy)}>Retry</button>}
        </div>
      )}
      {!bank.configured && <p className="hint">Bank sync isn’t set up on this server yet. See README.md to add Plaid keys.</p>}
      {bank.configured && bank.sandbox && <p className="hint">Plaid Sandbox: test data only. Sign in with user_good and pass_good.</p>}
      {bank.configured && !bank.items.length && <p className="hint">Connect checking, savings, or credit card accounts to bring them in.</p>}
      {preparing && <p className="hint">Plaid is still preparing your transactions. Select Sync again in a minute.</p>}
      {olderComing && <p className="hint">Recent transactions are in. Older history is still arriving; Sync later to pick it up.</p>}

      {bank.items.length > 0 && (
        <ul className="banks">
          {bank.items.map((item) => (
            <li key={item.id}>
              <div className="bank-head">
                <h3>{item.name}</h3>
                <div className="row">
                  {item.needsSignIn && <button type="button" className="button small" onClick={() => connect(item.id)} disabled={Boolean(busy)}>Sign in again</button>}
                  {confirming === item.id ? (
                    <>
                      <span>Remove this bank and its transactions?</span>
                      <button type="button" className="button danger small" onClick={() => disconnect(item.id)} disabled={Boolean(busy)}>Disconnect</button>
                      <button type="button" className="button quiet small" onClick={() => setConfirming(null)}>Keep</button>
                    </>
                  ) : (
                    <button type="button" className="link-button" onClick={() => setConfirming(item.id)} aria-label={`Disconnect ${item.name}`}>Disconnect</button>
                  )}
                </div>
              </div>
              <ul>
                {item.accounts.map((a) => (
                  <li key={a.key} className="bank-account">
                    <span>{a.name}{a.mask ? ` ending ${a.mask}` : ''}</span>
                    <span className={`tag ${a.type}`}>{ACCOUNTS[a.type]}</span>
                    <strong className="figure">{a.balanceCents === null ? 'Unavailable' : `${formatMoney(a.balanceCents)}${a.type === 'credit' ? ' owed' : ''}`}</strong>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
