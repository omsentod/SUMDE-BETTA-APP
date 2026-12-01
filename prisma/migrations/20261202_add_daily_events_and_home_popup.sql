-- ==============================================================================
-- SUMDE-BETTA Migration: Daily Multi-Shift Events & Home Popup
-- Target Database: Hostinger MySQL (u707667165_sumdebetta)
--
-- Jalankan query ini langsung di menu SQL pada phpMyAdmin Hostinger
-- atau via terminal SSH:
-- mysql -u [user] -p [database_name] < prisma/migrations/20261202_add_daily_events_and_home_popup.sql
-- ==============================================================================

ALTER TABLE `PromoEvent`
  ADD COLUMN `eventType` VARCHAR(191) NOT NULL DEFAULT 'PROMO',
  ADD COLUMN `scheduleMode` VARCHAR(191) NOT NULL DEFAULT 'ONCE',
  ADD COLUMN `activeDays` JSON NULL,
  ADD COLUMN `shifts` JSON NULL,
  ADD COLUMN `tiktokAccountId` VARCHAR(191) NULL,
  ADD COLUMN `priority` INTEGER NOT NULL DEFAULT 0;

CREATE INDEX `PromoEvent_isActive_priority_idx` ON `PromoEvent`(`isActive`, `priority`);
CREATE INDEX `PromoEvent_tiktokAccountId_idx` ON `PromoEvent`(`tiktokAccountId`);

ALTER TABLE `PromoEvent`
  ADD CONSTRAINT `PromoEvent_tiktokAccountId_fkey`
  FOREIGN KEY (`tiktokAccountId`) REFERENCES `TikTokAccount`(`id`)
  ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE `HomePopup` (
  `id` VARCHAR(191) NOT NULL,
  `title` VARCHAR(191) NOT NULL,
  `description` TEXT NOT NULL,
  `image` VARCHAR(191) NOT NULL DEFAULT '/img/betta-2.png',
  `targetUrl` VARCHAR(191) NOT NULL,
  `buttonText` VARCHAR(191) NOT NULL DEFAULT 'Lihat Penawaran',
  `frequency` VARCHAR(191) NOT NULL DEFAULT 'DAILY',
  `delaySeconds` INTEGER NOT NULL DEFAULT 3,
  `priority` INTEGER NOT NULL DEFAULT 0,
  `isActive` BOOLEAN NOT NULL DEFAULT true,
  `startDate` DATETIME(3) NULL,
  `endDate` DATETIME(3) NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,

  INDEX `HomePopup_isActive_priority_idx`(`isActive`, `priority`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
