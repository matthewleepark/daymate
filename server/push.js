// Web push: sends notifications to phones and computers that opted in.
//
// How it works, in plain English:
//   1. The server owns a VAPID key pair (made once, saved in data/vapid.json).
//      The public half tells browsers "notifications from this key are Daymate".
//   2. When a person taps "Turn on reminders", their browser gives us a
//      subscription (a URL at Apple/Google/Mozilla plus two encryption keys).
//      We store it against that family member.
//   3. To notify someone, we encrypt a small JSON message with their keys and
//      POST it to that URL. The browser wakes the service worker (web/sw.js),
//      which shows the notification. We never see whether they read it.
//   4. If the push service answers 404 or 410, the subscription is dead
//      (uninstalled app, revoked permission) and we delete it.

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import * as webpush from 'web-push';

export function loadOrCreateVapidKeys(file) {
  try {
    const keys = JSON.parse(readFileSync(file, 'utf8'));
    if (keys.publicKey && keys.privateKey) return keys;
  } catch {
    // first run
  }
  const keys = webpush.generateVAPIDKeys();
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(keys, null, 2), { mode: 0o600 });
  return keys;
}

/**
 * @param {object} opts
 * @param {{publicKey:string, privateKey:string}|null} opts.keys  null disables sending
 * @param {string} opts.contact  mailto: or https: address required by the push services
 */
export function createPusher({ keys, contact, repo, log = console }) {
  const enabled = Boolean(keys);
  if (enabled) webpush.setVapidDetails(contact, keys.publicKey, keys.privateKey);

  return {
    enabled,
    publicKey: enabled ? keys.publicKey : null,

    /** Send one message to every device a member has. Returns how many were delivered. */
    async sendToMember(memberId, payload) {
      if (!enabled) return 0;
      const subs = repo.pushSubscriptionsFor(memberId);
      let delivered = 0;
      await Promise.all(subs.map(async (sub) => {
        try {
          await webpush.sendNotification(sub, JSON.stringify(payload), { TTL: 60 * 60, urgency: 'high' });
          delivered++;
        } catch (err) {
          if (err.statusCode === 404 || err.statusCode === 410) {
            repo.deletePushSubscription(sub.endpoint); // this device is gone
          } else {
            log.warn(`[push] failed (${err.statusCode || err.code || 'error'}) for member ${memberId}`);
          }
        }
      }));
      return delivered;
    },
  };
}
