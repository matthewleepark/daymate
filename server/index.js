// Starts the Daymate server:  npm start
//
// Settings (all optional) can live in a .env file next to package.json:
//   PORT=3000
//   ANTHROPIC_API_KEY=sk-ant-...     turns on the AI photo and sentence reader
//   DAYMATE_AI_MODEL=claude-opus-5-5
//   DAYMATE_DB=data/daymate.db
//   SECURE_COOKIES=1                 force Secure cookies (auto when the request is HTTPS)
//   TRUST_PROXY=1                    behind nginx/Caddy: trust X-Forwarded-For/-Proto/-Host
//   PUBLIC_ORIGIN=https://daymate.example.com   the address families use (for the CSRF check)
//   PUSH=0                           turn push notifications off (on by default)
//   VAPID_CONTACT=mailto:you@example.com   contact address sent with push messages
//   GOOGLE_CLIENT_ID=...  GOOGLE_CLIENT_SECRET=...   one-tap Google Calendar and Gmail

import http from 'node:http';
import { networkInterfaces } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { openDatabase } from './db.js';
import { createAssistant } from './assistant.js';
import { createApp } from './app.js';
import { loadOrCreateVapidKeys, createPusher } from './push.js';
import { startScheduler } from './notify.js';
import { createConnections } from './connections.js';
import { loadOrCreateSecretKey, createVault } from './secrets.js';

const here = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(here, '..');

try {
  process.loadEnvFile(resolve(projectRoot, '.env'));
} catch {
  // No .env file: that's fine, defaults are used.
}

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const DB_FILE = resolve(projectRoot, process.env.DAYMATE_DB || 'data/daymate.db');

const repo = openDatabase(DB_FILE);
repo.deleteExpiredSessions();
const assistant = createAssistant(process.env);
const pushOn = process.env.PUSH !== '0';
const pusher = createPusher({
  keys: pushOn ? loadOrCreateVapidKeys(resolve(dirname(DB_FILE), 'vapid.json')) : null,
  contact: process.env.VAPID_CONTACT || 'mailto:daymate@example.com',
  repo,
});
const connections = createConnections({
  repo,
  vault: createVault(loadOrCreateSecretKey(resolve(dirname(DB_FILE), 'secret.key'))),
  assistant,
  pusher,
  google: { clientId: process.env.GOOGLE_CLIENT_ID, clientSecret: process.env.GOOGLE_CLIENT_SECRET },
});
const stopConnections = connections.start();
const app = createApp({
  repo,
  assistant,
  pusher,
  connections,
  webRoot: resolve(projectRoot, 'web'),
  secureCookies: process.env.SECURE_COOKIES === '1',
  trustProxy: process.env.TRUST_PROXY === '1',
  publicOrigin: process.env.PUBLIC_ORIGIN || null,
});
const stopScheduler = startScheduler({ repo, pusher });

const server = http.createServer(app);
server.listen(PORT, HOST, () => {
  const lan = Object.values(networkInterfaces())
    .flat()
    .filter((n) => n && n.family === 'IPv4' && !n.internal)
    .map((n) => `http://${n.address}:${PORT}`);
  console.log('\n  Daymate is running');
  console.log(`  On this computer:   http://localhost:${PORT}`);
  for (const url of lan) console.log(`  On your Wi-Fi:      ${url}`);
  console.log(`  Database:           ${DB_FILE}`);
  console.log(`  AI reader:          ${assistant.ai ? `on (${assistant.model})` : 'off (add ANTHROPIC_API_KEY to .env to turn it on)'}`);
  console.log(`  Reminders (push):   ${pusher.enabled ? 'on' : 'off'}`);
  console.log(`  Google sign-in:     ${connections.googleOn ? 'on (Calendar and Gmail)' : 'off (calendar links still work; add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to .env for one-tap Google)'}\n`);
});

function shutdown() {
  stopScheduler();
  stopConnections();
  server.close(() => {
    repo.close();
    process.exit(0);
  });
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
