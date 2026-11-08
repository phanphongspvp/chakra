#!/usr/bin/env bash
# Build and deploy production on the VPS from the /opt/chakra git checkout.
#
#   ./infra/scripts/deploy.sh                 # fetch and deploy origin/release-prd
#   ./infra/scripts/deploy.sh --rollback TAG  # redeploy a local image tag
#
# Production images are built locally on the VPS. No registry is used.
# PostgreSQL and Caddy volumes are preserved; this script never runs `down -v`.
set -euo pipefail

for cmd in docker git curl flock; do
  command -v "$cmd" >/dev/null 2>&1 || {
    echo "missing required command: $cmd" >&2
    exit 2
  }
done

compose_version="$(docker compose version --short 2>/dev/null || true)"
if [ -z "$compose_version" ]; then
  compose_version="$(docker compose version 2>/dev/null \
    | sed -n 's/.*version v\?\([0-9][0-9.]*\).*/\1/p' | head -n 1)"
fi
compose_version="${compose_version#v}"
compose_major="${compose_version%%.*}"
compose_rest="${compose_version#*.}"
compose_minor="${compose_rest%%.*}"
if [[ ! "$compose_major" =~ ^[0-9]+$ ]] || [[ ! "$compose_minor" =~ ^[0-9]+$ ]]; then
  echo "cannot determine Docker Compose version; 2.20 or newer is required" >&2
  exit 2
fi
if [ "$compose_major" -lt 2 ] || { [ "$compose_major" -eq 2 ] && [ "$compose_minor" -lt 20 ]; }; then
  echo "Docker Compose 2.20 or newer is required (found: $compose_version)" >&2
  exit 2
fi

script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
repo_root="$(git -C "$script_dir" rev-parse --show-toplevel 2>/dev/null)" || {
  echo "deploy.sh must run from a git checkout of the repository" >&2
  exit 2
}
cd "$repo_root"

usage() {
  cat >&2 <<'USAGE'
usage: deploy.sh [--expect <full-commit-sha>]
       deploy.sh --rollback <sha-xxxxxxxxxxxx>

  (no arguments)  fetch origin/release-prd, build images on this VPS and deploy them
  --expect SHA    only deploy if origin/release-prd is exactly this commit
  --rollback TAG  redeploy an existing local image tag without fetching or building
USAGE
}

mode="deploy"
rollback_tag=""
expected_commit=""
while [ "$#" -gt 0 ]; do
  case "$1" in
    --expect)
      [ "$#" -eq 2 ] || { usage; exit 2; }
      expected_commit="$2"
      shift 2
      ;;
    --rollback)
      [ "$#" -eq 2 ] || { usage; exit 2; }
      mode="rollback"
      rollback_tag="$2"
      shift 2
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      usage
      exit 2
      ;;
  esac
done

if [ "$mode" = "rollback" ] && [ -n "$expected_commit" ]; then
  echo "--expect cannot be combined with --rollback" >&2
  exit 2
fi
if [ -n "$expected_commit" ] && [[ ! "$expected_commit" =~ ^[0-9a-f]{40}$ ]]; then
  echo "--expect must be a full 40-character commit SHA" >&2
  exit 2
fi

[ -f .env ] || { echo ".env is missing in $repo_root" >&2; exit 2; }
[ -f compose.prod.yaml ] || { echo "compose.prod.yaml is missing in $repo_root" >&2; exit 2; }

api_domain="$(sed -n 's/^API_DOMAIN=//p' .env | head -n 1)"
[[ "$api_domain" =~ ^[A-Za-z0-9.-]+$ ]] || {
  echo "API_DOMAIN in .env must contain only letters, digits, dots and hyphens" >&2
  exit 2
}

# Health check dùng `curl -k` vì chứng chỉ do Cloudflare Origin CA cấp, nên kiểm tra
# chứng chỉ ngay tại tệp trước khi thay container để không bỏ sót hết hạn.
origin_cert="$repo_root/infra/caddy/origin/api.pem"
[ -f "$origin_cert" ] || {
  echo "missing Cloudflare Origin CA certificate: infra/caddy/origin/api.pem" >&2
  exit 2
}
if command -v openssl >/dev/null 2>&1 && openssl x509 -noout -in "$origin_cert" >/dev/null 2>&1; then
  if ! openssl x509 -checkend 0 -noout -in "$origin_cert" >/dev/null 2>&1; then
    echo "Cloudflare Origin CA certificate has expired: infra/caddy/origin/api.pem" >&2
    exit 2
  fi
  if ! openssl x509 -checkend 1209600 -noout -in "$origin_cert" >/dev/null 2>&1; then
    echo "warning: Cloudflare Origin CA certificate expires within 14 days" >&2
  fi
