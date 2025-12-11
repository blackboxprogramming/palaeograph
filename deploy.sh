#!/usr/bin/env bash
set -euo pipefail

# Build and publish the current checkout into the releases tree so nginx can
# serve /srv/server/paleograph/releases/current as a static root.

command -v npm >/dev/null 2>&1 || {
  echo "npm is required to build Paleograph" >&2
  exit 1
}

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEPLOY_ROOT="$PROJECT_ROOT/releases"
CURRENT_DIR="$DEPLOY_ROOT/current"
BACKUP_DIR="$DEPLOY_ROOT/backups"
TMP_DIR="$DEPLOY_ROOT/.deploy_tmp"

mkdir -p "$CURRENT_DIR" "$BACKUP_DIR"

echo "Installing dependencies…"
npm install

echo "Building production bundle…"
npm run build

rm -rf "$TMP_DIR"
mkdir -p "$TMP_DIR"
cp -R "$PROJECT_ROOT/dist/." "$TMP_DIR/"

timestamp="$(date +%Y%m%d-%H%M%S)"
backup_path="$BACKUP_DIR/$timestamp"

rsync -a --delete "$TMP_DIR/" "$CURRENT_DIR/"
rsync -a --delete "$TMP_DIR/" "$backup_path/"

echo "Release updated. Current path: $CURRENT_DIR"
echo "Backup created at $backup_path"
