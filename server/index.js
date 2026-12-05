import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { createApp } from './app.js';
import { openDatabase } from './db.js';
import { loadSecret } from './security.js';
import { serveBuild } from './static.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const envFile = join(root, '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

const dev = process.argv.includes('--dev');
const port = Number(process.env.PORT) || 3000;
const host = process.env.HOST || 'localhost';
const appUrl = (process.env.APP_URL || `http://localhost:${port}`).replace(/\/$/, '');
const dataDir = resolve(root, process.env.DATA_DIR || 'data');

const app = createApp({
  db: openDatabase(join(dataDir, 'ocanite.db')),
  secret: loadSecret(join(dataDir, 'secret.key'), process.env.APP_SECRET),
  appUrl,
  googleClientId: process.env.GOOGLE_CLIENT_ID,
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET,
  plaidClientId: process.env.PLAID_CLIENT_ID,
  plaidSecret: process.env.PLAID_SECRET,
  plaidEnv: process.env.PLAID_ENV,
});
const server = createServer(app);

if (dev) {
  const { createServer: createVite } = await import('vite');
  const vite = await createVite({ root, server: { middlewareMode: true, hmr: { server } } });
  app.use(vite.middlewares);
} else {
  const dist = join(root, 'dist');
  if (!existsSync(join(dist, 'index.html'))) {
    console.error('No build found. Run "npm run build" first.');
    process.exit(1);
  }
  serveBuild(app, express, dist);
}

server.listen(port, host, () => {
  console.log(`Ocanite is running at ${appUrl}`);
  if (!process.env.GOOGLE_CLIENT_ID) {
    console.log('Google Calendar is off until GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are set (see README.md).');
  }
});