fi

validate_tag() {
  [[ "$1" =~ ^sha-[0-9a-f]{7,40}$ ]]
}

images_exist() {
  local tag="$1"
  docker image inspect "chakra-api:$tag" >/dev/null 2>&1 || return 1
  docker image inspect "chakra-caddy:$tag" >/dev/null 2>&1 && return 0
  # Ảnh Caddy trước 3c mang tên chakra-web; gắn thêm tên mới để compose dùng được khi rollback.
  docker image inspect "chakra-web:$tag" >/dev/null 2>&1 || return 1
  docker tag "chakra-web:$tag" "chakra-caddy:$tag" >/dev/null 2>&1
}

# Serialize deployments started by GitHub Actions and by hand.
exec 9>"$repo_root/.deploy.lock"
if ! flock -n 9; then
  echo "another deployment is already running" >&2
  exit 3
fi

container_state() {
  local service="$1" id state
  id="$(docker compose --env-file .env -f "$health_compose" ps -q "$service" 2>/dev/null || true)"
  [ -n "$id" ] || return 1
  state="$(docker inspect -f '{{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{end}}' "$id" 2>/dev/null || true)"
  # Khi container không có healthcheck, format trên để lại một dấu cách sau Status
  # ("running "), nên chuẩn hoá để so sánh chỉ cần một dạng "running".
  state="${state% }"
  case "$service" in
    # Ảnh Caddy mới có HEALTHCHECK nên trạng thái có thể là "running healthy";
    # ảnh cũ không có healthcheck nên chỉ là "running". Cả hai đều hợp lệ.
    caddy) [[ "$state" == "running" || "$state" == "running healthy" ]] ;;
    *) [ "$state" = "running healthy" ] ;;
  esac
}

migration_ok() {
  local id code
  id="$(docker compose --env-file .env -f "$health_compose" ps -a -q migrate 2>/dev/null || true)"
  [ -n "$id" ] || return 1
  code="$(docker inspect -f '{{.State.ExitCode}}' "$id" 2>/dev/null || true)"
  [ "$code" = "0" ]
}

containers_healthy() {
  container_state postgres && container_state api && container_state caddy && migration_ok
}

http_checks() {
  local health me
  # Gọi vòng qua Caddy trên máy; chứng chỉ API do Cloudflare Origin CA cấp nên dùng -k cho
  # kiểm tra nội bộ, còn trình duyệt đi qua Cloudflare với Full (strict).
  health="$(curl -sSk --noproxy '*' --resolve "${api_domain}:443:127.0.0.1" \
    -o /dev/null -w '%{http_code}' --max-time 10 \
    "https://${api_domain}/api/health" 2>/dev/null || true)"
  me="$(curl -sSk --noproxy '*' --resolve "${api_domain}:443:127.0.0.1" \
    -o /dev/null -w '%{http_code}' --max-time 10 \
    "https://${api_domain}/api/auth/me" 2>/dev/null || true)"
  [ "$health" = "200" ] && [ "$me" = "401" ]
}

health_checks() {
  local _
  for _ in {1..12}; do
    if containers_healthy && http_checks; then
      return 0
    fi
    sleep 5
  done
  return 1
}

apply_tag() {
  local tag="$1" compose_file="${2:-compose.prod.yaml}"
  echo "Applying image tag $tag"
  # Export so later `docker compose ps/up` calls can resolve ${IMAGE_TAG}.
  export IMAGE_TAG="$tag"
  docker compose --env-file .env -f "$compose_file" \
    up -d --remove-orphans --wait
}

previous_tag=""
rollback_compose=""
health_compose="compose.prod.yaml"

rollback_or_fail() {
  local reason="$1"
  echo "$reason" >&2
  if [ -z "$previous_tag" ]; then
    echo "No previous local image tag is available. Manual intervention required." >&2
    exit 1
  fi
  if ! images_exist "$previous_tag"; then
    echo "Local images for $previous_tag are missing. Manual intervention required." >&2
    exit 1
  fi
  echo "Rolling back to $previous_tag" >&2
  health_compose="${rollback_compose:-compose.prod.yaml}"
  if ! apply_tag "$previous_tag" "$health_compose"; then
    echo "Rollback apply failed. Manual intervention required." >&2
    exit 1
  fi
  if ! health_checks; then
    echo "Rollback health checks failed. Manual intervention required." >&2
    exit 1
  fi
  printf '%s\n' "$previous_tag" > .image-tag
  echo "Rollback to $previous_tag succeeded; deployment failed." >&2
  exit 1
}

