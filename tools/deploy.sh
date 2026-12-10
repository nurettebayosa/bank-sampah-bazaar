#!/usr/bin/env sh
# Deploy built production sites to Vercel: sh tools/deploy.sh [site ...]
# Each site is its own Vercel project, bazaar-<site>, so each has its own origin.
set -e
cd "$(dirname "$0")/.."
SITES=${*:-"induk melati berkah lestari setor"}
VC="npx --yes vercel@latest"
for site in $SITES; do
  dir="dist/prod/$site"
  link=".vercel-links/$site"
  if [ -f "$link/project.json" ]; then
    mkdir -p "$dir/.vercel" && cp "$link/project.json" "$dir/.vercel/project.json"
  else
    (cd "$dir" && $VC project add "bazaar-$site" >/dev/null 2>&1 || true; $VC link --yes --project "bazaar-$site" >/dev/null)
    mkdir -p "$link" && cp "$dir/.vercel/project.json" "$link/project.json"
  fi
  url=$(cd "$dir" && $VC deploy --prod --yes 2>/dev/null | tail -1)
  echo "$site -> $url"
done
