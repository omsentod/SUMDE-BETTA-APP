-- ==============================================================================
-- SUMDE-BETTA Migration: TikTokAccount Custom Theme Preset Column
-- Target Database: Hostinger MySQL (u707667165_sumdebetta)
--
-- Jalankan query ini langsung di menu SQL pada phpMyAdmin Hostinger
-- atau via terminal SSH:
-- mysql -u [user] -p [database_name] < prisma/migrations/20261201_add_tiktok_account_theme.sql
-- ==============================================================================

ALTER TABLE `TikTokAccount`
  ADD COLUMN `themePreset` VARCHAR(191) NULL;
