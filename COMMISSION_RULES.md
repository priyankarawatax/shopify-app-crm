# Commission Rules

- Formula: verified eligible paid amount × stored rate ÷ 100.
- Decimal arithmetic uses half-up rounding to two currency decimal places.
- The default rate is the app's `defaultCommissionPercentage`; it is copied onto every commission for history.
- The referral must be APPROVED and the payment date must be on or after `attributionEffectiveAt`.
- Free/trial/cancelled entitlement alone produces no commission.
- One unique billing transaction can produce at most one commission.
- New verified commissions remain `VERIFIED` until `payoutHoldDays` elapses, then daily reconciliation creates one idempotent wallet credit and marks them `AVAILABLE`.
- Refunds are proportional, immutable adjustments and may mark commissions `ADJUSTED` or `REVERSED`.
- Withdrawals reserve only a single currency. USD is not treated as INR without an explicit future conversion transaction.
