# E2E Tests

End-to-end tests using Playwright. The test suite includes both offline-capable tests (workspace, PDF, basic epub) and database-dependent tests (chat, sharing) that require Postgres and Redis.

## Running tests locally

### Prerequisites

1. **Start local services** (Postgres + Redis):

   ```bash
   docker-compose up -d
   ```

2. **Initialize the database**:

   ```bash
   export DATABASE_URL="postgresql://postgres:postgres@localhost:5432/postgres?search_path=readmax"
   bash scripts/init-db.sh
   ```

3. **Set environment variables**:

   ```bash
   export DATABASE_URL="postgresql://postgres:postgres@localhost:5432/postgres?search_path=readmax"
   export REDIS_URL="redis://localhost:6379"
   export WEBAUTHN_RP_ID="localhost"
   export WEBAUTHN_RP_ORIGIN="http://localhost:5173"
   ```

   Or create `.env.local`:

   ```bash
   cp .env.example .env.local
   # Edit .env.local with the above values
   ```

### Run all tests

```bash
pnpm e2e
```

### Run specific tests

```bash
# Run one test file
pnpm playwright test e2e/workspace.spec.ts

# Run one test by name
pnpm playwright test -g "uploads and opens epub"

# Run in UI mode for debugging
pnpm playwright test --ui

# Run in headed mode to see the browser
pnpm playwright test --headed
```

Chat and sharing tests need external services. The [CI workflow](../.github/workflows/ci.yml)
sets up Postgres and Redis, and records which suites need credentials beyond CI.
