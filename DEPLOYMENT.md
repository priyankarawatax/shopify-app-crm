# Phase 2 Deployment

1. Back up MySQL and test `20261124090000_phase2_integrations` against a staging copy.
2. Configure all variables in `.env.example`, especially a stable `INTEGRATION_ENCRYPTION_KEY`. Losing it makes stored connector secrets unreadable.
3. Run `npm run prisma:deploy`, then `npm run build`.
4. Deploy to Netlify. `daily-sync` runs at 02:15 UTC and `monthly-sync` at 03:30 UTC on day one.
5. Configure each app backend reconciliation URL and bearer token. Netlify free-tier execution limits require bounded batches; app outboxes should retain unprocessed work for the next invocation.
6. Monitor `SyncJob`, `IntegrationEvent`, function logs, MySQL connections, and the Integration Management page.

Scheduled functions do not directly query arbitrary Shopify stores. They ask each connected app backend to reconcile its own authenticated records. Large installations may require a durable external queue or paid/background execution beyond free-tier limits.
