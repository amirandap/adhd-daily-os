-- 008_user_avatar_url.sql
-- Adds an uploaded-photo URL to child/PIN users for the Netflix-style profile
-- switcher. Nullable: avatar_emoji stays as the display fallback when no photo
-- has been uploaded yet (frontend renders avatarUrl || avatarEmoji || '🧒').
--
-- Parents (better-auth `user` table) already have an `image` column, so no
-- change is needed there — only this children/PIN-users `users` table.
--
-- The value is stored as a same-origin path (e.g. /api/uploads/avatars/<uuid>.jpg)
-- so it works unchanged in dev (vite proxy) and prod (nginx /api proxy), served
-- by express.static mounted before the API-key gate.

ALTER TABLE users
  ADD COLUMN avatar_url VARCHAR(500) NULL AFTER avatar_emoji;
