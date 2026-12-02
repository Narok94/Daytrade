CREATE SCHEMA IF NOT EXISTS daytrade;

CREATE TABLE IF NOT EXISTS daytrade.users (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    username text NOT NULL UNIQUE CHECK (username ~ '^[a-z0-9_.-]{3,40}$'),
    password_hash text NOT NULL,
    is_admin boolean NOT NULL DEFAULT false,
    is_paused boolean NOT NULL DEFAULT false,
    legacy_local_id integer UNIQUE CHECK (legacy_local_id > 0),
    created_at timestamptz NOT NULL DEFAULT now(),
    last_login_at timestamptz
);

CREATE TABLE IF NOT EXISTS daytrade.sessions (
    token_hash text PRIMARY KEY,
    user_id integer NOT NULL REFERENCES daytrade.users(id) ON DELETE CASCADE,
    expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS daytrade_sessions_user ON daytrade.sessions(user_id);

CREATE TABLE IF NOT EXISTS daytrade.settings (
    key text PRIMARY KEY,
    secret_hash text NOT NULL
);

CREATE TABLE IF NOT EXISTS daytrade.auth_limits (
    key text PRIMARY KEY,
    count integer NOT NULL,
    expires_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS daytrade.journals (
    user_id integer PRIMARY KEY REFERENCES daytrade.users(id),
    revision integer NOT NULL DEFAULT 0,
    payload jsonb NOT NULL
);

CREATE TABLE IF NOT EXISTS daytrade.legacy_backups (
    user_id integer NOT NULL REFERENCES daytrade.users(id),
    fingerprint text NOT NULL,
    legacy_local_id integer NOT NULL,
    raw_journal text,
    raw_trash text,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, fingerprint)
);

ALTER TABLE daytrade.journals ENABLE ROW LEVEL SECURITY;
ALTER TABLE daytrade.journals FORCE ROW LEVEL SECURITY;
ALTER TABLE daytrade.legacy_backups ENABLE ROW LEVEL SECURITY;
ALTER TABLE daytrade.legacy_backups FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS owner_only ON daytrade.journals;
CREATE POLICY owner_only ON daytrade.journals
    USING (user_id = nullif(current_setting('daytrade.user_id', true), '')::integer)
    WITH CHECK (user_id = nullif(current_setting('daytrade.user_id', true), '')::integer);

DROP POLICY IF EXISTS owner_only ON daytrade.legacy_backups;
CREATE POLICY owner_only ON daytrade.legacy_backups
    USING (user_id = nullif(current_setting('daytrade.user_id', true), '')::integer)
    WITH CHECK (user_id = nullif(current_setting('daytrade.user_id', true), '')::integer);
