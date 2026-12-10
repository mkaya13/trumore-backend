# Trumore Vehicle Passport Backend

TypeScript REST API for the Trumore Vehicle Passport PoC. All seeded vehicle records are deterministic, explicitly marked mock OEM data, and are not production Togg records. The default local JSON repository makes development usable without Supabase, an RPC endpoint, or deployed contracts.

## Run locally

```bash
npm install
npm run db:migrate
npm run seed
npm run dev
```

The API listens on `http://localhost:4000`; all routes are under `/api/v1`. Copy `.env.example` to `.env` to configure values. `GET /api/v1/health`, VIN lookup, previews, scoring, valuation, consent, and wallet authentication work locally. Payment verification and attestation remain explicitly pending until Arc contracts/RPC are configured; this prevents local state from being presented as blockchain proof.

## Persistence and migrations

Supabase is the only persistence source when both `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are set. The service uses the service role key only on the backend and never sends it to clients. Without both variables, the explicit fallback is `data/local.json`; no local JSON is read or written in Supabase mode.

### Supabase setup

1. Create a Supabase project and copy its Project URL to `SUPABASE_URL` and its server-only `service_role` key to `SUPABASE_SERVICE_ROLE_KEY` in `.env`.
2. In the Supabase SQL Editor, run the complete file `supabase/migrations/001_initial_schema.sql` (or run it through the Supabase CLI with `supabase db push`).
3. From this directory, run `npm run seed`. The command upserts the deterministic mock VINs and replaces their child rows, so it is safe to repeat.
4. Start the API with `npm run dev` and confirm `GET http://localhost:4000/api/v1/health` returns `persistence: "supabase"`.

`npm run db:migrate` only prepares the local fallback marker. It does not and cannot apply SQL to a remote Supabase project. Do not put `SUPABASE_SERVICE_ROLE_KEY` in frontend variables or browser code.

## API

Core routes include `POST /vehicles/lookup`, vehicle preview and history routes, wallet nonce/verify, `GET /payments/config`, `POST /payments/verify`, protected passport generation/access, consent grant/revoke, `POST /faucet/usdc`, and public passport verification. Responses use `{ success, data, error }`. Full passport data is only returned after an authenticated, verified entitlement. VINs are trimmed, uppercased, validated as 17-character VINs, and represented on-chain by `keccak256(normalizedVin)`.

## Security model

Wallet sessions use expiring nonce signatures and JWTs. Nonces are single-use. Payment verification independently checks the configured Arc Testnet chain and payment contract, successful receipt, native transaction recipient/from/value, native event token (`address(0)`), buyer, vehicle ID, event amount, and transaction replay. The default payment is `5000000000000000000` raw units (5 USDC at 18 decimals). The faucet route directs authenticated wallets to Circle's official faucet (`https://faucet.circle.com`) or `ARC_USDC_FAUCET_URL` when explicitly configured. No PII is included in blockchain payloads. Attested reports are versioned and hashed with sorted-key canonical JSON.

## Quality

```bash
npm run typecheck
npm run build
npm test
```