if [ "$mode" = "rollback" ]; then
  validate_tag "$rollback_tag" || {
    echo "invalid rollback tag: expected sha-<7-40 hex>" >&2
    exit 2
  }
  images_exist "$rollback_tag" || {
    echo "local images for $rollback_tag are missing" >&2
    exit 1
  }
  health_compose="compose.prod.yaml"
  if [ -f .deployed-compose.yaml ]; then
    health_compose=".deployed-compose.yaml"
  fi
  if ! apply_tag "$rollback_tag" "$health_compose"; then
    echo "rollback apply failed" >&2
    exit 1
  fi
  if ! health_checks; then
    echo "rollback health checks failed; manual intervention required" >&2
    exit 1
  fi
  printf '%s\n' "$rollback_tag" > .image-tag
  echo "rolled back: $rollback_tag"
  exit 0
fi

branch="$(git symbolic-ref --short HEAD 2>/dev/null || true)"
[ "$branch" = "release-prd" ] || {
  echo "deploy must run on release-prd (current: ${branch:-detached HEAD})" >&2
  exit 2
}

if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  echo "tracked changes exist in $repo_root; commit or discard them before deploying" >&2
  exit 2
fi

rollback_compose="$repo_root/.deployed-compose.yaml"
if [ ! -f "$rollback_compose" ]; then
  # First VPS-native deploy: assume the checked-out compose matches the running containers.
  cp compose.prod.yaml "$rollback_compose"
fi

echo "Fetching origin/release-prd"
if ! GIT_TERMINAL_PROMPT=0 git fetch --prune origin release-prd; then
  echo "git fetch failed" >&2
  exit 1
fi
if [ -n "$expected_commit" ]; then
  remote_commit="$(git rev-parse origin/release-prd)"
  if [ "$remote_commit" != "$expected_commit" ]; then
    echo "origin/release-prd is at $remote_commit, not the verified commit $expected_commit; retry after the newer deployment" >&2
    exit 1
  fi
fi
if ! git merge --ff-only origin/release-prd; then
  echo "release-prd cannot be fast-forwarded; manual intervention required" >&2
  exit 1
fi

target_commit="$(git rev-parse HEAD)"
if [ -n "$expected_commit" ] && [ "$target_commit" != "$expected_commit" ]; then
  echo "release-prd is at $target_commit, not the verified commit $expected_commit; retry after the newer deployment" >&2
  exit 1
fi
target_tag="sha-$(git rev-parse --short=12 HEAD)"
validate_tag "$target_tag" || {
  echo "computed target tag is invalid: $target_tag" >&2
  exit 2
}

if [ -f .image-tag ]; then
  previous_tag="$(tr -d '[:space:]' < .image-tag)"
fi
if [ -n "$previous_tag" ]; then
  validate_tag "$previous_tag" || {
    echo "stored .image-tag is invalid: $previous_tag" >&2
    exit 2
  }
fi
if [ -n "$previous_tag" ] && images_exist "$previous_tag"; then
  echo "Previous local image tag: $previous_tag"
else
  echo "No previous local images available for rollback"
  previous_tag=""
fi

echo "Deploying $target_commit as $target_tag"
if ! IMAGE_TAG="$target_tag" docker compose --env-file .env -f compose.prod.yaml build api caddy; then
  echo "Docker build failed; running containers were not changed" >&2
  exit 1
fi

# Kiểm tra Caddyfile trước khi thay container: lỗi cấu hình sẽ làm Caddy không lên,
# nên dừng tại đây thay vì để gián đoạn rồi mới rollback.
if ! IMAGE_TAG="$target_tag" docker compose --env-file .env -f compose.prod.yaml \
  run --rm -T --no-deps caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile; then
  echo "Caddy configuration is invalid; running containers were not changed" >&2
  exit 1
fi

if ! apply_tag "$target_tag"; then
  rollback_or_fail "Applying $target_tag failed."
fi

if ! health_checks; then
  rollback_or_fail "Health checks failed for $target_tag."
fi

printf '%s\n' "$target_tag" > .image-tag
cp compose.prod.yaml "$rollback_compose"
echo "deployed: $target_tag ($target_commit)"
