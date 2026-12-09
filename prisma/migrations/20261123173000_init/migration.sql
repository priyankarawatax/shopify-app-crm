-- CreateTable
CREATE TABLE `User` (
    `id` VARCHAR(30) NOT NULL,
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
    `id` VARCHAR(30) NOT NULL,
    `tokenHash` CHAR(64) NOT NULL,
    `csrfTokenHash` CHAR(64) NOT NULL,
    `userId` VARCHAR(30) NOT NULL,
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
    `id` VARCHAR(30) NOT NULL,
    `userId` VARCHAR(30) NOT NULL,
    `companyName` VARCHAR(160) NULL,
    `phone` VARCHAR(30) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `DeveloperProfile_userId_key`(`userId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ShopifyApp` (
    `id` VARCHAR(30) NOT NULL,
    `name` VARCHAR(140) NOT NULL,
    `slug` VARCHAR(100) NOT NULL,
    `clientId` VARCHAR(191) NULL,
    `appStoreUrl` VARCHAR(500) NULL,
    `defaultCommissionPercentage` DECIMAL(5, 2) NOT NULL DEFAULT 20.00,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `ShopifyApp_slug_key`(`slug`),
    UNIQUE INDEX `ShopifyApp_clientId_key`(`clientId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ShopifyStore` (
    `id` VARCHAR(30) NOT NULL,
    `shopDomain` VARCHAR(191) NOT NULL,
    `displayName` VARCHAR(160) NULL,
    `notes` TEXT NULL,
    `developerId` VARCHAR(30) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `ShopifyStore_shopDomain_key`(`shopDomain`),
    INDEX `ShopifyStore_developerId_createdAt_idx`(`developerId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Referral` (
    `id` VARCHAR(30) NOT NULL,
    `storeId` VARCHAR(30) NOT NULL,
    `developerId` VARCHAR(30) NOT NULL,
    `status` ENUM('PENDING', 'APPROVED', 'REJECTED') NOT NULL DEFAULT 'PENDING',
    `reviewedById` VARCHAR(30) NULL,
    `reviewedAt` DATETIME(3) NULL,
    `rejectionReason` VARCHAR(500) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Referral_storeId_key`(`storeId`),
    INDEX `Referral_status_createdAt_idx`(`status`, `createdAt`),
    INDEX `Referral_developerId_status_idx`(`developerId`, `status`),
    UNIQUE INDEX `Referral_developerId_storeId_key`(`developerId`, `storeId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AppInstallation` (
    `id` VARCHAR(30) NOT NULL,
    `storeId` VARCHAR(30) NOT NULL,
    `appId` VARCHAR(30) NOT NULL,
    `status` ENUM('UNKNOWN', 'ACTIVE', 'UNINSTALLED') NOT NULL DEFAULT 'UNKNOWN',
    `installedAt` DATETIME(3) NULL,
    `uninstalledAt` DATETIME(3) NULL,
    `lastSyncedAt` DATETIME(3) NULL,
    `externalInstallationId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `AppInstallation_appId_status_idx`(`appId`, `status`),
    UNIQUE INDEX `AppInstallation_storeId_appId_key`(`storeId`, `appId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AppSubscription` (
    `id` VARCHAR(30) NOT NULL,
    `installationId` VARCHAR(30) NOT NULL,
    `externalSubscriptionId` VARCHAR(191) NULL,
    `status` ENUM('UNKNOWN', 'FREE', 'TRIAL', 'ACTIVE_PAID', 'CANCELLED', 'EXPIRED') NOT NULL DEFAULT 'UNKNOWN',
    `billingAmount` DECIMAL(18, 2) NULL,
    `currency` CHAR(3) NULL,
    `billingInterval` VARCHAR(30) NULL,
    `trialEndsAt` DATETIME(3) NULL,
    `currentPeriodStart` DATETIME(3) NULL,
    `currentPeriodEnd` DATETIME(3) NULL,
    `lastSyncedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `AppSubscription_externalSubscriptionId_key`(`externalSubscriptionId`),
    INDEX `AppSubscription_installationId_status_idx`(`installationId`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `BillingTransaction` (
    `id` VARCHAR(30) NOT NULL,
    `subscriptionId` VARCHAR(30) NOT NULL,
    `externalTransactionId` VARCHAR(191) NOT NULL,
    `amount` DECIMAL(18, 2) NOT NULL,
    `currency` CHAR(3) NOT NULL,
    `paidAt` DATETIME(3) NULL,
    `billingPeriodStart` DATETIME(3) NULL,
    `billingPeriodEnd` DATETIME(3) NULL,
    `verifiedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `BillingTransaction_externalTransactionId_key`(`externalTransactionId`),
    INDEX `BillingTransaction_subscriptionId_paidAt_idx`(`subscriptionId`, `paidAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Commission` (
    `id` VARCHAR(30) NOT NULL,
    `developerId` VARCHAR(30) NOT NULL,
    `billingTransactionId` VARCHAR(30) NOT NULL,
    `eligibleAmount` DECIMAL(18, 2) NOT NULL,
    `percentage` DECIMAL(5, 2) NOT NULL,
    `amount` DECIMAL(18, 2) NOT NULL,
    `currency` CHAR(3) NOT NULL,
    `status` ENUM('PENDING', 'AVAILABLE', 'PAID', 'VOID') NOT NULL DEFAULT 'PENDING',
    `commissionMonth` DATE NOT NULL,
    `availableAt` DATETIME(3) NULL,
    `paidAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Commission_billingTransactionId_key`(`billingTransactionId`),
    INDEX `Commission_developerId_status_commissionMonth_idx`(`developerId`, `status`, `commissionMonth`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `WalletLedger` (
    `id` VARCHAR(30) NOT NULL,
    `developerId` VARCHAR(30) NOT NULL,
    `commissionId` VARCHAR(30) NULL,
    `withdrawalId` VARCHAR(30) NULL,
    `type` ENUM('COMMISSION_CREDIT', 'WITHDRAWAL_DEBIT', 'ADJUSTMENT_CREDIT', 'ADJUSTMENT_DEBIT') NOT NULL,
    `amount` DECIMAL(18, 2) NOT NULL,
    `currency` CHAR(3) NOT NULL,
    `description` VARCHAR(300) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `WalletLedger_developerId_currency_createdAt_idx`(`developerId`, `currency`, `createdAt`),
    UNIQUE INDEX `WalletLedger_commissionId_type_key`(`commissionId`, `type`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Withdrawal` (
    `id` VARCHAR(30) NOT NULL,
    `developerId` VARCHAR(30) NOT NULL,
    `amount` DECIMAL(18, 2) NOT NULL,
    `currency` CHAR(3) NOT NULL,
    `method` ENUM('UPI', 'SECURE_PAYOUT_LINK') NOT NULL,
    `status` ENUM('PENDING', 'APPROVED', 'PROCESSING', 'PAID', 'REJECTED', 'CANCELLED') NOT NULL DEFAULT 'PENDING',
    `payoutReference` VARCHAR(191) NULL,
    `requestedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `processedAt` DATETIME(3) NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `Withdrawal_developerId_status_requestedAt_idx`(`developerId`, `status`, `requestedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AuditLog` (
    `id` VARCHAR(30) NOT NULL,
    `actorUserId` VARCHAR(30) NULL,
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
    `id` VARCHAR(30) NOT NULL,
    `identityHash` CHAR(64) NOT NULL,
    `ipHash` CHAR(64) NOT NULL,
    `successful` BOOLEAN NOT NULL DEFAULT false,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `LoginAttempt_identityHash_ipHash_createdAt_idx`(`identityHash`, `ipHash`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `Session` ADD CONSTRAINT `Session_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DeveloperProfile` ADD CONSTRAINT `DeveloperProfile_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ShopifyStore` ADD CONSTRAINT `ShopifyStore_developerId_fkey` FOREIGN KEY (`developerId`) REFERENCES `DeveloperProfile`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Referral` ADD CONSTRAINT `Referral_storeId_fkey` FOREIGN KEY (`storeId`) REFERENCES `ShopifyStore`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Referral` ADD CONSTRAINT `Referral_developerId_fkey` FOREIGN KEY (`developerId`) REFERENCES `DeveloperProfile`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Referral` ADD CONSTRAINT `Referral_reviewedById_fkey` FOREIGN KEY (`reviewedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AppInstallation` ADD CONSTRAINT `AppInstallation_storeId_fkey` FOREIGN KEY (`storeId`) REFERENCES `ShopifyStore`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AppInstallation` ADD CONSTRAINT `AppInstallation_appId_fkey` FOREIGN KEY (`appId`) REFERENCES `ShopifyApp`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AppSubscription` ADD CONSTRAINT `AppSubscription_installationId_fkey` FOREIGN KEY (`installationId`) REFERENCES `AppInstallation`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `BillingTransaction` ADD CONSTRAINT `BillingTransaction_subscriptionId_fkey` FOREIGN KEY (`subscriptionId`) REFERENCES `AppSubscription`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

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
