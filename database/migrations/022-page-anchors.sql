BEGIN;

CREATE TABLE IF NOT EXISTS readmax.page_anchor (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES readmax.user(id),
    book_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    target TEXT NOT NULL,
    position DOUBLE PRECISION NOT NULL,
    printed_page INT,
    text TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS page_anchor_user_updated_idx ON readmax.page_anchor (user_id, updated_at, id);

COMMIT;
