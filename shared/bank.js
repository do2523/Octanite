// Decides what each bank transaction means. Amounts use Plaid's sign: positive is money leaving the account.

const MATCH_DAYS = 4;
const OWN_MOVES = /^(TRANSFER_(IN|OUT)_(ACCOUNT_TRANSFER|SAVINGS)|LOAN_PAYMENTS_CREDIT_CARD_PAYMENT)$/;
const PAYCHECKS = /^INCOME_(WAGES|SALARY)$/;

const looksLikeTransfer = (t) => t.category === 'TRANSFER_IN' || t.category === 'TRANSFER_OUT' || t.detail === 'LOAN_PAYMENTS_CREDIT_CARD_PAYMENT';
const daysApart = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000;

/** Pairs money leaving one connected account with the same amount arriving in another. */
function pairTransfers(rows) {
  const pairs = new Map();
  const arrivals = new Map();
  for (const t of rows) {
    if (t.amountCents >= 0 || PAYCHECKS.test(t.detail)) continue;
    if (!arrivals.has(-t.amountCents)) arrivals.set(-t.amountCents, []);
    arrivals.get(-t.amountCents).push(t);
  }
  const departures = rows.filter((t) => t.amountCents > 0).sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  for (const out of departures) {
    let best = null;
    for (const into of arrivals.get(out.amountCents) ?? []) {
      if (pairs.has(into.id) || into.accountId === out.accountId) continue;
      if (!looksLikeTransfer(out) && !looksLikeTransfer(into)) continue;
      const gap = daysApart(out.date, into.date);
      if (gap <= MATCH_DAYS && (!best || gap < best.gap)) best = { into, gap };
    }
    if (best) {
      pairs.set(out.id, best.into);
      pairs.set(best.into.id, out);
    }
  }
  return pairs;
}

/**
 * Adds `kind` (income, expense, transfer or credit), `direction`, the other account of a matched
 * transfer, and `transferCents`, which counts each matched transfer only once.
 */
export function classify(rows) {
  const pairs = pairTransfers(rows);
  return rows.map((t) => {
    const arriving = t.amountCents < 0;
    const cents = Math.abs(t.amountCents);
    const other = pairs.get(t.id);
    let kind;
    if (other || OWN_MOVES.test(t.detail)) kind = 'transfer';
    else if (!arriving) kind = 'expense';
    else if (t.category === 'INCOME' && t.account !== 'credit') kind = 'income';
    else kind = 'credit'; // refunds, deposits and anything else Plaid doesn't call income
    return {
      id: `bank:${t.id}`,
      source: 'bank',
      kind,
      direction: arriving ? 'in' : 'out',
      date: t.date,
      description: t.description,
      amountCents: cents,
      account: t.account,
      otherAccount: other?.account ?? null,
      transferCents: kind === 'transfer' ? (other && arriving ? 0 : cents) : 0,
      pending: t.pending,
    };
  });
}
