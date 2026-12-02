-- Password reset and email verification (README "Accounts").
--
-- auth_tokens holds one row per emailed link. Only the SHA-256 of the random
-- 32-byte token is stored, never the token itself. `purpose` is 'reset' (one
-- hour) or 'verify' (seven days); a token is spent by setting `used_at`, which
-- happens once, atomically. Timestamps are ISO-8601 TEXT like the rest of the
-- schema.
--
-- users.email_verified_at is set when the owner proves the inbox: a verify link,
-- a reset link, or a Google sign-in. It grants nothing by itself; in particular
-- it is not part of the admin check (lib/admin.js), which still requires a
-- linked Google identity and no password.
--
-- Additive only: the code before this migration ignores both.
CREATE TABLE auth_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose    TEXT NOT NULL CHECK (purpose IN ('reset', 'verify')),
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at    TEXT
);

CREATE INDEX auth_tokens_user ON auth_tokens(user_id, purpose);
CREATE INDEX auth_tokens_expires ON auth_tokens(expires_at);

ALTER TABLE users ADD COLUMN email_verified_at TEXT;

-- Accounts Google has vouched for already proved their address.
UPDATE users u SET email_verified_at = u.created_at
WHERE u.email_verified_at IS NULL
  AND EXISTS (SELECT 1 FROM auth_identities i WHERE i.user_id = u.id AND i.provider = 'google');
