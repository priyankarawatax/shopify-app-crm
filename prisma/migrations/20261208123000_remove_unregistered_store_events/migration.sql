DELETE FROM `IntegrationEvent`
WHERE NOT EXISTS (
  SELECT 1
  FROM `ShopifyStore`
  WHERE `ShopifyStore`.`shopDomain` = `IntegrationEvent`.`shopDomain`
);
