-- Phase 2 additive migration. Existing Phase 1 users, stores, referrals and financial rows are preserved.
ALTER TABLE `ShopifyApp`
  ADD COLUMN `integrationStatus` ENUM('NOT_CONNECTED','CONNECTED','ERROR','DISABLED') NOT NULL DEFAULT 'NOT_CONNECTED',
  ADD COLUMN `connectorBaseUrl` VARCHAR(500) NULL,
  ADD COLUMN `payoutHoldDays` INTEGER NOT NULL DEFAULT 30,
  ADD COLUMN `lastSyncedAt` DATETIME(3) NULL,
  ADD COLUMN `lastIntegrationError` TEXT NULL;

ALTER TABLE `Referral` ADD COLUMN `attributionEffectiveAt` DATETIME(3) NULL;
ALTER TABLE `AppInstallation`
  MODIFY `status` ENUM('UNKNOWN','ACTIVE','UNINSTALLED','SYNC_FAILED') NOT NULL DEFAULT 'UNKNOWN',
  ADD COLUMN `lastVerifiedAt` DATETIME(3) NULL,
  ADD COLUMN `syncError` TEXT NULL;
ALTER TABLE `AppSubscription`
  ADD COLUMN `planName` VARCHAR(120) NULL,
  ADD COLUMN `trialStartedAt` DATETIME(3) NULL,
  ADD COLUMN `activatedAt` DATETIME(3) NULL,
  ADD COLUMN `cancelledAt` DATETIME(3) NULL,
  ADD COLUMN `lastVerifiedAt` DATETIME(3) NULL;

ALTER TABLE `BillingTransaction`
  ADD COLUMN `appId` VARCHAR(30) NULL,
  ADD COLUMN `storeId` VARCHAR(30) NULL,
  ADD COLUMN `eligibleAmount` DECIMAL(18,2) NULL,
  ADD COLUMN `refundedAmount` DECIMAL(18,2) NOT NULL DEFAULT 0,
  ADD COLUMN `verificationSource` VARCHAR(100) NULL,
  ADD COLUMN `verificationStatus` ENUM('UNVERIFIED','VERIFIED','REFUNDED','PARTIALLY_REFUNDED','CHARGEBACK') NOT NULL DEFAULT 'UNVERIFIED';
UPDATE `BillingTransaction` bt
JOIN `AppSubscription` s ON s.id = bt.subscriptionId
JOIN `AppInstallation` i ON i.id = s.installationId
SET bt.appId = i.appId, bt.storeId = i.storeId, bt.eligibleAmount = bt.amount, bt.verificationSource = 'PHASE1_LEGACY';
-- TiDB does not allow a column to be modified and referenced by another schema
-- change in the same ALTER TABLE statement. Keep each schema change separate.
ALTER TABLE `BillingTransaction` MODIFY `appId` VARCHAR(30) NOT NULL;
ALTER TABLE `BillingTransaction` MODIFY `storeId` VARCHAR(30) NOT NULL;
ALTER TABLE `BillingTransaction` MODIFY `eligibleAmount` DECIMAL(18,2) NOT NULL;
ALTER TABLE `BillingTransaction` MODIFY `verificationSource` VARCHAR(100) NOT NULL;
ALTER TABLE `BillingTransaction` ADD INDEX `BillingTransaction_appId_storeId_paidAt_idx` (`appId`,`storeId`,`paidAt`);
ALTER TABLE `BillingTransaction` ADD INDEX `BillingTransaction_verificationStatus_paidAt_idx` (`verificationStatus`,`paidAt`);
ALTER TABLE `BillingTransaction` ADD CONSTRAINT `BillingTransaction_appId_fkey` FOREIGN KEY (`appId`) REFERENCES `ShopifyApp`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `BillingTransaction` ADD CONSTRAINT `BillingTransaction_storeId_fkey` FOREIGN KEY (`storeId`) REFERENCES `ShopifyStore`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `Commission`
  MODIFY `status` ENUM('ESTIMATED','PENDING_VERIFICATION','VERIFIED','PENDING','AVAILABLE','ADJUSTED','PAID','REVERSED','VOID') NOT NULL DEFAULT 'PENDING',
  ADD COLUMN `holdUntil` DATETIME(3) NULL,
  ADD COLUMN `adjustmentReason` VARCHAR(300) NULL;
