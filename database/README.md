# Database

Set `DATABASE_URL` to the Postgres database and run:

```bash
bash scripts/init-db.sh
```

The script applies the baseline schema and then the numbered SQL migrations in order.
The SQL under [readmax](./readmax/) and [migrations](./migrations/) records the schema and its changes.
