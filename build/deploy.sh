#!/usr/bin/env bash
# Deploy to Vercel's PREVIEW target only.
#
# On the Hobby plan a production deployment is publicly accessible and cannot be
# protected (see docs/DEPLOYING.md). This script refuses to make one.
set -euo pipefail

for a in "$@"; do
  if [[ "$a" == "--prod" || "$a" == "--production" ]]; then
    echo "✗ Refusing to deploy to production." >&2
    echo "  On Hobby, production URLs are public and Deployment Protection cannot cover them." >&2
    echo "  Deploy to preview instead, or upgrade to Pro and set scope to All Deployments." >&2
    exit 1
  fi
done

echo "→ running pre-publish checks"
node build/check.mjs

echo "→ deploying to preview"
npx vercel deploy "$@"

cat <<'MSG'

Done. Before you trust that URL, verify protection is live:
  open it in a private window while logged out — you must hit a Vercel login.
If the dashboard renders instead, protection is OFF. Fix it before sharing.
MSG
