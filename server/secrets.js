// Encrypting what gives access to someone's calendar or email.
//
// A private calendar link, or a Google refresh token, is as good as a password.
// They are stored encrypted (AES-256-GCM) with a key kept in data/secret.key,
// outside the database, so a copy of the database alone reveals nothing.

import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export function loadOrCreateSecretKey(file) {
  try {
    const key = Buffer.from(readFileSync(file, 'utf8').trim(), 'base64');
    if (key.length === 32) return key;
  } catch {
    // first run
  }
  const key = randomBytes(32);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, key.toString('base64'), { mode: 0o600 });
  return key;
}

export function createVault(key) {
  if (!Buffer.isBuffer(key) || key.length !== 32) throw new Error('secret key must be 32 bytes');
  return {
    seal(text) {
      if (text == null) return null;
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', key, iv);
      const data = Buffer.concat([cipher.update(String(text), 'utf8'), cipher.final()]);
      return `v1:${iv.toString('base64')}:${cipher.getAuthTag().toString('base64')}:${data.toString('base64')}`;
    },
    open(sealed) {
      if (!sealed) return null;
      const [v, iv, tag, data] = String(sealed).split(':');
      if (v !== 'v1') return null;
      try {
        const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64'));
        decipher.setAuthTag(Buffer.from(tag, 'base64'));
        return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString('utf8');
      } catch {
        return null; // wrong key or tampered: treat as missing
      }
    },
  };
}
