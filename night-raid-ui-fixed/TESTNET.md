# Deploy: Vercel + Upstash (testnet only)

1. In Vercel, import the GitHub repo with Root Directory `night-raid-ui-fixed`.
2. Storage -> add Upstash for Redis (free plan) and connect it to the project.
3. In the Codespace, put the database's KV_REST_API_URL and KV_REST_API_TOKEN in `.env`.
4. `npm install`, `bash setup-token.sh`, `npm run seed`.
5. Copy CONTRACT_ID, TOKEN_ID, SERVER_SECRET and ISSUER_SECRET from `.env` into Vercel's
   Environment Variables (not HOUSE_SECRET), then redeploy.

The server believes the browser's win/loss report and cannot check that a builder beat their own vault.
