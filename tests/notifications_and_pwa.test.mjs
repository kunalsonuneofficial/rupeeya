import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  DEVELOPER_CREDIT,
  filterEligiblePendingFriends,
  buildIstScheduleSlot,
  buildAutoReminderMessage,
  interpolateNotificationMessage,
} from '../src/lib/notifications.js';

test('developer credit matches exact requested string', () => {
  assert.equal(DEVELOPER_CREDIT, 'Developed by Prathmesh Dafare');
});

test('filterEligiblePendingFriends excludes admin, inactive, and zero-balance friends', () => {
  const rows = [
    { friend_id: 'a1', role: 'admin', is_active: true, pending_paise: 50000 },
    { friend_id: 'f1', role: 'friend', is_active: true, pending_paise: 15000 },
    { friend_id: 'f2', role: 'friend', is_active: true, pending_paise: 0 },
    { friend_id: 'f3', role: 'friend', is_active: false, pending_paise: 25000 },
    { friend_id: 'f4', role: 'friend', is_active: true, pending_paise: 32050 },
  ];
  const eligible = filterEligiblePendingFriends(rows);
  assert.deepEqual(eligible.map((r) => r.friend_id), ['f1', 'f4']);
});

test('buildIstScheduleSlot computes Asia/Kolkata date and unique slot key', () => {
  // 2026-12-26T03:30:00Z = 2026-12-26 09:00 AM IST
  const morningUtc = new Date('2026-12-26T03:30:00.000Z');
  const mSlot = buildIstScheduleSlot(morningUtc);
  assert.equal(mSlot.slotKey, '2026-12-26_09:00_IST');
  assert.equal(mSlot.kind, 'auto_morning');

  // 2026-12-26T12:30:00Z = 2026-12-26 06:00 PM IST
  const eveningUtc = new Date('2026-12-26T12:30:00.000Z');
  const eSlot = buildIstScheduleSlot(eveningUtc);
  assert.equal(eSlot.slotKey, '2026-12-26_18:00_IST');
  assert.equal(eSlot.kind, 'auto_evening');

  // Rollover check: 2026-12-26T19:00:00Z = 2026-12-27 00:30 AM IST
  const rolloverUtc = new Date('2026-12-26T19:00:00.000Z');
  const rSlot = buildIstScheduleSlot(rolloverUtc, 'morning');
  assert.equal(rSlot.slotKey, '2026-12-27_09:00_IST');
});

test('dynamic pending balance message formatting works accurately', () => {
  assert.equal(
    buildAutoReminderMessage(15000),
    'Your print account has an outstanding balance of ₹150. Please clear your pending payment.'
  );
  assert.equal(
    interpolateNotificationMessage('Hi, please settle {pending_amount} soon.', 24550),
    'Hi, please settle ₹245.50 soon.'
  );
});

test('Android PWA manifest.json contains standalone mode, theme color, 192 & 512 icons', () => {
  const manifest = JSON.parse(fs.readFileSync(new URL('../public/manifest.json', import.meta.url), 'utf8'));
  assert.equal(manifest.name, 'Rupeeya');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.theme_color, '#10b981');
  const sizes = manifest.icons.map((i) => i.sizes);
  assert.ok(sizes.includes('192x192'), 'Missing 192x192 icon');
  assert.ok(sizes.includes('512x512'), 'Missing 512x512 icon');
  assert.ok(fs.existsSync(new URL('../public/icon-192.png', import.meta.url)));
  assert.ok(fs.existsSync(new URL('../public/icon-512.png', import.meta.url)));
});

test('service worker handles push & notificationclick and refuses API/auth caching', () => {
  const sw = fs.readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
  assert.ok(sw.includes("addEventListener('push'"));
  assert.ok(sw.includes("addEventListener('notificationclick'"));
  assert.ok(sw.includes("url.origin !== self.location.origin"));
  assert.ok(sw.includes("request.headers.get('Authorization')"));
  assert.ok(sw.includes("'/rest/'"));
  assert.ok(sw.includes("'/auth/'"));
  assert.ok(sw.includes("'/functions/'"));
});
