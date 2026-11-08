// Starts the Daymate server:  npm start
//
// Settings (all optional) can live in a .env file next to package.json:
//   PORT=3000
//   ANTHROPIC_API_KEY=sk-ant-...     turns on the AI photo and sentence reader
//   DAYMATE_AI_MODEL=claude-opus-5-5
//   DAYMATE_DB=data/daymate.db
//   SECURE_COOKIES=1                 set when serving over HTTPS

import http from 'node:http';
import { networkInterfaces } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { openDatabase } from './db.js';
import { createAssistant } from './assistant.js';
import { createApp } from './app.js';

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
const app = createApp({
  repo,
  assistant,
  webRoot: resolve(projectRoot, 'web'),
  secureCookies: process.env.SECURE_COOKIES === '1',
});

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
  console.log(`  AI reader:          ${assistant.ai ? `on (${assistant.model})` : 'off (add ANTHROPIC_API_KEY to .env to turn it on)'}\n`);
});

function shutdown() {
  server.close(() => {
    repo.close();
    process.exit(0);
  });
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
