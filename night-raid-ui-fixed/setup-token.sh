#!/usr/bin/env bash
# Creates the TUSD test token, redeploys the pot contract with it and writes .env.
# Testnet only. Needs the deployer, server and builder identities.
set -euo pipefail
cd "$(dirname "$0")"
net=(--network testnet)
stellar keys address issuer >/dev/null 2>&1 || stellar keys generate issuer "${net[@]}" --fund
ASSET="TUSD:$(stellar keys address issuer)"
stellar tx new change-trust --source-account builder --line "$ASSET" "${net[@]}"
TOKEN=$(stellar contract id asset --asset "$ASSET" "${net[@]}")
stellar contract asset deploy --asset "$ASSET" --source-account issuer "${net[@]}" || echo "Token already deployed"
stellar contract invoke --id "$TOKEN" --source-account issuer "${net[@]}" -- mint --to "$(stellar keys address builder)" --amount 10000000000
(cd ../night-raid-pot && stellar contract build)
POT=$(stellar contract deploy --wasm ../night-raid-pot/target/wasm32v1-none/release/night_raid_pot.wasm \
  --source-account deployer "${net[@]}" -- --server "$(stellar keys address server)" --token "$TOKEN" --timeout 900)
[ -f .env ] && cp .env .env.old
KEEP=$(grep -E '^(UPSTASH|KV)_' .env 2>/dev/null || true)
printf 'CONTRACT_ID=%s\nTOKEN_ID=%s\nSERVER_SECRET=%s\nHOUSE_SECRET=%s\nISSUER_SECRET=%s\n' \
  "$POT" "$TOKEN" "$(stellar keys secret server)" "$(stellar keys secret builder)" "$(stellar keys secret issuer)" > .env
[ -n "$KEEP" ] && echo "$KEEP" >> .env
rm -f server/data.json # old vaults belong to the old contract
echo "Done. New contract: $POT"
