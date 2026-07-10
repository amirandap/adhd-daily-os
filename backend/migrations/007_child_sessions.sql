-- ============================================
-- CHILD PIN SESSIONS
-- ============================================
-- The child PIN login (/api/child-auth/login) issues a stateless JWT. Since
-- 2026-07-10 that JWT no longer expires, which means there was no way to
-- revoke a child's access once granted. This table makes the JWT revocable:
-- every login inserts a row whose id (a UUID) is embedded in the token as
-- `sid`. requireChild validates that the sid still exists and is not revoked
-- on every child-scoped request. A parent revokes access by setting
-- revoked_at from the /papa admin panel.
--
-- NOTE: legacy tokens issued before this table existed carry no `sid`; they
-- are rejected by requireChild and force one clean re-login that creates a
-- tracked session. This only affects already-broken tokens.
CREATE TABLE IF NOT EXISTS child_sessions (
  id VARCHAR(36) PRIMARY KEY COMMENT 'UUID, embedded in the JWT as sid',
  user_id INT NOT NULL COMMENT 'FK users.id (the child login row)',
  child_id BIGINT UNSIGNED DEFAULT NULL COMMENT 'FK children.id, denormalized for scoping',
  organization_id VARCHAR(36) DEFAULT NULL COMMENT 'denormalized for parent-scoped listing',
  ip_address VARCHAR(50) DEFAULT NULL,
  user_agent TEXT DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_seen_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  revoked_at DATETIME DEFAULT NULL COMMENT 'NULL = active; set = revoked',
  INDEX idx_child_sessions_user (user_id),
  INDEX idx_child_sessions_org (organization_id),
  INDEX idx_child_sessions_active (revoked_at),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
