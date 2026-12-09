# Billing Verification

`ACTIVE_PAID` proves entitlement, not collection. The CRM creates eligible commission only from `BILLING_PAYMENT_CONFIRMED` containing a unique transaction ID, amount, eligible amount, ISO currency, paid timestamp, subscription ID, and explicit `verificationSource`.

Accepted sources must be configured and documented per app: a definitive record from the app's existing billing backend, Shopify App Pricing/Partner billing evidence that identifies the billed transaction, or an administrator-verified financial report import. Unsupported records remain `UNVERIFIED` and never enter available balance.

Refunds use `BILLING_PAYMENT_REFUNDED` with the original transaction ID and refund amount. Full refunds reverse the commission; partial refunds create a proportional immutable ledger adjustment. Never edit the original transaction or ledger entry.

Annual and prorated charges use the actual verified eligible amount, not the advertised monthly price. Currency is never converted implicitly.
