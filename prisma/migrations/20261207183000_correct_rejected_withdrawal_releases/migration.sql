INSERT INTO `WalletLedger` (
  `id`, `developerId`, `commissionId`, `withdrawalId`, `type`, `amount`, `currency`, `description`, `idempotencyKey`, `createdAt`
)
SELECT
  CONCAT('fix', LEFT(MD5(`releaseEntry`.`id`), 27)),
  `releaseEntry`.`developerId`,
  NULL,
  `releaseEntry`.`withdrawalId`,
  'ADJUSTMENT_DEBIT',
  -ABS(`releaseEntry`.`amount`),
  `releaseEntry`.`currency`,
  CONCAT('Correction: rejected withdrawal was never debited (', `releaseEntry`.`withdrawalId`, ')'),
  CONCAT('correction:withdrawal-release:', `releaseEntry`.`id`),
  NOW()
FROM `WalletLedger` AS `releaseEntry`
WHERE `releaseEntry`.`type` = 'WITHDRAWAL_RELEASE'
  AND `releaseEntry`.`amount` > 0
  AND NOT EXISTS (
    SELECT 1
    FROM `WalletLedger` AS `existingCorrection`
    WHERE `existingCorrection`.`idempotencyKey` = CONCAT('correction:withdrawal-release:', `releaseEntry`.`id`)
  );
