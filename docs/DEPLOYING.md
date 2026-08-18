# Deploying the real dashboard

Verified against Vercel's docs on 18 Aug 2026. Re-check before relying on it —
plan boundaries move.

## The constraint on the Hobby plan

Vercel's Deployment Protection splits into a *method* and a *scope*:

| | Availability |
|---|---|
| **Vercel Authentication** (method) | **all plans, including Hobby** |
| Password Protection (method) | Enterprise, or a $150/mo add-on on Pro |
| Trusted IPs / Passport (methods) | Enterprise |
| **Standard Protection** (scope — everything **except** production domains) | **all plans, including Hobby** |
| All Deployments (scope — production included) | Pro and Enterprise only |

Vercel states it plainly: on Hobby, Vercel Authentication with Standard
Protection is available, but **the production domain stays publicly
accessible**. Protecting production needs Pro or Enterprise.

## What this means

**Never deploy this project to the production target on Hobby.** A production
deployment is public, full stop, and no setting on your plan changes that.

Deploy to **preview** instead. Preview and generated deployment URLs *are*
covered by Standard Protection, so with Vercel Authentication enabled they
require a logged-in Vercel account with access to the team. That gives you the
one thing encryption on a public host cannot: **revocation**. Remove access and
the URL dies immediately, with no re-encryption and no stale copies still
readable.

The branch alias URL — `<project>-git-<branch>-<team>.vercel.app` — is stable
across deploys, so you get a permanent bookmark rather than a new URL each day.

## Setup, in order

1. **Create the project** in the Vercel dashboard. (The API token used by the
   Claude connector returns `403 forbidden: You don't have permission to create
   a project`, so this step is manual.)

2. **Turn protection on *before* deploying any real data.**
   Project → Settings → Deployment Protection →
   - Method: **Vercel Authentication**
   - Scope: **Standard Protection**

3. **Verify it is actually on.** Open a preview URL in a private window while
   logged out. You must be redirected to a Vercel login. If the page renders,
   stop — protection is not active.

4. **Only then deploy real data**, and only to preview:

   ```bash
   npm run check          # must pass
   npm run build          # dist/index.plain.html
   npm run deploy         # preview target; refuses --prod
   ```

## If you later upgrade to Pro

Switch the scope to **All Deployments** and you can use a real production
domain safely. Password Protection is still a separate $150/mo add-on and is
almost certainly not worth it here — Vercel Authentication already restricts
access to you.

## Why not GitHub Pages

Pages sites are publicly readable even from a private repository on Free and
Pro. Access-controlled Pages is Enterprise Cloud only. Use Pages for the demo
build (`npm run build:demo`) and nothing else.
