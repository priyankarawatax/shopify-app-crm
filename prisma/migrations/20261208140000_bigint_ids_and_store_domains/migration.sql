-- This is an intentionally destructive reset migration. Existing CUID data cannot
-- be cast safely to BIGINT, and the database reset was explicitly approved.
SET FOREIGN_KEY_CHECKS = 0;
DROP TABLE IF EXISTS `WalletLedger`, `Withdrawal`, `Commission`, `BillingTransaction`,
  `AppSubscription`, `AppInstallation`, `Referral`, `IntegrationEvent`,
  `IntegrationCredential`, `SyncJob`, `ShopifyStore`, `ShopifyApp`,
  `DeveloperProfile`, `Session`, `AuditLog`, `LoginAttempt`, `User`;
SET FOREIGN_KEY_CHECKS = 1;

-- CreateTable
CREATE TABLE `User` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `fullName` VARCHAR(120) NOT NULL,
    `username` VARCHAR(60) NOT NULL,
    `email` VARCHAR(191) NOT NULL,
    `passwordHash` VARCHAR(255) NOT NULL,
    `role` ENUM('ADMIN', 'DEVELOPER') NOT NULL,
    `status` ENUM('ACTIVE', 'INACTIVE') NOT NULL DEFAULT 'ACTIVE',
    `mustChangePassword` BOOLEAN NOT NULL DEFAULT false,
    `lastLoginAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `User_username_key`(`username`),
    UNIQUE INDEX `User_email_key`(`email`),
    INDEX `User_role_status_idx`(`role`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Session` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `tokenHash` CHAR(64) NOT NULL,
    `csrfTokenHash` CHAR(64) NOT NULL,
    `userId` BIGINT UNSIGNED NOT NULL,
    `expiresAt` DATETIME(3) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `lastSeenAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `userAgent` VARCHAR(500) NULL,
    `ipAddress` VARCHAR(64) NULL,

    UNIQUE INDEX `Session_tokenHash_key`(`tokenHash`),
    INDEX `Session_userId_idx`(`userId`),
    INDEX `Session_expiresAt_idx`(`expiresAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `DeveloperProfile` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `userId` BIGINT UNSIGNED NOT NULL,
    `companyName` VARCHAR(160) NULL,
    `phone` VARCHAR(30) NULL,
    `linkedinProfileUrl` VARCHAR(500) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `DeveloperProfile_userId_key`(`userId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ShopifyApp` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(140) NOT NULL,
    `slug` VARCHAR(100) NOT NULL,
    `clientId` VARCHAR(191) NULL,
    `appStoreUrl` VARCHAR(500) NULL,
    `defaultCommissionPercentage` DECIMAL(5, 2) NOT NULL DEFAULT 20.00,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `integrationStatus` ENUM('NOT_CONNECTED', 'CONNECTED', 'ERROR', 'DISABLED') NOT NULL DEFAULT 'NOT_CONNECTED',
    `connectorBaseUrl` VARCHAR(500) NULL,
    `payoutHoldDays` INTEGER NOT NULL DEFAULT 30,
    `lastSyncedAt` DATETIME(3) NULL,
    `lastIntegrationError` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `ShopifyApp_slug_key`(`slug`),
    UNIQUE INDEX `ShopifyApp_clientId_key`(`clientId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ShopifyStore` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `shopDomain` VARCHAR(191) NOT NULL,
    `displayName` VARCHAR(160) NULL,
    `notes` TEXT NULL,
    `developerId` BIGINT UNSIGNED NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `ShopifyStore_shopDomain_key`(`shopDomain`),
    INDEX `ShopifyStore_developerId_createdAt_idx`(`developerId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Referral` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `storeDomain` VARCHAR(191) NOT NULL,
    `developerId` BIGINT UNSIGNED NOT NULL,
    `status` ENUM('PENDING', 'APPROVED', 'REJECTED') NOT NULL DEFAULT 'PENDING',
    `reviewedById` BIGINT UNSIGNED NULL,
    `reviewedAt` DATETIME(3) NULL,
    `attributionEffectiveAt` DATETIME(3) NULL,
    `rejectionReason` VARCHAR(500) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Referral_storeDomain_key`(`storeDomain`),
    INDEX `Referral_status_createdAt_idx`(`status`, `createdAt`),
    INDEX `Referral_developerId_status_idx`(`developerId`, `status`),
    UNIQUE INDEX `Referral_developerId_storeDomain_key`(`developerId`, `storeDomain`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AppInstallation` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `storeDomain` VARCHAR(191) NOT NULL,
    `appId` BIGINT UNSIGNED NOT NULL,
    `status` ENUM('PENDING', 'UNKNOWN', 'ACTIVE', 'REJECTED', 'UNINSTALLED', 'SYNC_FAILED') NOT NULL DEFAULT 'UNKNOWN',
    `installedAt` DATETIME(3) NULL,
    `uninstalledAt` DATETIME(3) NULL,
    `lastSyncedAt` DATETIME(3) NULL,
    `lastVerifiedAt` DATETIME(3) NULL,
    `reviewedAt` DATETIME(3) NULL,
    `reviewedByUserId` BIGINT UNSIGNED NULL,
    `rejectionReason` VARCHAR(500) NULL,
    `syncError` TEXT NULL,
    `externalInstallationId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `AppInstallation_appId_status_idx`(`appId`, `status`),
    UNIQUE INDEX `AppInstallation_storeDomain_appId_key`(`storeDomain`, `appId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AppSubscription` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `installationId` BIGINT UNSIGNED NOT NULL,
    `externalSubscriptionId` VARCHAR(191) NULL,
    `status` ENUM('UNKNOWN', 'FREE', 'TRIAL', 'ACTIVE_PAID', 'CANCELLED', 'EXPIRED') NOT NULL DEFAULT 'UNKNOWN',
    `billingAmount` DECIMAL(18, 2) NULL,
    `currency` CHAR(3) NULL,
    `billingInterval` VARCHAR(30) NULL,
    `planName` VARCHAR(120) NULL,
    `trialStartedAt` DATETIME(3) NULL,
    `trialEndsAt` DATETIME(3) NULL,
    `activatedAt` DATETIME(3) NULL,
    `cancelledAt` DATETIME(3) NULL,
    `currentPeriodStart` DATETIME(3) NULL,
    `currentPeriodEnd` DATETIME(3) NULL,
    `lastSyncedAt` DATETIME(3) NULL,
    `lastVerifiedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `AppSubscription_externalSubscriptionId_key`(`externalSubscriptionId`),
    INDEX `AppSubscription_installationId_status_idx`(`installationId`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `BillingTransaction` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `subscriptionId` BIGINT UNSIGNED NOT NULL,
    `appId` BIGINT UNSIGNED NOT NULL,
    `storeDomain` VARCHAR(191) NOT NULL,
    `externalTransactionId` VARCHAR(191) NOT NULL,
    `amount` DECIMAL(18, 2) NOT NULL,
    `eligibleAmount` DECIMAL(18, 2) NOT NULL,
    `refundedAmount` DECIMAL(18, 2) NOT NULL DEFAULT 0,
    `currency` CHAR(3) NOT NULL,
    `verificationSource` VARCHAR(100) NOT NULL,
    `verificationStatus` ENUM('UNVERIFIED', 'VERIFIED', 'REFUNDED', 'PARTIALLY_REFUNDED', 'CHARGEBACK') NOT NULL DEFAULT 'UNVERIFIED',
    `paidAt` DATETIME(3) NULL,
    `billingPeriodStart` DATETIME(3) NULL,
    `billingPeriodEnd` DATETIME(3) NULL,
    `verifiedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `BillingTransaction_externalTransactionId_key`(`externalTransactionId`),
    INDEX `BillingTransaction_subscriptionId_paidAt_idx`(`subscriptionId`, `paidAt`),
    INDEX `BillingTransaction_appId_storeDomain_paidAt_idx`(`appId`, `storeDomain`, `paidAt`),
    INDEX `BillingTransaction_verificationStatus_paidAt_idx`(`verificationStatus`, `paidAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Commission` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `developerId` BIGINT UNSIGNED NOT NULL,
    `billingTransactionId` BIGINT UNSIGNED NOT NULL,
    `eligibleAmount` DECIMAL(18, 2) NOT NULL,
    `percentage` DECIMAL(5, 2) NOT NULL,
    `amount` DECIMAL(18, 2) NOT NULL,
    `currency` CHAR(3) NOT NULL,
    `status` ENUM('ESTIMATED', 'PENDING_VERIFICATION', 'VERIFIED', 'PENDING', 'AVAILABLE', 'ADJUSTED', 'PAID', 'REVERSED', 'VOID') NOT NULL DEFAULT 'PENDING',
    `commissionMonth` DATE NOT NULL,
    `availableAt` DATETIME(3) NULL,
    `paidAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `holdUntil` DATETIME(3) NULL,
    `adjustmentReason` VARCHAR(300) NULL,

    UNIQUE INDEX `Commission_billingTransactionId_key`(`billingTransactionId`),
    INDEX `Commission_developerId_status_commissionMonth_idx`(`developerId`, `status`, `commissionMonth`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `WalletLedger` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `developerId` BIGINT UNSIGNED NOT NULL,
    `commissionId` BIGINT UNSIGNED NULL,
    `withdrawalId` BIGINT UNSIGNED NULL,
    `type` ENUM('COMMISSION_CREDIT', 'COMMISSION_REVERSAL', 'WITHDRAWAL_RESERVE', 'WITHDRAWAL_DEBIT', 'WITHDRAWAL_RELEASE', 'ADJUSTMENT_CREDIT', 'ADJUSTMENT_DEBIT') NOT NULL,
    `amount` DECIMAL(18, 2) NOT NULL,
    `currency` CHAR(3) NOT NULL,
    `description` VARCHAR(300) NOT NULL,
    `idempotencyKey` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `WalletLedger_idempotencyKey_key`(`idempotencyKey`),
    INDEX `WalletLedger_developerId_currency_createdAt_idx`(`developerId`, `currency`, `createdAt`),
    UNIQUE INDEX `WalletLedger_commissionId_type_key`(`commissionId`, `type`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Withdrawal` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `developerId` BIGINT UNSIGNED NOT NULL,
    `amount` DECIMAL(18, 2) NOT NULL,
    `currency` CHAR(3) NOT NULL,
    `method` ENUM('UPI', 'SECURE_PAYOUT_LINK') NOT NULL,
    `status` ENUM('REQUESTED', 'PENDING', 'APPROVED', 'PROCESSING', 'PAID', 'REJECTED', 'FAILED', 'CANCELLED') NOT NULL DEFAULT 'REQUESTED',
    `upiId` VARCHAR(100) NULL,
    `payoutReference` VARCHAR(191) NULL,
    `rejectionReason` VARCHAR(500) NULL,
    `reservedAt` DATETIME(3) NULL,
    `requestedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `processedAt` DATETIME(3) NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `Withdrawal_developerId_status_requestedAt_idx`(`developerId`, `status`, `requestedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AuditLog` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `actorUserId` BIGINT UNSIGNED NULL,
    `action` VARCHAR(100) NOT NULL,
    `entityType` VARCHAR(80) NOT NULL,
    `entityId` VARCHAR(64) NULL,
    `metadata` JSON NULL,
    `ipAddress` VARCHAR(64) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `AuditLog_actorUserId_createdAt_idx`(`actorUserId`, `createdAt`),
    INDEX `AuditLog_entityType_entityId_idx`(`entityType`, `entityId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `LoginAttempt` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `identityHash` CHAR(64) NOT NULL,
    `ipHash` CHAR(64) NOT NULL,
    `successful` BOOLEAN NOT NULL DEFAULT false,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `LoginAttempt_identityHash_ipHash_createdAt_idx`(`identityHash`, `ipHash`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `IntegrationCredential` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `appId` BIGINT UNSIGNED NOT NULL,
    `keyId` VARCHAR(80) NOT NULL,
    `encryptedSecret` TEXT NOT NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `validFrom` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `expiresAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `IntegrationCredential_appId_isActive_expiresAt_idx`(`appId`, `isActive`, `expiresAt`),
    UNIQUE INDEX `IntegrationCredential_appId_keyId_key`(`appId`, `keyId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `IntegrationEvent` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `appId` BIGINT UNSIGNED NOT NULL,
    `sourceEventId` VARCHAR(191) NOT NULL,
    `eventType` VARCHAR(80) NOT NULL,
    `shopDomain` VARCHAR(191) NOT NULL,
    `eventTimestamp` DATETIME(3) NOT NULL,
    `payload` JSON NOT NULL,
    `status` ENUM('RECEIVED', 'PROCESSED', 'FAILED') NOT NULL DEFAULT 'RECEIVED',
    `attemptCount` INTEGER NOT NULL DEFAULT 0,
    `processedAt` DATETIME(3) NULL,
    `errorMessage` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `IntegrationEvent_status_createdAt_idx`(`status`, `createdAt`),
    INDEX `IntegrationEvent_shopDomain_eventTimestamp_idx`(`shopDomain`, `eventTimestamp`),
    UNIQUE INDEX `IntegrationEvent_appId_sourceEventId_key`(`appId`, `sourceEventId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `SyncJob` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `appId` BIGINT UNSIGNED NULL,
    `type` ENUM('DAILY_RECONCILIATION', 'MONTHLY_RECONCILIATION', 'MANUAL') NOT NULL,
    `status` ENUM('PENDING', 'RUNNING', 'COMPLETED', 'FAILED') NOT NULL DEFAULT 'PENDING',
    `lockKey` VARCHAR(191) NOT NULL,
    `batchCursor` VARCHAR(191) NULL,
    `processedCount` INTEGER NOT NULL DEFAULT 0,
    `failureCount` INTEGER NOT NULL DEFAULT 0,
    `lastError` TEXT NULL,
    `startedAt` DATETIME(3) NULL,
    `completedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `SyncJob_lockKey_key`(`lockKey`),
    INDEX `SyncJob_status_createdAt_idx`(`status`, `createdAt`),
    INDEX `SyncJob_appId_type_createdAt_idx`(`appId`, `type`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `Session` ADD CONSTRAINT `Session_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DeveloperProfile` ADD CONSTRAINT `DeveloperProfile_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ShopifyStore` ADD CONSTRAINT `ShopifyStore_developerId_fkey` FOREIGN KEY (`developerId`) REFERENCES `DeveloperProfile`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Referral` ADD CONSTRAINT `Referral_storeDomain_fkey` FOREIGN KEY (`storeDomain`) REFERENCES `ShopifyStore`(`shopDomain`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Referral` ADD CONSTRAINT `Referral_developerId_fkey` FOREIGN KEY (`developerId`) REFERENCES `DeveloperProfile`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Referral` ADD CONSTRAINT `Referral_reviewedById_fkey` FOREIGN KEY (`reviewedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AppInstallation` ADD CONSTRAINT `AppInstallation_storeDomain_fkey` FOREIGN KEY (`storeDomain`) REFERENCES `ShopifyStore`(`shopDomain`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AppInstallation` ADD CONSTRAINT `AppInstallation_appId_fkey` FOREIGN KEY (`appId`) REFERENCES `ShopifyApp`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AppSubscription` ADD CONSTRAINT `AppSubscription_installationId_fkey` FOREIGN KEY (`installationId`) REFERENCES `AppInstallation`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `BillingTransaction` ADD CONSTRAINT `BillingTransaction_subscriptionId_fkey` FOREIGN KEY (`subscriptionId`) REFERENCES `AppSubscription`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `BillingTransaction` ADD CONSTRAINT `BillingTransaction_appId_fkey` FOREIGN KEY (`appId`) REFERENCES `ShopifyApp`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `BillingTransaction` ADD CONSTRAINT `BillingTransaction_storeDomain_fkey` FOREIGN KEY (`storeDomain`) REFERENCES `ShopifyStore`(`shopDomain`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Commission` ADD CONSTRAINT `Commission_developerId_fkey` FOREIGN KEY (`developerId`) REFERENCES `DeveloperProfile`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Commission` ADD CONSTRAINT `Commission_billingTransactionId_fkey` FOREIGN KEY (`billingTransactionId`) REFERENCES `BillingTransaction`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `WalletLedger` ADD CONSTRAINT `WalletLedger_developerId_fkey` FOREIGN KEY (`developerId`) REFERENCES `DeveloperProfile`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `WalletLedger` ADD CONSTRAINT `WalletLedger_commissionId_fkey` FOREIGN KEY (`commissionId`) REFERENCES `Commission`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `WalletLedger` ADD CONSTRAINT `WalletLedger_withdrawalId_fkey` FOREIGN KEY (`withdrawalId`) REFERENCES `Withdrawal`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Withdrawal` ADD CONSTRAINT `Withdrawal_developerId_fkey` FOREIGN KEY (`developerId`) REFERENCES `DeveloperProfile`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AuditLog` ADD CONSTRAINT `AuditLog_actorUserId_fkey` FOREIGN KEY (`actorUserId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `IntegrationCredential` ADD CONSTRAINT `IntegrationCredential_appId_fkey` FOREIGN KEY (`appId`) REFERENCES `ShopifyApp`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `IntegrationEvent` ADD CONSTRAINT `IntegrationEvent_appId_fkey` FOREIGN KEY (`appId`) REFERENCES `ShopifyApp`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SyncJob` ADD CONSTRAINT `SyncJob_appId_fkey` FOREIGN KEY (`appId`) REFERENCES `ShopifyApp`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