ALTER TABLE `WalletLedger`
  MODIFY `type` ENUM('COMMISSION_CREDIT','COMMISSION_REVERSAL','WITHDRAWAL_RESERVE','WITHDRAWAL_DEBIT','WITHDRAWAL_RELEASE','ADJUSTMENT_CREDIT','ADJUSTMENT_DEBIT') NOT NULL,
  ADD COLUMN `idempotencyKey` VARCHAR(191) NULL;
UPDATE `WalletLedger` SET `idempotencyKey` = CONCAT('legacy:', `id`) WHERE `idempotencyKey` IS NULL;
ALTER TABLE `WalletLedger` MODIFY `idempotencyKey` VARCHAR(191) NOT NULL;
ALTER TABLE `WalletLedger` ADD UNIQUE INDEX `WalletLedger_idempotencyKey_key` (`idempotencyKey`);
ALTER TABLE `Withdrawal`
  MODIFY `status` ENUM('REQUESTED','PENDING','APPROVED','PROCESSING','PAID','REJECTED','FAILED','CANCELLED') NOT NULL DEFAULT 'REQUESTED',
  ADD COLUMN `upiId` VARCHAR(100) NULL,
  ADD COLUMN `rejectionReason` VARCHAR(500) NULL,
  ADD COLUMN `reservedAt` DATETIME(3) NULL;

CREATE TABLE `IntegrationCredential` (
  `id` VARCHAR(30) NOT NULL, `appId` VARCHAR(30) NOT NULL, `keyId` VARCHAR(80) NOT NULL, `encryptedSecret` TEXT NOT NULL,
  `isActive` BOOLEAN NOT NULL DEFAULT true, `validFrom` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), `expiresAt` DATETIME(3) NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), `updatedAt` DATETIME(3) NOT NULL,
  UNIQUE INDEX `IntegrationCredential_appId_keyId_key`(`appId`,`keyId`), INDEX `IntegrationCredential_appId_isActive_expiresAt_idx`(`appId`,`isActive`,`expiresAt`), PRIMARY KEY (`id`),
  CONSTRAINT `IntegrationCredential_appId_fkey` FOREIGN KEY (`appId`) REFERENCES `ShopifyApp`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `IntegrationEvent` (
  `id` VARCHAR(30) NOT NULL, `appId` VARCHAR(30) NOT NULL, `sourceEventId` VARCHAR(191) NOT NULL, `eventType` VARCHAR(80) NOT NULL,
  `shopDomain` VARCHAR(191) NOT NULL, `eventTimestamp` DATETIME(3) NOT NULL, `payload` JSON NOT NULL,
  `status` ENUM('RECEIVED','PROCESSED','FAILED') NOT NULL DEFAULT 'RECEIVED', `attemptCount` INTEGER NOT NULL DEFAULT 0,
  `processedAt` DATETIME(3) NULL, `errorMessage` TEXT NULL, `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), `updatedAt` DATETIME(3) NOT NULL,
  UNIQUE INDEX `IntegrationEvent_appId_sourceEventId_key`(`appId`,`sourceEventId`), INDEX `IntegrationEvent_status_createdAt_idx`(`status`,`createdAt`), INDEX `IntegrationEvent_shopDomain_eventTimestamp_idx`(`shopDomain`,`eventTimestamp`), PRIMARY KEY (`id`),
  CONSTRAINT `IntegrationEvent_appId_fkey` FOREIGN KEY (`appId`) REFERENCES `ShopifyApp`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `SyncJob` (
  `id` VARCHAR(30) NOT NULL, `appId` VARCHAR(30) NULL, `type` ENUM('DAILY_RECONCILIATION','MONTHLY_RECONCILIATION','MANUAL') NOT NULL,
  `status` ENUM('PENDING','RUNNING','COMPLETED','FAILED') NOT NULL DEFAULT 'PENDING', `lockKey` VARCHAR(191) NOT NULL,
  `batchCursor` VARCHAR(191) NULL, `processedCount` INTEGER NOT NULL DEFAULT 0, `failureCount` INTEGER NOT NULL DEFAULT 0, `lastError` TEXT NULL,
  `startedAt` DATETIME(3) NULL, `completedAt` DATETIME(3) NULL, `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), `updatedAt` DATETIME(3) NOT NULL,
  UNIQUE INDEX `SyncJob_lockKey_key`(`lockKey`), INDEX `SyncJob_status_createdAt_idx`(`status`,`createdAt`), INDEX `SyncJob_appId_type_createdAt_idx`(`appId`,`type`,`createdAt`), PRIMARY KEY (`id`),
  CONSTRAINT `SyncJob_appId_fkey` FOREIGN KEY (`appId`) REFERENCES `ShopifyApp`(`id`) ON DELETE SET NULL ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
