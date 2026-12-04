import { Router } from 'express';
import { HttpError } from './errors.js';
import { hashPassword, randomToken, sha256, verifyPassword } from './security.js';

const COOKIE = 'ocanite_session';
const LIFETIME = 30 * 24 * 60 * 60 * 1000;
const WINDOW = 15 * 60 * 1000;
const MAX_FAILURES = 10;

function readCookie(req, name) {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return rest.join('=');
  }
  return null;
}

export const publicUser = (u) => ({ firstName: u.first_name, lastName: u.last_name, email: u.email });

export function createAuth({ db, secureCookies, googleStatus }) {
  const failures = new Map();
  let decoy;

  const cookieOptions = { httpOnly: true, sameSite: 'lax', secure: secureCookies, path: '/' };

  function endSession(req, res) {
    const token = readCookie(req, COOKIE);
    if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token));
    res.clearCookie(COOKIE, cookieOptions);
  }

  function startSession(req, res, userId) {
    const old = readCookie(req, COOKIE);
    if (old) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(old));
    const token = randomToken();
    db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now());
    db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
      .run(sha256(token), userId, Date.now() + LIFETIME);
    res.cookie(COOKIE, token, { ...cookieOptions, maxAge: LIFETIME });
  }

  /** Attaches req.user when the session cookie is valid. */
  function identify(req, res, next) {
    const token = readCookie(req, COOKIE);
    if (token) {
      const hash = sha256(token);
      const row = db.prepare(
        'SELECT u.*, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?',
      ).get(hash, Date.now());
      if (row) {
        req.user = row;
        req.sessionHash = hash;
        // Sliding expiry, refreshed at most daily.
        if (row.expires_at - Date.now() < LIFETIME - 24 * 60 * 60 * 1000) {
          db.prepare('UPDATE sessions SET expires_at = ? WHERE token_hash = ?').run(Date.now() + LIFETIME, hash);
          res.cookie(COOKIE, token, { ...cookieOptions, maxAge: LIFETIME });
        }
      }
    }
    next();
  }

  function requireUser(req, _res, next) {
    if (!req.user) throw new HttpError(401, 'Log in to use your planner.', 'signed_out');
    next();
  }

  const router = Router();

  const me = (user) => (user ? { user: publicUser(user), google: googleStatus(user.id) } : { user: null });
  router.get('/me', (req, res) => res.json(me(req.user)));

  router.post('/auth/signup', async (req, res) => {
    const firstName = String(req.body.firstName ?? '').trim();
    const lastName = String(req.body.lastName ?? '').trim();
    const email = String(req.body.email ?? '').trim().toLowerCase();
    const password = String(req.body.password ?? '');
    if (!firstName || !lastName) throw new HttpError(400, 'Enter your first and last name.');
    if (firstName.length > 60 || lastName.length > 60) throw new HttpError(400, 'Names can be up to 60 characters.');
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, 'Enter a valid email address.');
    if (password.length < 8 || password.length > 200) throw new HttpError(400, 'Use a password of 8 to 200 characters.');
    const taken = () => new HttpError(409, 'An account with that email already exists. Log in instead.');
    if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) throw taken();
    const hash = await hashPassword(password);
    let id;
    try {
      id = db.prepare('INSERT INTO users (first_name, last_name, email, password_hash, created_at) VALUES (?, ?, ?, ?, ?)')
        .run(firstName, lastName, email, hash, Date.now()).lastInsertRowid;
    } catch (error) {
      if (String(error.message).includes('UNIQUE')) throw taken();
      throw error;
    }
    startSession(req, res, id);
    res.status(201).json(me(db.prepare('SELECT * FROM users WHERE id = ?').get(id)));
  });

  router.post('/auth/login', async (req, res) => {
    const email = String(req.body.email ?? '').trim().toLowerCase();
    const password = String(req.body.password ?? '').slice(0, 200);
    const key = `${req.ip}|${email}`;
    const record = failures.get(key);
    const live = record && record.until > Date.now() ? record : null;
    if (live && live.count >= MAX_FAILURES) {
      throw new HttpError(429, 'Too many attempts. Wait 15 minutes, then try again.');
    }
    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    decoy ??= hashPassword(randomToken());
    const ok = await verifyPassword(password, user?.password_hash ?? (await decoy));
    if (!user || !ok) {
      if (failures.size > 5000) failures.clear();
      const next = live ?? { count: 0, until: Date.now() + WINDOW };
      next.count += 1;
      failures.set(key, next);
      throw new HttpError(401, 'That email and password don’t match.');
    }
    failures.delete(key);
    startSession(req, res, user.id);
    res.json(me(user));
  });

  router.post('/auth/logout', (req, res) => {
    endSession(req, res);
    res.json({ user: null });
  });

  return { router, identify, requireUser };
}
