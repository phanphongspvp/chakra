#!/usr/bin/env bash
# Cron on the VPS (every 5 minutes). Sends a Telegram message when the disk is almost full
# or a container is not running/healthy. Needs /opt/chakra/monitor.env with
# TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID. Messages never contain secrets or user data.
set -euo pipefail
repo_root="$(git -C "$(dirname "${BASH_SOURCE[0]}")" rev-parse --show-toplevel)"
cd "$repo_root"
# shellcheck disable=SC1091
source monitor.env

problems=()
used="$(df --output=pcent / | tail -1 | tr -dc '0-9')"
[ "$used" -lt 85 ] || problems+=("Disk is ${used}% full")

for service in postgres api web cloudflared; do
  state="$(docker inspect -f '{{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{end}}' "chakra-${service}-1" 2>/dev/null || echo missing)"
  case "$state" in
    "running healthy"|"running ") ;;
    *) problems+=("${service}: ${state}") ;;
  esac
done

[ "${#problems[@]}" -gt 0 ] || exit 0
text="chakra alert on $(hostname): $(IFS='; '; echo "${problems[*]}")"
curl -fsS -m 10 "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage" \
  --data-urlencode "chat_id=${TELEGRAM_CHAT_ID}" --data-urlencode "text=${text}" >/dev/null
