#!/usr/bin/env bash
set -euo pipefail

# Clones the exact official OpenWA v0.42.0 repository for inspection or source builds.
OPENWA_REPO="https://github.com/rmyndharis/OpenWA.git"
OPENWA_TAG="v0.42.0"
TARGET_DIR="$(dirname "$0")/../upstream"

if [ -d "$TARGET_DIR/.git" ]; then
  echo "Upstream OpenWA already present at $TARGET_DIR"
  git -C "$TARGET_DIR" fetch --tags --depth 1
  git -C "$TARGET_DIR" checkout "$OPENWA_TAG"
else
  git clone --branch "$OPENWA_TAG" --depth 1 "$OPENWA_REPO" "$TARGET_DIR"
fi

echo "Verifying expected OpenWA v0.42.0 structure:"
for path in src dashboard sdk docs openapi.json Dockerfile docker-compose.yml .env.example package.json; do
  if [ -e "$TARGET_DIR/$path" ]; then
    echo "  [OK] $path"
  else
    echo "  [MISSING] $path"
  fi
done
