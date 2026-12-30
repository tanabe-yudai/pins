-- People who have logged in. The IdP's subject identifies them, because an email can change.
CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    issuer TEXT NOT NULL,
    subject TEXT NOT NULL,
    email TEXT NOT NULL,
    name TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT users_issuer_subject_key UNIQUE (issuer, subject)
);

-- Emails (in lower case) invited by an administrator. The first login with the
-- email sets user_id; from then on the invitation belongs to that user.
CREATE TABLE IF NOT EXISTS invitations (
    id SERIAL PRIMARY KEY,
    email TEXT NOT NULL,
    user_id INTEGER REFERENCES users(id),
    invited_by INTEGER NOT NULL REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT invitations_email_key UNIQUE (email)
);

CREATE INDEX IF NOT EXISTS idx_invitations_user_id ON invitations(user_id);

-- Login sessions. The cookie holds the session ID; only its hash is stored here.
CREATE TABLE IF NOT EXISTS sessions (
    id_hash CHAR(64) PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);
