-- Up Migration
CREATE TABLE user_accounts (
  user_id uuid PRIMARY KEY REFERENCES users(id),
  username text NOT NULL UNIQUE CHECK (username ~ '^[a-z0-9][a-z0-9._-]{2,31}$'),
  password_hash text NOT NULL,
  active boolean NOT NULL DEFAULT true
);

CREATE TABLE auth_sessions (
  token_hash text PRIMARY KEY CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  user_id uuid NOT NULL REFERENCES user_accounts(user_id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE INDEX auth_sessions_expires_at_idx ON auth_sessions(expires_at);

-- Down Migration
DROP TABLE auth_sessions;
DROP TABLE user_accounts;
