import { Router } from 'express';
import { HttpError } from './errors.js';
import { randomToken, sha256 } from './security.js';

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
const API = 'https://www.googleapis.com/calendar/v3';
const SCOPE = 'https://www.googleapis.com/auth/calendar.readonly';
const FORM = { 'content-type': 'application/x-www-form-urlencoded' };

const reconnect = () => new HttpError(409, 'Google Calendar access has expired. Connect it again.', 'google_reconnect');
const unavailable = (message = 'Google Calendar didn’t respond. Try again in a moment.') => new HttpError(502, message, 'google_error');

export function createGoogle({ db, vault, clientId, clientSecret, appUrl, fetchImpl = fetch }) {
  const configured = Boolean(clientId && clientSecret);
  const redirectUri = `${appUrl}/api/google/callback`;
  const account = (userId) => db.prepare('SELECT * FROM google_accounts WHERE user_id = ?').get(userId);

  function status(userId) {
    const row = account(userId);
    return {
      configured,
      connected: Boolean(row?.refresh_token),
      needsReconnect: Boolean(row && !row.refresh_token),
      email: row?.email ?? null,
    };
  }

  async function request(url, options) {
    try {
      return await fetchImpl(url, { ...options, signal: AbortSignal.timeout(15000) });
    } catch {
      throw unavailable('Couldn’t reach Google. Check your connection and try again.');
    }
  }

  const tokenRequest = (params) => request(TOKEN_URL, {
    method: 'POST',
    headers: FORM,
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, ...params }).toString(),
  });

  const forget = (userId) => db.prepare(
    'UPDATE google_accounts SET refresh_token = NULL, access_token = NULL, access_expires_at = 0 WHERE user_id = ?',
  ).run(userId);

  async function accessToken(userId, force = false) {
    const row = account(userId);
    if (!row) throw new HttpError(409, 'Connect Google Calendar first.', 'google_not_connected');
    if (!row.refresh_token) throw reconnect();
    let refresh;
    try {
      if (!force && row.access_token && row.access_expires_at > Date.now() + 60000) return vault.open(row.access_token);
      refresh = vault.open(row.refresh_token);
    } catch {
      // The encryption secret changed, so stored tokens can't be read.
      forget(userId);
      throw reconnect();
    }
    if (!configured) throw unavailable('Google sign-in isn’t set up on this server.');
    const response = await tokenRequest({ grant_type: 'refresh_token', refresh_token: refresh });
    const data = await response.json().catch(() => ({}));
    if (data.error === 'invalid_grant') {
      forget(userId);
      throw reconnect();
    }
    if (!response.ok || !data.access_token) throw unavailable();
    db.prepare('UPDATE google_accounts SET access_token = ?, access_expires_at = ? WHERE user_id = ?')
      .run(vault.seal(data.access_token), Date.now() + data.expires_in * 1000, userId);
    return data.access_token;
  }

  async function apiGet(userId, path, params) {
    const url = `${API}${path}?${new URLSearchParams(params)}`;
    const send = async (force) => request(url, { headers: { authorization: `Bearer ${await accessToken(userId, force)}` } });
    let response = await send(false);
    if (response.status === 401) response = await send(true);
    if (response.status === 404) throw new HttpError(404, 'That calendar no longer exists.', 'calendar_gone');
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      console.warn('Google Calendar API error', response.status, data.error?.message ?? '');
      throw unavailable();
    }
    return response.json();
  }

  async function paginate(userId, path, params) {
    const items = [];
    let pageToken;
    for (let page = 0; page < 40; page += 1) {
      const data = await apiGet(userId, path, pageToken ? { ...params, pageToken } : params);
      items.push(...(data.items ?? []));
      pageToken = data.nextPageToken;
      if (!pageToken) return items;
    }
    // A partial list would look like deleted events, so fail instead.
    throw unavailable('That calendar has too many events to read.');
  }

  async function listCalendars(userId) {
    const items = await paginate(userId, '/users/me/calendarList', { maxResults: '250' });
    return items.map((c) => ({
      id: c.id,
      name: c.summaryOverride || c.summary || c.id,
      primary: Boolean(c.primary),
      selected: Boolean(c.selected || c.primary),
      color: c.backgroundColor ?? null,
    }));
  }

  async function listEvents(userId, calendarId, { timeMin, timeMax, timeZone }) {
    const items = await paginate(userId, `/calendars/${encodeURIComponent(calendarId)}/events`, {
      singleEvents: 'true', orderBy: 'startTime', maxResults: '2500', timeMin, timeMax,
      ...(timeZone ? { timeZone } : {}),
    });
    return items.filter((e) => e.status !== 'cancelled' && (e.start?.date || e.start?.dateTime));
  }

  const router = Router();
  const back = (res, result) => res.redirect(`${appUrl}/?google=${result}`);

  router.get('/google/connect', (req, res) => {
    if (!req.user) return res.redirect(`${appUrl}/login`);
    if (!configured) return back(res, 'unconfigured');
    const state = randomToken();
    const verifier = randomToken(48);
    db.prepare('DELETE FROM oauth_states WHERE expires_at < ? OR session_hash = ?').run(Date.now(), req.sessionHash);
    db.prepare('INSERT INTO oauth_states (state, session_hash, verifier, expires_at) VALUES (?, ?, ?, ?)')
      .run(state, req.sessionHash, verifier, Date.now() + 10 * 60 * 1000);
    const params = new URLSearchParams({
      client_id: clientId, redirect_uri: redirectUri, response_type: 'code', scope: SCOPE,
      access_type: 'offline', prompt: 'consent', state,
      code_challenge: sha256(verifier, 'base64url'), code_challenge_method: 'S256',
    });
    return res.redirect(`${AUTH_URL}?${params}`);
  });

  router.get('/google/callback', async (req, res) => {
    if (!req.user) return res.redirect(`${appUrl}/login`);
    const saved = db.prepare('SELECT * FROM oauth_states WHERE state = ? AND session_hash = ? AND expires_at > ?')
      .get(String(req.query.state ?? ''), req.sessionHash, Date.now());
    if (!saved) return back(res, 'failed');
    db.prepare('DELETE FROM oauth_states WHERE state = ?').run(saved.state);
    if (req.query.error || !req.query.code) return back(res, 'cancelled');

    const userId = req.user.id;
    const previous = account(userId);
    try {
      const response = await tokenRequest({
        grant_type: 'authorization_code', code: String(req.query.code),
        redirect_uri: redirectUri, code_verifier: saved.verifier,
      });
      const data = await response.json();
      if (!response.ok || !data.access_token || !data.refresh_token) return back(res, 'failed');
      // Google lets people untick individual permissions on the consent screen.
      if (data.scope && !data.scope.split(' ').includes(SCOPE)) return back(res, 'permission');

      db.prepare(`INSERT INTO google_accounts (user_id, refresh_token, access_token, access_expires_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(user_id) DO UPDATE SET refresh_token = excluded.refresh_token,
          access_token = excluded.access_token, access_expires_at = excluded.access_expires_at`)
        .run(userId, vault.seal(data.refresh_token), vault.seal(data.access_token), Date.now() + data.expires_in * 1000);

      const calendars = await listCalendars(userId);
      const email = calendars.find((c) => c.primary)?.id ?? null;
      const switched = previous?.email && previous.email !== email;
      db.prepare(`UPDATE google_accounts SET email = ?
        ${switched ? ', assignments_calendar_id = NULL, assignments_calendar_name = NULL, last_synced_at = NULL' : ''}
        WHERE user_id = ?`).run(email, userId);
      return back(res, 'connected');
    } catch (error) {
      console.warn('Google connection failed:', error.message);
      if (!previous) db.prepare('DELETE FROM google_accounts WHERE user_id = ?').run(userId);
      return back(res, 'failed');
    }
  });

  router.post('/google/disconnect', async (req, res) => {
    if (!req.user) throw new HttpError(401, 'Log in to use your planner.', 'signed_out');
    const row = account(req.user.id);
    if (row?.refresh_token) {
      try {
        await request(REVOKE_URL, { method: 'POST', headers: FORM, body: new URLSearchParams({ token: vault.open(row.refresh_token) }).toString() });
      } catch { /* Revoking is best effort; the local token is removed regardless. */ }
    }
    // Assignment rows stay so manual checkmarks and estimates survive a reconnect.
    db.prepare('DELETE FROM google_accounts WHERE user_id = ?').run(req.user.id);
    res.json({ google: status(req.user.id) });
  });

  return { router, status, account, listCalendars, listEvents };
}
