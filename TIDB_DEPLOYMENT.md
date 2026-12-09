# TiDB Cloud production migration

## Why the original migration failed

`20261124090000_phase2_integrations` originally modified `BillingTransaction.appId`
and `BillingTransaction.storeId` and also used those columns in new indexes and
foreign keys in the same `ALTER TABLE`. TiDB rejects multiple schema operations
on the same object in one statement with error 8200. The migration now uses one
schema change per `ALTER TABLE`. The same fix is applied to
`WalletLedger.idempotencyKey`.

## Important production safety note

The legacy migration `20261208140000_bigint_ids_and_store_domains` intentionally
drops and recreates all CRM tables. It was created for an explicitly approved
local reset and must not run against a production database that must retain data.

For the first TiDB production deployment, use the separate baseline in
`prisma/tidb/migrations`. It creates the current schema directly and contains no
`DROP`, `DELETE`, or data reset statement.

## Inspect the partially migrated database

Run `scripts/tidb-inspect-partial.sql` in the TiDB Cloud SQL editor. It is
read-only. Keep the results, especially the table row counts and the failed row
from `_prisma_migrations`.

If any business table has rows, do not discard the database and do not run the
legacy migration chain. A data-copy migration must be prepared from those exact
row counts and schemas.

## Recommended safe deployment for an empty first-production database

Leave the partially migrated database untouched. In the TiDB Cloud SQL editor,
create a new logical database:

```sql
CREATE DATABASE `referral_crm_prod_v2`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;
```

Change only the database-name segment of `DATABASE_URL` to
`referral_crm_prod_v2`, retaining the TiDB host, credentials and TLS parameters.
Then run:

```powershell
npm ci
npx prisma validate --schema prisma/tidb/schema.prisma
npm run prisma:deploy:tidb
npm run prisma:status:tidb
npx prisma generate --schema prisma/schema.prisma
npm run build
```

Expected status: `Database schema is up to date!`

After setting the same `DATABASE_URL` and all other secrets in Netlify, use:

```text
Build command: npm run build
Publish directory: dist
Functions directory: netlify/functions
```

The baseline should be deployed once before the first Netlify production build.
Future schema changes must be added under `prisma/tidb/migrations` and generated
against `prisma/tidb/schema.prisma`.

## Query-7 continuation (diagnostic recovery only)

`scripts/tidb-phase2-recovery.sql` contains the statements after the failed
query 7, split for TiDB. It does not contain `DROP` or `DELETE`. Do not execute it
unless the inspection proves that queries 1-6 succeeded, none of the continuation
objects exist, and all four BillingTransaction NULL counts are zero.

Even after that continuation, do not run `npm run prisma:deploy` on this database:
the later legacy reset migration is destructive. Use the TiDB baseline approach
above, or prepare a dedicated data-copy migration if the partial database already
contains business data.
