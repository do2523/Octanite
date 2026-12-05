import express, { Router } from 'express';
import { academicRoutes } from './academic.js';
import { createAuth } from './auth.js';
import { calendarRoutes } from './calendar.js';
import { HttpError } from './errors.js';
import { financeRoutes } from './finance.js';
import { createGoogle } from './google.js';
import { createPlaid } from './plaid.js';
import { plannerRoutes } from './planner.js';
import { createVault } from './security.js';

export function createApp({
  db, secret, appUrl, googleClientId, googleClientSecret, fetchImpl,
  plaidClientId, plaidSecret, plaidEnv, plaidFetch,
}) {
  const app = express();
  app.disable('x-powered-by');

  app.use((_req, res, next) => {
    res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin' });
    next();
  });

  const vault = createVault(secret);
  const google = createGoogle({
    db, vault, appUrl, fetchImpl,
    clientId: googleClientId, clientSecret: googleClientSecret,
  });
  const auth = createAuth({ db, secureCookies: appUrl.startsWith('https:'), googleStatus: google.status });

  const plaid = createPlaid({
    db, vault, clientId: plaidClientId, secret: plaidSecret, environment: plaidEnv || undefined, fetchImpl: plaidFetch,
  });

  const api = Router();
  api.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    // A custom header can't be sent cross-site without CORS approval, which blocks forged requests.
    if (!['GET', 'HEAD'].includes(req.method) && req.get('x-ocanite') !== '1') {
      throw new HttpError(403, 'Request blocked. Reload the page and try again.');
    }
    next();
  });
  api.use(express.json({ limit: '32kb' }));
  api.use((req, _res, next) => { req.body ??= {}; next(); });
  api.use(auth.identify);
  api.use(auth.router);
  api.use(google.router);
  api.use(plannerRoutes({ db, requireUser: auth.requireUser }));
  api.use(academicRoutes({ db, requireUser: auth.requireUser }));
  api.use(financeRoutes({ db, plaid, requireUser: auth.requireUser }));
  api.use(calendarRoutes({ db, google, requireUser: auth.requireUser }));
  api.use(() => { throw new HttpError(404, 'Not found.'); });
  api.use((error, _req, res, _next) => {
    const status = error.status ?? 500;
    if (!(error instanceof HttpError) && status >= 500) console.error(error);
    const message = error instanceof HttpError ? error.message
      : status < 500 ? 'That request couldn’t be read.' : 'Something went wrong on our side. Try again.';
    res.status(status).json({ error: message, code: error.code });
  });

  app.use('/api', api);
  return app;
}
