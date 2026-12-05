// A stand-in for the Plaid endpoints Ocanite calls, used only by tests.
export function fakePlaid() {
  const account = (id, type, subtype, mask, current) => ({ account_id: id, name: `Plaid ${subtype}`, mask, type, subtype, balances: { current } });
  const state = {
    accounts: [
      account('chk', 'depository', 'checking', '0000', 110),
      account('sav', 'depository', 'savings', '1111', 210),
      account('card', 'credit', 'credit card', '3333', 410),
      account('ira', 'investment', 'ira', '5555', 999),
    ],
    // Pages are looked up by the cursor the caller sends; '' means from the beginning.
    pages: {},
    fail: {},
    requests: [],
    removed: 0,
  };

  const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

  async function fetchImpl(input, options) {
    const url = new URL(input);
    const body = JSON.parse(options.body);
    state.requests.push({ host: url.host, path: url.pathname, body, headers: options.headers });
    const key = url.pathname === '/transactions/sync' ? `sync:${body.cursor ?? ''}` : url.pathname;
    const failure = state.fail[key]?.shift();
    if (failure) return reply({ error_code: failure }, 400);
    switch (url.pathname) {
      case '/link/token/create': return reply({ link_token: 'link-sandbox-token' });
      case '/item/public_token/exchange': return reply({ access_token: 'access-sandbox-secret', item_id: `item-${state.requests.length}` });
      case '/accounts/get':
      case '/accounts/balance/get': return reply({ accounts: state.accounts, item: { institution_id: 'ins_1' } });
      case '/item/remove': state.removed += 1; return reply({});
      case '/transactions/sync': {
        const page = state.pages[body.cursor ?? ''];
        return reply({
          added: [], modified: [], removed: [], has_more: false, next_cursor: body.cursor ?? '',
          transactions_update_status: 'HISTORICAL_UPDATE_COMPLETE', ...page,
        });
      }
      default: return reply({ error_code: 'NOT_FOUND' }, 404);
    }
  }

  return { state, fetchImpl };
}

export const bankTransaction = (id, account, date, amount, primary, detailed, extra = {}) => ({
  transaction_id: id, account_id: account, date, amount, name: id, pending: false,
  personal_finance_category: { primary, detailed }, ...extra,
});
