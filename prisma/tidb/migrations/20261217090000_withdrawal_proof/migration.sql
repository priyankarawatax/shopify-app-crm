CREATE TABLE `WithdrawalProof` (
  `withdrawalId` BIGINT UNSIGNED NOT NULL,
  `mimeType` VARCHAR(16) NOT NULL,
  `image` MEDIUMBLOB NOT NULL,
  `uploadedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`withdrawalId`),
  CONSTRAINT `WithdrawalProof_withdrawalId_fkey` FOREIGN KEY (`withdrawalId`)
    REFERENCES `Withdrawal` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
