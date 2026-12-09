# Runbook: backups and restore

What needs backing up:

| What | Where it lives | Backed up by |
| --- | --- | --- |
| Words, suggestions, votes, accounts, settings | Postgres volume `pgdata` | `ops/backup.sh` (SQL dump) |
| Share-card pictures (the library) | Volume `cardimages` (`IMAGE_DIR`) | `ops/backup.sh` (tar archive) |
| Server settings | `.env` on the server | Copy it somewhere private by hand. It holds secrets and is never in git. |

Back up both data parts together, from the same day, so they match.

## Make a backup

On the server, in the folder with `docker-compose.yml`:

```sh
./ops/backup.sh
```

Files land in `./backups` (set `BACKUP_DIR` to change it):

- `ghande-db-<UTC stamp>.sql.gz`: plain SQL dump, `--clean --if-exists`.
- `cardimages-<UTC stamp>.tar.gz`: the picture volume.

The script keeps the newest 14 of each. Copy the `backups/` folder off the server
(another disk or machine). A backup that stays on the same disk does not protect
against losing that disk.

If the picture volume has another name, set `CARDIMAGES_VOLUME=<name>`. Find it with
`docker volume ls`.

Schedule it with cron, for example daily at 03:15:

```cron
15 3 * * * cd /srv/ghande && ./ops/backup.sh >> /var/log/ghande-backup.log 2>&1
```

## Test a restore (do this at least once a month)

A backup is only useful if it restores. Restore into a scratch database, never the live one:

```sh
PGHOST=127.0.0.1 PGUSER=ghande PGPASSWORD=... ./ops/restore-test.sh backups/ghande-db-<stamp>.sql.gz
```

Run it from a machine that can reach a Postgres server where the user can create databases
(for example a second Postgres container: `docker run --rm -d -e POSTGRES_PASSWORD=test -p 5433:5432 postgres:17-alpine`,
then use `PGHOST=127.0.0.1 PGPORT=5433 PGUSER=postgres PGPASSWORD=test`).

The script creates `ghande_restore_test`, loads the dump, prints row counts for
`users`, `words`, `suggestions`, `votes` and the latest migration, then drops the database.
It passes only if every step succeeds.

Last checked: 2026-12-09, against a local Postgres 16 with a dump of the development
database (migrations up to `018_auth_tokens.sql`). Docker was not available in that
environment, so `ops/backup.sh` itself has not been run end to end yet; run it on the
server once and note the date here.

## Restore on the live server

Only when the live data is lost or broken. Stop the API first so nothing writes during the restore:

```sh
docker compose stop api
gunzip -c backups/ghande-db-<stamp>.sql.gz | docker compose exec -T db psql -U ghande -d ghande -v ON_ERROR_STOP=1
# Pictures: replace the volume's content from the archive.
docker run --rm -v ghande-parsi_cardimages:/data -v "$PWD/backups:/in:ro" alpine \
  sh -c 'rm -rf /data/* && tar -xzf /in/cardimages-<stamp>.tar.gz -C /data'
docker compose start api
curl -s http://localhost:8080/api/health
```

Use the real volume name in place of `ghande-parsi_cardimages`. Check the site: words
load, a sign-in works, and the admin panel shows the expected numbers.

Note: the dump restores accounts with their password hashes and sessions. Sessions
from before the backup become valid again; if that is a concern, sign everyone out
after the restore with `DELETE FROM sessions;` in `psql`.
