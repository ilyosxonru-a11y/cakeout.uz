# Backup and recovery

The database is Cloudflare D1. Two layers of backup:

## 1. Point-in-time restore (built in, last 30 days)

D1 Time Travel keeps every change for 30 days. To undo a mistake:

```bash
cd apps/api
npx wrangler d1 time-travel info cakeout                                   # current bookmark (note it before risky work)
npx wrangler d1 time-travel restore cakeout --timestamp=2026-12-14T09:00:00Z   # or --bookmark=<bookmark>
```

Restoring replaces the whole database with its state at that moment; changes after it are lost (the command prints a
bookmark to undo the restore). **Production restores only with the owner's approval.** Staging: add `--env staging`
and use the database name `cakeout-staging`.

## 2. Off-site copies (beyond 30 days)

```bash
npx wrangler d1 export cakeout --remote --output backups/cakeout-$(date +%F).sql
```

The file contains customer data (names, Telegram ids, phones): keep it encrypted, off the repository
(`backups/` is not committed), and delete old copies on a schedule. Suggested: weekly export, keep 12 weeks — the
storage place is the owner's decision.

To restore a copy into an empty database:

```bash
npx wrangler d1 create cakeout-restore
npx wrangler d1 execute cakeout-restore --remote --file backups/cakeout-YYYY-MM-DD.sql
```

Then point `database_id` in `wrangler.toml` at it (or copy the needed rows back), after checking the counts.

## Drill — 14 December 2026 (staging)

| Step | Result |
|---|---|
| Counts before | orders 5, users 5, stock rows 85, marker 0 |
| Simulated mistake | marker row added, all Chilonzor stock set to 0 |
| Time Travel restore to the earlier bookmark | ✅ marker gone, Chilonzor stock back (11 541), counts unchanged, API healthy |
| Export to file (104 KB) and import into an empty test database | ✅ 404 statements, same counts (orders 5, users 5, stock 85, compartments 156) |

Production has never been restored or exported by this drill.
