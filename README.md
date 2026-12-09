# Shopify Developer Referral CRM — Phase 1

A Netlify-ready referral CRM for companies that reward Shopify developers for recommending their apps. Phase 2 adds signed per-app integration events, verified installation/subscription tracking, verified-only recurring commissions, reconciliation jobs, immutable wallet records, and manual UPI withdrawal review while preserving all Phase 1 data.

## What is implemented

- ADMIN and DEVELOPER roles enforced in every API route.
- Argon2id password hashing, opaque HTTP-only sessions, forced temporary-password change, expiry, CSRF protection, login throttling, and audit logs.
- Admin dashboard, searchable developer list, developer creation/status management, all-store view, referral approval/rejection, and Shopify app catalog.
- Developer dashboard, ownership-scoped profile and store APIs, normalized `.myshopify.com` registration, and duplicate-claim protection.
- Financial and installation empty states that never present unverified records as real.
- Prisma 6/MySQL models for users, sessions, stores, apps, referrals, installations, subscriptions, billing, commissions, wallet entries, withdrawals, and audit logs.

Phase 1 deliberately does **not** infer installations from a submitted domain, query arbitrary stores, create payable commissions, collect payment secrets, or enable withdrawals.

## Prerequisites

- Node.js 20 or 22
- npm
- An externally reachable MySQL 8-compatible database
- Netlify CLI for the integrated local frontend/functions workflow (installed as a dev dependency)

## Local setup

1. Copy `.env.example` to `.env` and replace every placeholder. Never commit `.env`.
2. Install dependencies:

   ```bash
   npm install
   ```

3. Create/apply the database migration and generate Prisma Client:

   ```bash
   npm run prisma:deploy
   npm run prisma:generate
   ```

4. Bootstrap the administrator from the environment variables:

   ```bash
   npm run bootstrap:admin
   ```

5. Start Netlify Dev (frontend and functions together):

   ```bash
   npm run dev
   ```

Open `http://localhost:8888`. `npm run dev:web` starts only Vite and is not sufficient for API calls.

## Database connectivity

Before migrating, verify that the database allows inbound connections from your computer and that TLS is configured as required by the provider. For Netlify, the database must accept connections from Netlify's runtime; Netlify functions do not have a single fixed outbound IP on the free tier.

Serverless functions can create many concurrent database connections. Prefer a provider-supplied pooled URL. If unavailable, keep `connection_limit` small (the example uses 5), monitor the database's maximum connections, and avoid high function concurrency. A free Netlify plan does not provide a database or guarantee that a third-party MySQL free tier will remain awake.

## Database changes

For development changes:

```bash
npx prisma migrate dev --name descriptive_name
```

Commit generated migration files. In deployment/CI, run `npm run prisma:deploy` in a controlled job before releasing application code. Do not run `migrate dev` from a Netlify function.

## Tests and quality checks

```bash
npm run test
npm run typecheck
npm run lint
npm run build
```

Tests cover domain normalization and duplicate-domain behavior at the schema boundary, password/account validation, role permissions, and ownership denial. Database constraints provide the final duplicate-referral guard: `ShopifyStore.shopDomain` and `Referral.storeId` are unique.

## Netlify deployment

1. Push this repository to GitHub and import it in Netlify.
2. Add all production values from `.env.example` in **Site configuration → Environment variables**. Use an HTTPS production `APP_URL`.
3. Apply Prisma migrations to the production database from a trusted local/CI environment.
4. Run the bootstrap command against production once from a trusted environment; remove `ADMIN_PASSWORD` from shared shells afterward. The command is idempotent and rotates the matching admin password.
5. Deploy. `netlify.toml` builds Vite, bundles the serverless function, redirects `/api/*`, and applies browser security headers.

Native `argon2` is externalized for Netlify's Node runtime. Deploy from a supported Node version and inspect the function bundle if changing platforms.

## Phase 2 integration boundary

Phase 2 should authenticate each owned Shopify app's server-to-server callbacks, map verified shop domains to `AppInstallation`, and idempotently ingest billing events into `BillingTransaction`. Only a verified paid transaction should produce a commission (`eligibleAmount × percentage / 100`) and corresponding wallet entry. Never accept installation or billing status from the browser.

Phase 2 is now implemented. Start with [SHOPIFY_APP_INTEGRATION.md](./SHOPIFY_APP_INTEGRATION.md), then review [BILLING_VERIFICATION.md](./BILLING_VERIFICATION.md), [COMMISSION_RULES.md](./COMMISSION_RULES.md), [SECURITY.md](./SECURITY.md), and [DEPLOYMENT.md](./DEPLOYMENT.md).
