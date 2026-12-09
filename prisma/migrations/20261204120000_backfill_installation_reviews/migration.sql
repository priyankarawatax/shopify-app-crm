-- Preserve previously backend-verified active installations when manual review is introduced.
UPDATE `AppInstallation`
SET `reviewedAt` = COALESCE(`lastVerifiedAt`, `installedAt`, `createdAt`)
WHERE `status` = 'ACTIVE' AND `reviewedAt` IS NULL;
