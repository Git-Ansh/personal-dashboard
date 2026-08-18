#!/usr/bin/env node
/* Build the dashboard into a single self-contained HTML file.
 *
 *   node build/build.mjs --mode plain
 *   node build/build.mjs --mode encrypted            (passphrase from DASHBOARD_PASSPHRASE)
 *   node build/build.mjs --mode plain --data data/example.snapshot.json --out dist/demo.html
 *
 * plain      → snapshot embedded as readable JSON. NEVER publish this anywhere public.
 * encrypted  → snapshot encrypted with AES-256-GCM, key derived by PBKDF2-SHA256.
 *              Safe(r) to host publicly; see docs/SECURITY.md for the exact threat model.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { webcrypto as crypto } from 'node:crypto';
import { dirname } from 'node:path';

const arg = (k, d) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : d;
};

const MODE  = arg('mode', 'plain');
const DATA  = arg('data', 'data/snapshot.json');
const ITER  = +arg('iterations', 600000);
const OUT   = arg('out', MODE === 'encrypted' ? 'dist/index.html' : 'dist/index.plain.html');

if (!['plain', 'encrypted'].includes(MODE)) {
  console.error(`✗ --mode must be "plain" or "encrypted", got "${MODE}"`);
  process.exit(1);
}

const snapshot = readFileSync(DATA, 'utf8');
JSON.parse(snapshot);                                  // fail fast on malformed data

let payload;
if (MODE === 'plain') {
  payload = snapshot;
} else {
  const pass = process.env.DASHBOARD_PASSPHRASE;
  if (!pass) {
    console.error('✗ DASHBOARD_PASSPHRASE is not set.\n' +
                  '  Encrypted builds need it, and it must never be committed.\n' +
                  '  Example:  DASHBOARD_PASSPHRASE="…" npm run build:encrypted');
    process.exit(1);
  }
  if (pass.length < 12) {
    console.error(`✗ Passphrase is ${pass.length} characters. Minimum 12, and longer is much better.\n` +
                  '  The ciphertext is public in encrypted mode, so it can be attacked offline\n' +
                  '  at full speed. Use a long random passphrase, not a memorable one.');
    process.exit(1);
  }

  const enc  = new TextEncoder();
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv   = crypto.getRandomValues(new Uint8Array(12));
  const base = await crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveKey']);
  const key  = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: ITER, hash: 'SHA-256' },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
  const ct   = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(snapshot));

  const b64 = u8 => Buffer.from(u8).toString('base64');
  payload = JSON.stringify({
    v: 1, kdf: 'PBKDF2-SHA256', iter: ITER,
    salt: b64(salt), iv: b64(iv), ct: b64(new Uint8Array(ct)),
  });
}

const html = readFileSync('src/template.html', 'utf8')
  .replace('/*__STYLES__*/', () => readFileSync('src/styles.css', 'utf8'))
  .replace('/*__APP__*/',    () => readFileSync('src/app.js', 'utf8'))
  .replace('__MODE__',       MODE)
  // </script> inside the JSON payload would close the tag early
  .replace('__PAYLOAD__',    () => payload.replace(/<\//g, '<\\/'));

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, html);

const kb = (html.length / 1024).toFixed(1);
console.log(`✓ ${OUT}  (${kb} KB, mode=${MODE}${MODE === 'encrypted' ? `, ${ITER.toLocaleString()} PBKDF2 iterations` : ''})`);
if (MODE === 'plain') {
  console.log('  ⚠ This file contains your snapshot in readable form.');
  console.log('    Do not commit it, and do not upload it to any public host.');
}
