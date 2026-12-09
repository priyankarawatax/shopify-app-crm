-- Read-only preflight for the failed 20261124090000_phase2_integrations migration.
-- Run in the TiDB Cloud SQL editor before any recovery action.

SELECT migration_name, started_at, finished_at, rolled_back_at, applied_steps_count, logs
FROM `_prisma_migrations`
ORDER BY started_at;

SELECT table_name, column_name, column_type, is_nullable
FROM information_schema.columns
WHERE table_schema = DATABASE()
  AND (
    (table_name = 'BillingTransaction' AND column_name IN (
      'appId', 'storeId', 'eligibleAmount', 'refundedAmount',
      'verificationSource', 'verificationStatus'
    ))
    OR (table_name = 'WalletLedger' AND column_name = 'idempotencyKey')
  )
ORDER BY table_name, ordinal_position;

SELECT index_name, table_name, GROUP_CONCAT(column_name ORDER BY seq_in_index) AS indexed_columns
FROM information_schema.statistics
WHERE table_schema = DATABASE()
  AND table_name IN ('BillingTransaction', 'WalletLedger')
GROUP BY index_name, table_name
ORDER BY table_name, index_name;

SELECT constraint_name, table_name, referenced_table_name
FROM information_schema.referential_constraints
WHERE constraint_schema = DATABASE()
  AND table_name IN ('BillingTransaction', 'WalletLedger')
ORDER BY table_name, constraint_name;

-- These values must all be zero before nullable phase-2 columns become NOT NULL.
SELECT
  SUM(`appId` IS NULL) AS null_app_ids,
  SUM(`storeId` IS NULL) AS null_store_ids,
  SUM(`eligibleAmount` IS NULL) AS null_eligible_amounts,
  SUM(`verificationSource` IS NULL) AS null_verification_sources
FROM `BillingTransaction`;

-- Determine whether the partial database contains business data. Do not reset it.
SELECT 'User' AS table_name, COUNT(*) AS row_count FROM `User`
UNION ALL SELECT 'ShopifyStore', COUNT(*) FROM `ShopifyStore`
UNION ALL SELECT 'AppInstallation', COUNT(*) FROM `AppInstallation`
UNION ALL SELECT 'BillingTransaction', COUNT(*) FROM `BillingTransaction`
UNION ALL SELECT 'Commission', COUNT(*) FROM `Commission`
UNION ALL SELECT 'WalletLedger', COUNT(*) FROM `WalletLedger`
UNION ALL SELECT 'Withdrawal', COUNT(*) FROM `Withdrawal`;
