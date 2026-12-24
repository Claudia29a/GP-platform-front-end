// [unit] Extra feature nr 4, teacher's feedback (chaos engineering): the weekly chaos experiments (back-end chaos.yml)
// found on 24 December 2026 that with a service stopped, nginx let a user wait 39 s for an error (its default connect
// timeout is 60 s). The connection to a service must fail within seconds. The read timeout stays long on purpose: Azure
// holds a request while a stopped-to-zero app starts (a cold start), and the Messaging Service waits up to 30 s for the
// Intake Service.
// Run: node --test "scripts/*.test.mjs"
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const MAX_CONNECT_SECONDS = 5;
const MIN_READ_SECONDS = 35; // the Messaging Service's 30 s for the Intake Service, plus a margin

const template = readFileSync(join(import.meta.dirname, '..', 'nginx', 'default.conf.template'), 'utf8');

const seconds = (directive) =>
  [...template.matchAll(new RegExp(`${directive}\\s+(\\d+)s;`, 'g'))].map((m) => Number(m[1]));

test('[unit] the front-end proxies to the services', () => {
  assert.ok((template.match(/proxy_pass /g) ?? []).length >= 3);
});

test('[unit] a connection to a stopped service fails within seconds', () => {
  const found = seconds('proxy_connect_timeout');
  assert.ok(found.length > 0, 'no proxy_connect_timeout: nginx waits 60 s');
  for (const value of found) assert.ok(value <= MAX_CONNECT_SECONDS, `proxy_connect_timeout ${value}s`);
});

test('[unit] a slow answer still has time (cold start, Messaging waiting for Intake)', () => {
  for (const value of seconds('proxy_read_timeout')) assert.ok(value >= MIN_READ_SECONDS, `proxy_read_timeout ${value}s`);
});
