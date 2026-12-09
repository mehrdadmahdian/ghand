#!/usr/bin/env bash
# Backs up the Ghande Parsi database and the share-card picture volume.
# Run from the folder that holds docker-compose.yml. See docs/runbook-backup.md.
set -euo pipefail

DEST="${BACKUP_DIR:-./backups}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
# Docker names the volume after the folder: "<folder>_cardimages", unless CARDIMAGES_VOLUME says otherwise.
VOLUME="${CARDIMAGES_VOLUME:-$(basename "$PWD" | tr 'A-Z' 'a-z' | tr -cd 'a-z0-9_-')_cardimages}"

mkdir -p "$DEST"

# 1. Database: plain SQL, compressed. --clean/--if-exists lets restore drop old objects first.
docker compose exec -T db pg_dump -U ghande -d ghande --no-owner --clean --if-exists \
  | gzip > "$DEST/ghande-db-$STAMP.sql.gz"

# 2. Share-card pictures (uploads). Read-only mount, so the live site is not touched.
docker run --rm -v "$VOLUME:/data:ro" -v "$(cd "$DEST" && pwd):/out" alpine \
  tar -czf "/out/cardimages-$STAMP.tar.gz" -C /data . 2>/dev/null || echo "note: no picture volume '$VOLUME' yet; skipped"

# Keep the newest 14 of each kind.
ls -1t "$DEST"/ghande-db-*.sql.gz 2>/dev/null | tail -n +15 | xargs -r rm -f
ls -1t "$DEST"/cardimages-*.tar.gz 2>/dev/null | tail -n +15 | xargs -r rm -f

echo "backup written to $DEST (stamp $STAMP)"
