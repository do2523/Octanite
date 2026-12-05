import { join } from 'node:path';

const POLICY = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval' https://cdn.plaid.com/link/v2/stable/link-initialize.js",
  "frame-src https://cdn.plaid.com/",
  "worker-src 'self' blob:",
  "img-src 'self' blob: data:",
  "style-src 'self' 'unsafe-inline'",
  "connect-src 'self' blob: data: https://sandbox.plaid.com https://production.plaid.com",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
].join('; ');

/** Serves the built site, sending index.html for any page route. */
export function serveBuild(app, express, dist) {
  app.use((_req, res, next) => {
    res.set('Content-Security-Policy', POLICY);
    next();
  });
  app.use(express.static(dist, { index: false }));
  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.includes('.')) return next();
    return res.sendFile(join(dist, 'index.html'));
  });
}
