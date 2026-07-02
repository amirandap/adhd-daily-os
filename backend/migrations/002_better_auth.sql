-- better-auth core tables (camelCase column names required by better-auth 1.x)
-- Migration: 002_better_auth.sql
-- Run AFTER: 001_add_punishments_and_auth.sql

CREATE TABLE IF NOT EXISTS `user` (
  `id` VARCHAR(36) PRIMARY KEY,
  `name` VARCHAR(255) NOT NULL,
  `email` VARCHAR(255) NOT NULL UNIQUE,
  `emailVerified` BOOLEAN NOT NULL DEFAULT FALSE,
  `image` TEXT,
  `createdAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `role` VARCHAR(50) DEFAULT 'user',
  `banned` BOOLEAN DEFAULT FALSE,
  `banReason` TEXT,
  `banExpires` DATETIME
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `session` (
  `id` VARCHAR(36) PRIMARY KEY,
  `expiresAt` DATETIME NOT NULL,
  `token` VARCHAR(255) NOT NULL UNIQUE,
  `createdAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `ipAddress` VARCHAR(50),
  `userAgent` TEXT,
  `userId` VARCHAR(36) NOT NULL,
  `impersonatedBy` VARCHAR(36),
  `activeOrganizationId` VARCHAR(36),
  FOREIGN KEY (`userId`) REFERENCES `user`(`id`) ON DELETE CASCADE
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `account` (
  `id` VARCHAR(36) PRIMARY KEY,
  `accountId` VARCHAR(255) NOT NULL,
  `providerId` VARCHAR(255) NOT NULL,
  `userId` VARCHAR(36) NOT NULL,
  `accessToken` TEXT,
  `refreshToken` TEXT,
  `idToken` TEXT,
  `accessTokenExpiresAt` DATETIME,
  `refreshTokenExpiresAt` DATETIME,
  `scope` TEXT,
  `password` TEXT,
  `createdAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (`userId`) REFERENCES `user`(`id`) ON DELETE CASCADE
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `verification` (
  `id` VARCHAR(36) PRIMARY KEY,
  `identifier` VARCHAR(255) NOT NULL,
  `value` VARCHAR(255) NOT NULL,
  `expiresAt` DATETIME NOT NULL,
  `createdAt` DATETIME DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Organization plugin tables
CREATE TABLE IF NOT EXISTS `organization` (
  `id` VARCHAR(36) PRIMARY KEY,
  `name` VARCHAR(255) NOT NULL,
  `slug` VARCHAR(100) UNIQUE NOT NULL,
  `logo` TEXT,
  `createdAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `metadata` TEXT
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `member` (
  `id` VARCHAR(36) PRIMARY KEY,
  `organizationId` VARCHAR(36) NOT NULL,
  `userId` VARCHAR(36) NOT NULL,
  `role` VARCHAR(50) NOT NULL DEFAULT 'member',
  `createdAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (`organizationId`) REFERENCES `organization`(`id`) ON DELETE CASCADE,
  FOREIGN KEY (`userId`) REFERENCES `user`(`id`) ON DELETE CASCADE
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `invitation` (
  `id` VARCHAR(36) PRIMARY KEY,
  `organizationId` VARCHAR(36) NOT NULL,
  `email` VARCHAR(255) NOT NULL,
  `role` VARCHAR(50),
  `status` VARCHAR(50) NOT NULL DEFAULT 'pending',
  `expiresAt` DATETIME NOT NULL,
  `inviterId` VARCHAR(36) NOT NULL,
  FOREIGN KEY (`organizationId`) REFERENCES `organization`(`id`) ON DELETE CASCADE,
  FOREIGN KEY (`inviterId`) REFERENCES `user`(`id`) ON DELETE CASCADE
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Link organizations to existing children data
ALTER TABLE children ADD COLUMN IF NOT EXISTS organization_id VARCHAR(36) DEFAULT NULL;
ALTER TABLE children ADD COLUMN IF NOT EXISTS slug VARCHAR(100) DEFAULT NULL;

-- Columns required by better-auth's admin/organization plugins, missing from
-- the original CREATE TABLE statements above (safe to re-run on a DB that
-- already has `user`/`session` from an earlier run of this migration).
ALTER TABLE `user` ADD COLUMN IF NOT EXISTS `banned` BOOLEAN DEFAULT FALSE;
ALTER TABLE `user` ADD COLUMN IF NOT EXISTS `banReason` TEXT;
ALTER TABLE `user` ADD COLUMN IF NOT EXISTS `banExpires` DATETIME;
ALTER TABLE `session` ADD COLUMN IF NOT EXISTS `impersonatedBy` VARCHAR(36);
ALTER TABLE `session` ADD COLUMN IF NOT EXISTS `activeOrganizationId` VARCHAR(36);
