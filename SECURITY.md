# Phase 2 Security

- Per-app secrets are AES-256-GCM encrypted with `INTEGRATION_ENCRYPTION_KEY`; plaintext is returned only at creation.
- Event signatures bind timestamp and exact body. Five-minute expiry, constant-time comparison, app/key validation, HTTPS, and unique event IDs mitigate replay.
- Integration secrets and Shopify access tokens never reach React.
- Existing app backends must verify Shopify webhook HMAC before creating internal CRM events.
- ADMIN/DEVELOPER authorization and developer ownership filters apply server-side.
- Financial writes use database transactions, unique transaction IDs, unique commission links, and immutable idempotent ledger entries.
- UPI requests never collect PIN, OTP, CVV, or card data and never send money automatically.
- Audit credential creation, sync actions, referral decisions, and withdrawal transitions. Rotate secrets with overlapping active keys and deactivate compromised keys immediately.
- Browser mutations require same-origin requests and CSRF tokens. API JSON bodies are capped at 256 KiB.
- Login throttling applies per identity and per source network; Argon2id password hashes and capped, expiring server-side sessions protect credentials.
- Production responses use CSP, HSTS, frame denial, MIME sniffing protection, restrictive referrer/permissions policy, and cross-origin isolation headers.
- Withdrawal state transitions are server-enforced. Terminal states cannot be replayed or moved backward, and financial writes remain idempotent.
