# Database

All server persistence lives in the `readmax` Postgres schema. Files in this directory are split into two groups:

- `readmax/` — baseline schema (tables created the first time a database is provisioned). Apply these once, in order, on a fresh database.
- `migrations/` — numbered, forward-only SQL patches applied on top of the baseline. `scripts/migrate.ts` applies each one once and records it in `readmax.schema_migration`.

## Baseline schema

Apply once when provisioning a new database:

```bash
psql "$DATABASE_URL" -f database/readmax/core.sql
psql "$DATABASE_URL" -f database/readmax/annotations.sql
psql "$DATABASE_URL" -f database/readmax/chat.sql
psql "$DATABASE_URL" -f database/readmax/reading-artifacts.sql
psql "$DATABASE_URL" -f database/readmax/settings.sql
```

## Migrations

```bash
pnpm db:migrate
```

This applies pending migrations in file-name order, using `MIGRATION_DATABASE_URL` if it is set and `DATABASE_URL` otherwise.

### Production deploys

The build command in `vercel.json` runs `pnpm db:migrate` after a successful production build. If a migration fails, the deploy fails and the current version stays live. Preview deploys never migrate, because they share the production database.

Migrations need a login that owns the `readmax` tables. The app's login in `DATABASE_URL` cannot change the schema, so set `MIGRATION_DATABASE_URL` in Vercel for Production only. After migrating, the script checks that the app's login can use every table. If it cannot, the deploy fails and prints the `GRANT` to run. To grant access to future tables, run this once with the migration login:

```sql
ALTER DEFAULT PRIVILEGES IN SCHEMA readmax
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO <app role>;
```

### Writing a migration

- Add the next numbered file. Do not edit or rename a migration that has been deployed.
- Keep it compatible with the version that is already live: that version keeps running until the new one replaces it, and stays live if the deploy fails later. Add columns and tables first; remove or rename old ones in a later deploy.
- Each file runs in one transaction with its record, so a failure leaves nothing behind.
- `CREATE INDEX CONCURRENTLY` cannot run in a transaction. Put it in its own file, one statement per `;` at a line end, and use `IF NOT EXISTS`. If a build is interrupted, the run fails and names the unfinished index: drop it, then retry.

### Apply order

| #   | File                                           | Summary                                                                                                                               | Notes                               |
| --- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| 001 | `001-book-id-to-text.sql`                      | Switch `readmax.book.id` from UUID to TEXT so client-generated book ids can be used directly.                                         | Required before 002.                |
| 002 | `002-drop-book-fk-constraints.sql`             | Drop foreign-key constraints from entities that reference `readmax.book(id)` so books can be deleted locally without cascade errors.  | Safe to re-run.                     |
| 003 | `003-highlight-updated-at.sql`                 | Add `updated_at` to `readmax.highlight` for LWW conflict resolution and set-union merge bookkeeping.                                  | Safe to re-run.                     |
| 004 | `004-book-file-hash-unique.sql`                | Add a partial unique index on `readmax.book (user_id, file_hash)` for live rows to dedupe cross-device uploads at the DB level.       | Merged from main.                   |
| 005 | `005-chat-active-stream-and-book-chapters.sql` | Add `chat_session.active_stream_id` for resumable SSE streams. Create `readmax.book_chapters` to cache parsed epub TOC per user/book. | Introduced on the chat-sync branch. |
| 006 | `006-highlight-text-anchor-and-note.sql`       | Add `text_anchor` (JSONB) and `note` (TEXT) columns to `readmax.highlight`. Required by the server-side `create_highlight` AI tool.   | Introduced on the chat-sync branch. |
| 012 | `012-bug-report-admin.sql`                     | Add `bug_report.notes` for triage.                                                                                                    | Safe to re-run.                     |
| 013 | `013-magic-links.sql`                          | Add `readmax.magic_link` for timeboxed login links.                                                                                   | Safe to re-run.                     |
| 015 | `015-reading-artifacts.sql`                    | Add deduplicated ingest units, current reading artifacts, and wiki-style artifact revisions.                                          | Safe to re-run.                     |
| 016 | `016-reading-ingest-queue.sql`                 | Add due/retry fields, one per-user ReadingScribe lease, and per-unit token usage records.                                             | Apply after 015; safe to re-run.    |
| 022 | `022-page-anchors.sql`                         | Add `page_anchor` for printed page numbers and page photos.                                                                           | Safe to re-run.                     |
