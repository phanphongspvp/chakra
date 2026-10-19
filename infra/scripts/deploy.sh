#!/usr/bin/env bash
# Run on the VPS inside /opt/chakra: ./deploy.sh <image-tag>   (e.g. sha-1a2b3c4)
# Pulls prebuilt images, runs migrations, starts services, checks health.
# Rollback: run it again with the previous tag (printed as "previous tag").
set -euo pipefail
cd "$(dirname "$0")"

tag="${1:?usage: ./deploy.sh <image-tag>}"
[[ "$tag" =~ ^[A-Za-z0-9_.-]+$ ]] || { echo "invalid tag" >&2; exit 2; }
[ -f .env ] || { echo ".env is missing (see README, section VPS)" >&2; exit 2; }

previous="$(cat .image-tag 2>/dev/null || echo none)"
echo "previous tag: $previous"

export IMAGE_TAG="$tag"
compose=(docker compose --env-file .env -f compose.prod.yaml)
"${compose[@]}" pull
"${compose[@]}" up -d --remove-orphans --wait

domain="$(sed -n 's/^DOMAIN=//p' .env)"
for _ in 1 2 3 4 5 6; do
  if curl -fsS "https://${domain}/api/health" >/dev/null; then
    echo "$tag" > .image-tag
    echo "deployed: $tag"
    exit 0
  fi
  sleep 5
done
echo "health check failed. Roll back with: ./deploy.sh $previous" >&2
exit 1
