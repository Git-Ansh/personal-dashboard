# personal-dashboard

A single-file personal dashboard: deploy health, job pipeline, and inbox triage.
Built as a static HTML file with the data baked in. **No backend, no server, no
runtime API calls.** The page cannot update itself — it is regenerated and
replaced on a schedule.

```
src/template.html   page shell (gate + mount points)
src/styles.css      all styling, light + dark
src/app.js          renders the snapshot; handles filters, theme, decryption
build/build.mjs     inlines everything into one HTML file
build/check.mjs     pre-publish guard — run this before pushing or deploying
data/snapshot.json  THE REAL DATA. gitignored. never commit this.
data/example.snapshot.json   safe placeholder data, committed, used for demos
```

## Build

```bash
npm run build            # dist/index.plain.html — readable data, LOCAL USE ONLY
npm run build:encrypted  # dist/index.html       — AES-256-GCM, safe(r) to publish
npm run build:demo       # dist/demo.html        — placeholder data, safe to publish
npm run check            # refuses to pass if a build would leak private data
```

Encrypted builds read the passphrase from the environment and never write it anywhere:

```bash
DASHBOARD_PASSPHRASE='<long random passphrase>' npm run build:encrypted
```

## The important part

`data/snapshot.json` contains email subjects and senders, billing state, a
booking reference, private repository names, commit SHAs, and a complete record
of what jobs you are looking at. Treat it like a password file.

`.gitignore` excludes `data/*.json` and `dist/` so it cannot be committed by
accident, and `npm run check` fails loudly if either ever gets staged. Run
`npm run check` before every push.

**Do not publish `dist/index.plain.html` anywhere.** Publish either the
encrypted build or the demo build. See [`docs/SECURITY.md`](docs/SECURITY.md)
for what the encryption actually protects against — and what it does not, and
[`docs/DEPLOYING.md`](docs/DEPLOYING.md) for how the real dashboard is hosted.
