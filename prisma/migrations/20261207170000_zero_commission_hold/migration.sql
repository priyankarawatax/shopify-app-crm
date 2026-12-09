ALTER TABLE `ShopifyApp`
  MODIFY `payoutHoldDays` INTEGER NOT NULL DEFAULT 0;

UPDATE `ShopifyApp`
SET `payoutHoldDays` = 0;

UPDATE `Commission` AS `commission`
INNER JOIN `BillingTransaction` AS `billing`
  ON `billing`.`id` = `commission`.`billingTransactionId`
SET `commission`.`holdUntil` = COALESCE(`billing`.`paidAt`, `commission`.`createdAt`)
WHERE `commission`.`status` = 'VERIFIED';
