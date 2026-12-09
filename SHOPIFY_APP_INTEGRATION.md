# Connecting a Shopify App Backend

The CRM cannot inspect arbitrary stores. Each owned app backend must use the reusable TypeScript connector in `integrations/shopify/` and send verified records it already owns.

## First app: exact setup

1. Apply the Phase 2 migration and deploy the CRM over HTTPS.
2. In the CRM database, identify the target `ShopifyApp.id` (for example Discount Depot). Do not use its display name as the ID.
3. As an authenticated ADMIN, create a credential once:

   ```bash
   curl -X POST https://CRM_HOST/api/admin/integrations/APP_ID/credentials \
     -H 'content-type: application/json' \
     -H 'x-csrf-token: CSRF_TOKEN' \
     -H 'cookie: referral_crm_session=SESSION_COOKIE' \
     -d '{"keyId":"discount-depot-2026-01"}'
   ```

   The response shows the secret once. Store it in the app backend's secret manager as `REFERRAL_CRM_SECRET`; never put it in frontend code.
4. Copy `integrations/shopify/` into the app backend or publish it as a private workspace package. Configure `crmBaseUrl`, the database `ShopifyApp.id`, returned `keyId`, and secret.
5. Implement the `OutboxAdapter` against that app's database. Enqueue and commit the outbox row in the same local transaction as the app's installation/billing change. Run `connector.flush()` in a background job. CRM failure must not block merchants.
6. In the app's existing authenticated installation callback, queue `APP_INSTALLED`. In the existing verified `app/uninstalled` webhook handler, queue `APP_UNINSTALLED`. Shopify webhook HMAC verification remains inside the originating app.
7. Add `POST /internal/referral-crm/reconcile` to the app backend, protected with `CONNECTOR_RECONCILIATION_TOKEN`. It should enumerate only that app's own installations, query Shopify only with each store's valid app session, and enqueue reconciliation events.
8. Use `CURRENT_APP_SUBSCRIPTION_QUERY` from `subscriptionSync.ts` with the app's authenticated Admin GraphQL client. Map results to `SUBSCRIPTION_RECONCILED`. An active subscription is entitlement data, not payment confirmation.
9. Send `BILLING_PAYMENT_CONFIRMED` only from a definitive trusted payment source. See `BILLING_VERIFICATION.md`.
10. Register the connector URL on the `ShopifyApp.connectorBaseUrl`, run Sync now, and verify the Integration Management screen.

Repeat these steps independently for Checkout Guardian, Shipping Optimizer, Cart Saver Reminder, and Pickwise. Their databases, sessions, plan mapping, and outbox implementations remain local to each app. None are connected merely by adding their catalog records.

## Event authentication

Requests sign the exact UTF-8 JSON body as `HMAC-SHA256(secret, unixTimestamp + "." + body)` and send `x-crm-app-id`, `x-crm-key-id`, `x-crm-timestamp`, and `x-crm-signature`. The CRM accepts a five-minute clock window and unique `(appId,eventId)` pairs. Multiple active keys enable rotation: create a new key, deploy it, then deactivate the old database credential after outboxes drain.

## Supported internal events

`APP_INSTALLED`, `APP_UNINSTALLED`, `SUBSCRIPTION_ACTIVATED`, `SUBSCRIPTION_UPDATED`, `SUBSCRIPTION_CANCELLED`, `SUBSCRIPTION_EXPIRED`, `BILLING_PAYMENT_CONFIRMED`, `BILLING_PAYMENT_REFUNDED`, `INSTALLATION_RECONCILED`, and `SUBSCRIPTION_RECONCILED` are CRM events—not Shopify webhook topics.
