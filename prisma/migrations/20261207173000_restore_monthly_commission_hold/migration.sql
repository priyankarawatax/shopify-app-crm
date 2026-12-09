ALTER TABLE `ShopifyApp`
  MODIFY `payoutHoldDays` INTEGER NOT NULL DEFAULT 30;

UPDATE `ShopifyApp`
SET `payoutHoldDays` = 30;

DELETE `ledger`
FROM `WalletLedger` AS `ledger`
INNER JOIN `Commission` AS `commission`
  ON `commission`.`id` = `ledger`.`commissionId`
INNER JOIN `BillingTransaction` AS `billing`
  ON `billing`.`id` = `commission`.`billingTransactionId`
WHERE `ledger`.`type` = 'COMMISSION_CREDIT'
  AND `commission`.`status` = 'AVAILABLE'
  AND `commission`.`paidAt` IS NULL
  AND DATE_ADD(`billing`.`paidAt`, INTERVAL 30 DAY) > NOW();

UPDATE `Commission` AS `commission`
INNER JOIN `BillingTransaction` AS `billing`
  ON `billing`.`id` = `commission`.`billingTransactionId`
SET
  `commission`.`status` = 'VERIFIED',
  `commission`.`availableAt` = NULL,
  `commission`.`holdUntil` = DATE_ADD(`billing`.`paidAt`, INTERVAL 30 DAY)
WHERE `commission`.`status` = 'AVAILABLE'
  AND `commission`.`paidAt` IS NULL
  AND DATE_ADD(`billing`.`paidAt`, INTERVAL 30 DAY) > NOW();

UPDATE `Commission` AS `commission`
INNER JOIN `BillingTransaction` AS `billing`
  ON `billing`.`id` = `commission`.`billingTransactionId`
SET `commission`.`holdUntil` = DATE_ADD(`billing`.`paidAt`, INTERVAL 30 DAY)
WHERE `commission`.`status` = 'VERIFIED';

UPDATE `AppSubscription` AS `subscription`
SET `subscription`.`planName` = 'Paid plan'
WHERE (`subscription`.`planName` IS NULL OR `subscription`.`planName` = '')
  AND EXISTS (
    SELECT 1
    FROM `BillingTransaction` AS `billing`
    WHERE `billing`.`subscriptionId` = `subscription`.`id`
      AND `billing`.`verificationStatus` = 'VERIFIED'
  );
