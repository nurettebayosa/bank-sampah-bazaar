#!/usr/bin/env sh
# Build every Bazaar site for one env: sh tools/build_all.sh local|prod
set -e
ENV=${1:-local}
cd "$(dirname "$0")/.."
for bank in melati berkah lestari induk; do node tools/make_bank.mjs sites/$bank.json --env "$ENV" | grep -E "ERROR|WARN|Built"; done
node tools/make_setor.mjs --env "$ENV" | grep -E "ERROR|WARN|Built"
