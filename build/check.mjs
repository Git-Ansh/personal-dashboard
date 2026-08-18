#!/usr/bin/env node
/* Pre-publish guard. Run before pushing or deploying.
 * FAIL  = would leak private data if published. Stop.
 * WARN  = fine locally, but must never be published.                    */
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { execSync } from 'node:child_process';

let fail = 0, warn = 0;
const BAD  = m => { console.error(`✗ FAIL  ${m}`); fail++; };
const WARN = m => { console.warn (`! WARN  ${m}`); warn++; };
const OK   = m => console.log     (`✓ ok    ${m}`);

const sh = c => { try { return execSync(c, { encoding: 'utf8' }); } catch { return ''; } };

/* ── 1. is anything sensitive tracked by git? ─────────────────────── */
let tracked = [], inRepo = false;
try {
  execSync('git rev-parse --git-dir', { stdio: 'ignore' });
  inRepo = true;
  tracked = sh('git ls-files').split('\n').filter(Boolean);
} catch { console.log('·       not a git repo yet — skipping git checks'); }

if (inRepo) {
  const snap = tracked.filter(f =>
    /^data\/.*\.json$/.test(f) && !f.endsWith('example.snapshot.json'));
  snap.length ? BAD(`real snapshot data is tracked by git: ${snap.join(', ')}`)
              : OK('no real snapshot data tracked by git');

  const dist = tracked.filter(f => f.startsWith('dist/'));
  dist.length ? BAD(`dist/ is tracked by git: ${dist.join(', ')}`)
              : OK('dist/ is not tracked by git');

  // History matters as much as HEAD — a deleted file is still readable.
  const hist = sh('git log --all --diff-filter=A --name-only --pretty=format:')
    .split('\n').filter(Boolean)
    .filter(f => (/^data\/.*\.json$/.test(f) && !f.endsWith('example.snapshot.json'))
              || f.startsWith('dist/'));
  [...new Set(hist)].length
    ? BAD(`sensitive paths exist in git HISTORY (removing them now is not enough — history must be rewritten): ${[...new Set(hist)].join(', ')}`)
    : OK('no sensitive paths in git history');
}

/* ── 2. built artefacts ───────────────────────────────────────────── */
const MARKERS = ['@gmail.com', 'anthropic', 'savaari', 'to.indeed.com', 'brock', 'borealis'];
if (existsSync('dist')) {
  for (const f of readdirSync('dist').filter(f => f.endsWith('.html'))) {
    const h = readFileSync(`dist/${f}`, 'utf8').toLowerCase();
    const isPlain = /data-mode="plain"/.test(h);
    const hits = MARKERS.filter(m => h.includes(m));

    if (!isPlain) {
      /"ct"\s*:/.test(h) ? OK(`dist/${f} is encrypted`)
                         : BAD(`dist/${f} claims encrypted mode but carries no ciphertext`);
      if (hits.length) BAD(`dist/${f} is encrypted but still leaks in cleartext: ${hits.join(', ')}`);
    } else if (hits.length) {
      // Untracked plain builds are the expected local workflow — warn, don't fail.
      const isTracked = tracked.includes(`dist/${f}`);
      const msg = `dist/${f} is a PLAIN build containing private data (${hits.join(', ')})`;
      isTracked ? BAD(`${msg} and is tracked by git`)
                : WARN(`${msg} — local use only, never upload this file`);
    } else {
      OK(`dist/${f} is plain but carries no private markers (demo build)`);
    }
  }
}

/* ── 3. passphrase must not be in a tracked file ──────────────────── */
if (inRepo) {
  const offenders = [];
  for (const f of tracked) {
    let text;
    try { text = readFileSync(f, 'utf8'); } catch { continue; }
    for (const line of text.split('\n')) {
      const m = line.match(/DASHBOARD_PASSPHRASE\s*=\s*(['"]?)([^'"\s]*)\1/);
      if (!m) continue;
      const val = m[2];
      // Placeholders and doc examples are fine; a real-looking secret is not.
      const placeholder = !val || /^[<'"]/.test(val) || /^[…\.]+$/.test(val)
                        || val.length < 8 || /^\$\{?[A-Z_]+\}?$/.test(val);
      if (!placeholder) offenders.push(`${f}: ${val.slice(0, 4)}…`);
    }
  }
  offenders.length ? BAD(`a real passphrase appears in tracked files: ${offenders.join(', ')}`)
                   : OK('no passphrase literal in tracked files');
}

console.log(fail ? `\n${fail} failure(s), ${warn} warning(s). DO NOT PUBLISH.`
                 : `\nAll checks passed${warn ? ` (${warn} warning(s) — local-only files present)` : ''}.`);
process.exit(fail ? 1 : 0);
