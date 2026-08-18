# Security notes

## What is in the data

`data/snapshot.json` holds, at minimum:

- unread email subjects, senders and one-line summaries
- billing state, including which payments failed and when
- a travel booking reference
- private repository names, branch names, commit SHAs and authors
- the full list of jobs being considered, with fit assessments

The job-search history is the most sensitive item. A current or prospective
employer finding that page is a concrete, non-theoretical harm.

## The central problem with GitHub Pages

**GitHub Pages sites are publicly readable, including from private
repositories,** on Free and Pro accounts. Making the repository private does
not make the published site private. Access-controlled Pages is a GitHub
Enterprise Cloud feature.

So the choice is not "public repo vs private repo". It is:

1. don't publish the real data at all, or
2. publish it encrypted, or
3. publish somewhere that can actually authenticate a viewer.

An obscure URL is not option 4. Pages URLs are predictable
(`<user>.github.io/<repo>`), they appear in certificate transparency logs, and
`<meta name="robots">` is a request that only well-behaved crawlers honour.

## What encrypted mode does

`npm run build:encrypted` produces a file where the entire snapshot is
AES-256-GCM ciphertext. The key is derived from your passphrase with
PBKDF2-SHA256 at 600,000 iterations, using a random 16-byte salt and a random
12-byte IV per build. Decryption happens in the browser via WebCrypto. The
passphrase is never transmitted and never stored in the file.

Verified properties of the encrypted build:

- no plaintext markers survive (checked against a marker list in `build/check.mjs`)
- the page makes zero network requests, verified in a headless browser
- a wrong passphrase fails closed — the app never renders

## What encrypted mode does NOT protect against

Be clear-eyed about this:

- **Offline brute force.** The ciphertext is public. An attacker downloads it
  once and attacks it forever at full speed, with no rate limiting and no way
  for you to revoke it. 600k PBKDF2 iterations raises the cost per guess; it
  does not save a weak passphrase. Use a long random passphrase from a
  generator, not something memorable.
- **Retroactive exposure.** Anyone who saved the file keeps the ciphertext
  forever. If the passphrase leaks later, every past snapshot they archived
  becomes readable. Rotating the passphrase does not un-publish old builds.
- **Metadata.** File size, update frequency, and the repository's commit
  timestamps are visible to everyone regardless.
- **Anything already in git history.** If a plain build or a real snapshot is
  ever committed, deleting it in a later commit does not remove it. The history
  has to be rewritten and the remote force-pushed, and any fork or clone made
  in the meantime still has it.

## Recommended posture

Ranked, most to least defensible:

1. **Host behind real authentication.** On Vercel's Hobby plan this means
   Vercel Authentication + Standard Protection, deployed to the **preview**
   target — see [DEPLOYING.md](DEPLOYING.md). Free, and it gives you
   revocation, which encryption on a public host cannot. This is the chosen
   approach for this project.
2. **Don't publish it.** The dashboard is delivered directly every day and
   persists privately. A public URL adds convenience, not capability.
3. **Publish the encrypted build** with a long random passphrase, accepting the
   offline-brute-force and retroactive-exposure trade-offs above. Reasonable
   only if options 1 and 2 are both unavailable.
4. **Publish the demo build** (`npm run build:demo`) with placeholder data.

Option 4 composes with 1: the repository and a working demo stay public and
portfolio-friendly, while the real data sits behind authentication.

## The trap to avoid

On Hobby, a **production** deployment is public and cannot be protected — only
preview and generated deployment URLs fall under Standard Protection. Running
`vercel --prod` on this project would publish your inbox and job search to an
open URL. `npm run deploy` refuses to do it; do not work around that.

## Before every push

```bash
npm run check
```

It fails if a real snapshot is tracked, if `dist/` is tracked, if a plain build
containing private markers exists, or if a passphrase appears in a tracked file.
