#!/usr/bin/env bash
# Behaviour tests for infra/scripts/deploy.sh using fake git/docker/curl/flock.
# Run from anywhere: bash infra/scripts/deploy.test.sh
set -euo pipefail

repo_source="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd)"
deploy_source="$repo_source/infra/scripts/deploy.sh"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

bin="$work/bin"
mkdir -p "$bin"

cat > "$bin/git" <<'FAKE'
#!/usr/bin/env bash
printf 'git %s\n' "$*" >> "${CMD_LOG:?}"
case "$*" in
  *"rev-parse --show-toplevel"*) printf '%s\n' "${FAKE_REPO_ROOT:?}"; exit 0 ;;
  *"symbolic-ref --short HEAD"*) printf '%s\n' "${FAKE_BRANCH:-release-prd}"; exit 0 ;;
  *"status --porcelain --untracked-files=no"*) printf '%s' "${FAKE_GIT_DIRTY:-}"; exit 0 ;;
  *"fetch --prune origin release-prd"*) exit "${FAKE_FETCH_STATUS:-0}" ;;
  *"merge --ff-only origin/release-prd"*) exit "${FAKE_MERGE_STATUS:-0}" ;;
  *"rev-parse --short=12 HEAD"*) printf '%s\n' "${FAKE_SHORT_SHA:-abcdef123456}"; exit 0 ;;
  *"rev-parse origin/release-prd"*) printf '%s\n' "${FAKE_REMOTE_COMMIT:-abcdef1234567890abcdef1234567890abcdef12}"; exit 0 ;;
  *"rev-parse HEAD"*) printf '%s\n' "${FAKE_COMMIT:-abcdef1234567890abcdef1234567890abcdef12}"; exit 0 ;;
  *) exit 0 ;;
esac
FAKE

cat > "$bin/docker" <<'FAKE'
#!/usr/bin/env bash
printf 'docker %s\n' "$*" >> "${CMD_LOG:?}"
case "$*" in
  *" build "*|*" up "*) printf 'tag=%s\n' "${IMAGE_TAG:-none}" >> "$CMD_LOG" ;;
esac
if [ "$1" = "image" ] && [ "$2" = "inspect" ]; then
  [ "${FAKE_IMAGES_MISSING:-0}" = "1" ] && exit 1
  # Mô phỏng VPS trước khi đổi tên ảnh: chỉ có chakra-web, chưa có chakra-caddy.
  if [ "${FAKE_LEGACY_CADDY_ONLY:-0}" = "1" ] && [[ "$3" == chakra-caddy:* ]]; then
    exit 1
  fi
  exit 0
fi
if [ "$1" = "compose" ] && [ "$2" = "version" ]; then
  printf '%s\n' "${FAKE_COMPOSE_VERSION:-2.20.0}"
  exit 0
fi
if [ "$1" = "inspect" ]; then
  id="${!#}"
  case "$id" in
    *migrate*) printf '0\n' ;;
    *caddy*) printf '%s\n' "${FAKE_CADDY_STATE:-running healthy}" ;;
    *) printf 'running healthy\n' ;;
  esac
  exit 0
fi
case "$*" in
  *" build "*) exit "${FAKE_BUILD_STATUS:-0}" ;;
  # Image Caddy chính thức không có ENTRYPOINT, nên phải gọi rõ binary `caddy caddy validate`.
  # Nếu chỉ truyền `validate`, Docker sẽ báo không tìm thấy lệnh (mã 127).
  *" run "*" validate "*)
    if [[ "$*" == *" caddy caddy validate "* ]]; then
      exit "${FAKE_CADDY_VALIDATE_STATUS:-0}"
    fi
    echo "exec: validate: executable file not found in \$PATH" >&2
    exit 127
    ;;
  *" ps -a -q migrate"*) printf 'id-migrate\n'; exit 0 ;;
  *" ps -q "*)
    service="${!#}"
    case "$service" in
      api) printf 'id-api\n' ;;
      postgres) printf 'id-postgres\n' ;;
      caddy) printf 'id-caddy\n' ;;
      *) printf 'id-other\n' ;;
    esac
    exit 0
    ;;
  *" up "*)
    n="$(cat "$UP_COUNT_FILE" 2>/dev/null || printf '0')"
    n=$((n + 1))
    printf '%s\n' "$n" > "$UP_COUNT_FILE"
    if [ "$n" -eq 1 ]; then
      exit "${FAKE_UP_STATUS:-0}"
    fi
    exit "${FAKE_ROLLBACK_UP_STATUS:-0}"
    ;;
  *) exit 0 ;;
esac
FAKE

cat > "$bin/curl" <<'FAKE'
#!/usr/bin/env bash
printf 'curl %s\n' "$*" >> "${CMD_LOG:?}"
url="${!#}"
if [[ "$url" == */api/auth/me ]]; then
  up="$(cat "$UP_COUNT_FILE" 2>/dev/null || printf '0')"
  if [ "$up" -ge 2 ]; then
    printf '%s' "${FAKE_ME_CODE_ROLLBACK:-${FAKE_ME_CODE:-401}}"
  else
    printf '%s' "${FAKE_ME_CODE:-401}"
  fi
  exit 0
fi
n="$(cat "$HEALTH_COUNT_FILE" 2>/dev/null || printf '0')"
n=$((n + 1))
printf '%s\n' "$n" > "$HEALTH_COUNT_FILE"
up="$(cat "$UP_COUNT_FILE" 2>/dev/null || printf '0')"
if [ "$up" -ge 2 ]; then
  printf '%s' "${FAKE_HEALTH_ROLLBACK:-200}"
else
  printf '%s' "${FAKE_HEALTH_NEW:-200}"
fi
exit 0
FAKE

cat > "$bin/flock" <<'FAKE'
#!/usr/bin/env bash
printf 'flock %s\n' "$*" >> "${CMD_LOG:?}"
exit "${FAKE_LOCK_STATUS:-0}"
FAKE

cat > "$bin/sleep" <<'FAKE'
#!/usr/bin/env bash
exit 0
FAKE

chmod +x "$bin/git" "$bin/docker" "$bin/curl" "$bin/flock" "$bin/sleep"

failures=0
pass() { printf 'PASS %s\n' "$1"; }
fail() { printf 'FAIL %s\n' "$1"; failures=$((failures + 1)); }

setup_repo() {
  local name="$1" previous="${2:-}"
  local repo="$work/cases/$name/repo"
  mkdir -p "$repo/infra/scripts" "$repo/infra/caddy/origin"
  cp "$deploy_source" "$repo/infra/scripts/deploy.sh"
  printf 'DOMAIN=app.example.test\nAPI_DOMAIN=api.example.test\nPOSTGRES_PASSWORD=test-only\n' > "$repo/.env"
  printf 'dummy origin certificate\n' > "$repo/infra/caddy/origin/api.pem"
  cp "$repo_source/compose.prod.yaml" "$repo/compose.prod.yaml"
  if [ -n "$previous" ]; then
    printf '%s\n' "$previous" > "$repo/.image-tag"
  fi
  printf '%s\n' "$repo"
}

run_case() {
  local name="$1" repo="$2"
  shift 2
  local dir="$work/cases/$name"
  mkdir -p "$dir"
  : > "$dir/cmd.log"
  : > "$dir/out.log"
  printf '0\n' > "$dir/health.count"
  printf '0\n' > "$dir/up.count"

  local -a envs=()
  while [ "$#" -gt 0 ] && [ "$1" != "--" ]; do
    envs+=("$1")
    shift
  done
  if [ "$#" -gt 0 ]; then shift; fi

  local code
  set +e
  env PATH="$bin:$PATH" \
    FAKE_REPO_ROOT="$repo" \
    CMD_LOG="$dir/cmd.log" \
    HEALTH_COUNT_FILE="$dir/health.count" \
    UP_COUNT_FILE="$dir/up.count" \
    "${envs[@]}" \
    bash "$repo/infra/scripts/deploy.sh" "$@" > "$dir/out.log" 2>&1
  code=$?
  set -e
  printf '%s\n' "$code" > "$dir/code"
  printf '%s\n' "$dir"
}

expect_exit() {
  local name="$1" dir="$2" expected="$3"
  local actual
  actual="$(cat "$dir/code")"
  if [ "$actual" = "$expected" ]; then
    pass "$name exit=$expected"
  else
    fail "$name exit=$actual (expected $expected)"
    sed 's/^/  out: /' "$dir/out.log"
  fi
}

expect_out() {
  local name="$1" dir="$2" text="$3"
  if grep -Fq -- "$text" "$dir/out.log"; then
    pass "$name output contains: $text"
  else
    fail "$name output missing: $text"
    sed 's/^/  out: /' "$dir/out.log"
  fi
}

expect_log() {
  local name="$1" dir="$2" text="$3"
  if grep -Fq -- "$text" "$dir/cmd.log"; then
    pass "$name log contains: $text"
  else
    fail "$name log missing: $text"
    sed 's/^/  log: /' "$dir/cmd.log"
  fi
}

expect_log_absent() {
  local name="$1" dir="$2" text="$3"
  if grep -Fq -- "$text" "$dir/cmd.log"; then
    fail "$name log unexpectedly contains: $text"
    sed 's/^/  log: /' "$dir/cmd.log"
  else
    pass "$name log does not contain: $text"
  fi
}

expect_tag() {
  local name="$1" repo="$2" expected="$3"
  local actual=""
  [ -f "$repo/.image-tag" ] && actual="$(cat "$repo/.image-tag")"
  if [ "$actual" = "$expected" ]; then
    pass "$name .image-tag=$expected"
  else
    fail "$name .image-tag=$actual (expected $expected)"
  fi
}

# 0. Production compose must pass the real AI providers and key to the API.
#    Without these, the API silently falls back to fake STT/LLM/TTS on the VPS.
#    Check only the api service so moving a variable elsewhere cannot pass.
compose_file="$repo_source/compose.prod.yaml"
api_compose="$(awk '
  /^  api:/ { in_api = 1 }
  in_api && /^  [A-Za-z0-9_-]+:/ && !/^  api:/ { exit }
  in_api { print }
' "$compose_file")"
expect_compose_line() {
  local label="$1" line="$2"
  if [[ "$api_compose" == *"$line"* ]]; then
    pass "compose.prod.yaml api: $label"
  else
    fail "compose.prod.yaml api must set $label"
  fi
}
expect_compose_line "LLM_PROVIDER=gemini" "LLM_PROVIDER: gemini"
expect_compose_line "STT_PROVIDER=gemini" "STT_PROVIDER: gemini"
expect_compose_line "TTS_PROVIDER=gemini" "TTS_PROVIDER: gemini"
expect_compose_line "GEMINI_API_KEY required" "GEMINI_API_KEY: \${GEMINI_API_KEY:?set in .env}"
expect_compose_line "LLM_MODEL defaults to 3.5 Flash-Lite" "LLM_MODEL: \${LLM_MODEL:-gemini-3.5-flash-lite}"
expect_compose_line "STT_MODEL defaults to 3.5 Flash-Lite" "STT_MODEL: \${STT_MODEL:-gemini-3.5-flash-lite}"
expect_compose_line "LLM token budget covers Flash reasoning" "LLM_MAX_OUTPUT_TOKENS: \${LLM_MAX_OUTPUT_TOKENS:-1000}"

# 0b. Caddy image và biến môi trường phải giữ khả năng rollback qua mốc 3c:
#     ảnh trước 3c đọc DOMAIN cho site web cũ.
caddy_compose="$(awk '
  /^  caddy:/ { in_caddy = 1 }
  in_caddy && /^  [A-Za-z0-9_-]+:/ && !/^  caddy:/ { exit }
  in_caddy { print }
' "$compose_file")"
expect_caddy_line() {
  local label="$1" line="$2"
  if [[ "$caddy_compose" == *"$line"* ]]; then
    pass "compose.prod.yaml caddy: $label"
  else
    fail "compose.prod.yaml caddy must keep $label"
  fi
}
expect_caddy_line "image chakra-caddy" 'image: chakra-caddy:${IMAGE_TAG:?set IMAGE_TAG}'
expect_caddy_line "Dockerfile.caddy" 'dockerfile: infra/Dockerfile.caddy'
expect_caddy_line "DOMAIN for rollback across 3c" 'DOMAIN: ${DOMAIN:?set in .env}'

# 0c. Caddy phải đọc IP người dùng từ Cloudflare và ghi lại IP đã xác minh,
#     nếu thiếu thì giới hạn đăng nhập tính theo IP của Cloudflare edge.
caddyfile="$repo_source/infra/Caddyfile"
expect_caddyfile_line() {
  local label="$1" text="$2"
  if grep -Fq -- "$text" "$caddyfile"; then
    pass "Caddyfile: $label"
  else
    fail "Caddyfile must contain: $text"
  fi
}
expect_caddyfile_line "trust Cloudflare ranges" 'trusted_proxies static '
expect_caddyfile_line "strict right-to-left parsing" 'trusted_proxies_strict'
expect_caddyfile_line "read CF-Connecting-IP" 'client_ip_headers cf-connecting-ip'
expect_caddyfile_line "forward the verified client IP" 'header_up X-Forwarded-For {client_ip}'
caddy_trusted="$(sed -n '/trusted_proxies static/,/client_ip_headers/p' "$caddyfile")"
if [[ "$caddy_trusted" =~ [0-9]+\.[0-9]+\.[0-9]+\.[0-9]+/[0-9]+ ]]; then
  pass "Caddyfile: trusted range IPv4 is present"
else
  fail "Caddyfile: trusted_proxies has no IPv4 range"
fi
if [[ "$caddy_trusted" =~ [0-9a-f:]+::/[0-9]+ ]]; then
  pass "Caddyfile: trusted range IPv6 is present"
else
  fail "Caddyfile: trusted_proxies has no IPv6 range"
fi

# 1. Successful first deployment without a previous tag.
repo="$(setup_repo success-first)"
dir="$(run_case success-first "$repo" --)"
expect_exit "success-first" "$dir" 0
expect_out "success-first" "$dir" "No previous local images available for rollback"
expect_out "success-first" "$dir" "deployed: sha-abcdef123456"
expect_log "success-first" "$dir" "build api caddy"
expect_log "success-first" "$dir" "run --rm -T --no-deps caddy caddy validate --config /etc/caddy/Caddyfile"
expect_log "success-first" "$dir" "tag=sha-abcdef123456"
expect_log "success-first" "$dir" "--resolve api.example.test:443:127.0.0.1"
expect_log "success-first" "$dir" "https://api.example.test/api/health"
expect_tag "success-first" "$repo" "sha-abcdef123456"
if [ -f "$repo/.deployed-compose.yaml" ]; then
  pass "success-first saved .deployed-compose.yaml"
else
  fail "success-first did not save .deployed-compose.yaml"
fi

# 1b. Docker Compose older than 2.20 is refused before changing anything.
repo="$(setup_repo compose-old)"
dir="$(run_case compose-old "$repo" FAKE_COMPOSE_VERSION=2.19.0 --)"
expect_exit "compose-old" "$dir" 2
expect_out "compose-old" "$dir" "Docker Compose 2.20 or newer is required"
expect_log_absent "compose-old" "$dir" "build api caddy"

# 2. Successful deployment with a previous working tag.
repo="$(setup_repo success-previous sha-111111111111)"
dir="$(run_case success-previous "$repo" --)"
expect_exit "success-previous" "$dir" 0
expect_out "success-previous" "$dir" "Previous local image tag: sha-111111111111"
expect_tag "success-previous" "$repo" "sha-abcdef123456"

# 2b. --expect accepts the commit that is actually checked out.
repo="$(setup_repo expect-match)"
dir="$(run_case expect-match "$repo" -- --expect abcdef1234567890abcdef1234567890abcdef12)"
expect_exit "expect-match" "$dir" 0
expect_out "expect-match" "$dir" "deployed: sha-abcdef123456"

# 2c. --expect refuses to deploy when release-prd moved after verification.
repo="$(setup_repo expect-mismatch)"
dir="$(run_case expect-mismatch "$repo" -- --expect 1111111111111111111111111111111111111111)"
expect_exit "expect-mismatch" "$dir" 1
expect_out "expect-mismatch" "$dir" "not the verified commit"
expect_log_absent "expect-mismatch" "$dir" "build api caddy"
if [ ! -f "$repo/.image-tag" ]; then
  pass "expect-mismatch leaves .image-tag absent"
else
  fail "expect-mismatch wrote .image-tag"
fi

# 2d. Caddy cũ không có healthcheck (chỉ "running") vẫn qua bước kiểm tra.
repo="$(setup_repo caddy-legacy-running)"
dir="$(run_case caddy-legacy-running "$repo" FAKE_CADDY_STATE='running ' --)"
expect_exit "caddy-legacy-running" "$dir" 0
expect_out "caddy-legacy-running" "$dir" "deployed: sha-abcdef123456"
expect_tag "caddy-legacy-running" "$repo" "sha-abcdef123456"

# 2e. Caddy mới có healthcheck nhưng đang unhealthy thì không được coi là khỏe.
repo="$(setup_repo caddy-unhealthy)"
dir="$(run_case caddy-unhealthy "$repo" FAKE_CADDY_STATE='running unhealthy' --)"
expect_exit "caddy-unhealthy" "$dir" 1
expect_out "caddy-unhealthy" "$dir" "No previous local image tag is available"
expect_log "caddy-unhealthy" "$dir" "up -d"

# 2f. Caddy đang starting (healthcheck chưa có kết quả) cũng không được coi là khỏe.
repo="$(setup_repo caddy-starting)"
dir="$(run_case caddy-starting "$repo" FAKE_CADDY_STATE='running starting' --)"
expect_exit "caddy-starting" "$dir" 1
expect_out "caddy-starting" "$dir" "No previous local image tag is available"
expect_log "caddy-starting" "$dir" "up -d"

# 2g. Caddyfile sai phải dừng trước khi thay container đang chạy.
repo="$(setup_repo caddy-invalid sha-111111111111)"
dir="$(run_case caddy-invalid "$repo" FAKE_CADDY_VALIDATE_STATUS=1 --)"
expect_exit "caddy-invalid" "$dir" 1
expect_out "caddy-invalid" "$dir" "Caddy configuration is invalid"
expect_log "caddy-invalid" "$dir" "validate --config /etc/caddy/Caddyfile"
expect_log_absent "caddy-invalid" "$dir" "up -d"
expect_tag "caddy-invalid" "$repo" "sha-111111111111"

# 3. Build failure must not touch running containers.
repo="$(setup_repo build-failure sha-111111111111)"
dir="$(run_case build-failure "$repo" FAKE_BUILD_STATUS=1 --)"
expect_exit "build-failure" "$dir" 1
expect_out "build-failure" "$dir" "Docker build failed"
expect_log "build-failure" "$dir" "build api caddy"
expect_log_absent "build-failure" "$dir" "up -d"
expect_tag "build-failure" "$repo" "sha-111111111111"

# 4. Health failure rolls back to the previous local images.
repo="$(setup_repo health-rollback sha-111111111111)"
dir="$(run_case health-rollback "$repo" FAKE_HEALTH_NEW=500 FAKE_HEALTH_ROLLBACK=200 --)"
expect_exit "health-rollback" "$dir" 1
expect_out "health-rollback" "$dir" "Rolling back to sha-111111111111"
expect_out "health-rollback" "$dir" "Rollback to sha-111111111111 succeeded"
expect_log "health-rollback" "$dir" "tag=sha-abcdef123456"
expect_log "health-rollback" "$dir" "tag=sha-111111111111"
expect_log "health-rollback" "$dir" ".deployed-compose.yaml"
expect_tag "health-rollback" "$repo" "sha-111111111111"

# 4b. /api/auth/me returning 200 is a health failure and rolls back.
repo="$(setup_repo auth-me-200 sha-111111111111)"
dir="$(run_case auth-me-200 "$repo" FAKE_ME_CODE=200 FAKE_ME_CODE_ROLLBACK=401 --)"
expect_exit "auth-me-200" "$dir" 1
expect_out "auth-me-200" "$dir" "Rolling back to sha-111111111111"
expect_out "auth-me-200" "$dir" "Rollback to sha-111111111111 succeeded"
expect_tag "auth-me-200" "$repo" "sha-111111111111"

# 5. Rollback failure requires manual intervention and never reports success.
repo="$(setup_repo rollback-failure sha-111111111111)"
dir="$(run_case rollback-failure "$repo" FAKE_HEALTH_NEW=500 FAKE_HEALTH_ROLLBACK=500 --)"
expect_exit "rollback-failure" "$dir" 1
expect_out "rollback-failure" "$dir" "Manual intervention required"
if grep -Fq "deployed:" "$dir/out.log"; then
  fail "rollback-failure must not print deployed"
else
  pass "rollback-failure does not print deployed"
fi
expect_tag "rollback-failure" "$repo" "sha-111111111111"

# 6. First deployment failing health has no previous image to roll back to.
repo="$(setup_repo no-previous-failure)"
dir="$(run_case no-previous-failure "$repo" FAKE_HEALTH_NEW=500 --)"
expect_exit "no-previous-failure" "$dir" 1
expect_out "no-previous-failure" "$dir" "No previous local image tag is available"
expect_log "no-previous-failure" "$dir" "up -d"
if [ ! -f "$repo/.image-tag" ]; then
  pass "no-previous-failure leaves .image-tag absent"
else
  fail "no-previous-failure wrote .image-tag"
fi

# 7. Applying the new tag fails; rollback runs.
repo="$(setup_repo apply-rollback sha-111111111111)"
dir="$(run_case apply-rollback "$repo" FAKE_UP_STATUS=1 FAKE_HEALTH_ROLLBACK=200 --)"
expect_exit "apply-rollback" "$dir" 1
expect_out "apply-rollback" "$dir" "Applying sha-abcdef123456 failed"
expect_out "apply-rollback" "$dir" "Rollback to sha-111111111111 succeeded"
expect_tag "apply-rollback" "$repo" "sha-111111111111"

# 8. A concurrent deployment is refused by the VPS lock.
repo="$(setup_repo concurrent)"
dir="$(run_case concurrent "$repo" FAKE_LOCK_STATUS=1 --)"
expect_exit "concurrent" "$dir" 3
expect_out "concurrent" "$dir" "another deployment is already running"
expect_log_absent "concurrent" "$dir" "build api caddy"

# 9. Dirty tracked tree is refused safely.
repo="$(setup_repo dirty)"
dir="$(run_case dirty "$repo" FAKE_GIT_DIRTY=" M README.md" --)"
expect_exit "dirty" "$dir" 2
expect_out "dirty" "$dir" "tracked changes exist"
expect_log_absent "dirty" "$dir" "build api caddy"

# 10. Wrong branch is refused.
repo="$(setup_repo wrong-branch)"
dir="$(run_case wrong-branch "$repo" FAKE_BRANCH=main --)"
expect_exit "wrong-branch" "$dir" 2
expect_out "wrong-branch" "$dir" "must run on release-prd"
expect_log_absent "wrong-branch" "$dir" "build api caddy"

# 11. git fetch and merge failures stop before building.
repo="$(setup_repo fetch-failure)"
dir="$(run_case fetch-failure "$repo" FAKE_FETCH_STATUS=1 --)"
expect_exit "fetch-failure" "$dir" 1
expect_out "fetch-failure" "$dir" "git fetch failed"
expect_log_absent "fetch-failure" "$dir" "build api caddy"

repo="$(setup_repo merge-failure)"
dir="$(run_case merge-failure "$repo" FAKE_MERGE_STATUS=1 --)"
expect_exit "merge-failure" "$dir" 1
expect_out "merge-failure" "$dir" "cannot be fast-forwarded"
expect_log_absent "merge-failure" "$dir" "build api caddy"

# 12. Manual rollback does not fetch or build and updates .image-tag only on success.
repo="$(setup_repo manual-rollback sha-222222222222)"
dir="$(run_case manual-rollback "$repo" -- --rollback sha-222222222222)"
expect_exit "manual-rollback" "$dir" 0
expect_out "manual-rollback" "$dir" "rolled back: sha-222222222222"
expect_log_absent "manual-rollback" "$dir" "build api caddy"
expect_log "manual-rollback" "$dir" "tag=sha-222222222222"
expect_tag "manual-rollback" "$repo" "sha-222222222222"

# 13. Manual rollback refuses missing local images.
repo="$(setup_repo manual-rollback-missing sha-222222222222)"
dir="$(run_case manual-rollback-missing "$repo" FAKE_IMAGES_MISSING=1 -- --rollback sha-222222222222)"
expect_exit "manual-rollback-missing" "$dir" 1
expect_out "manual-rollback-missing" "$dir" "local images for sha-222222222222 are missing"
expect_log_absent "manual-rollback-missing" "$dir" "up -d"

# 14. A stored previous tag whose local images are gone is treated as unavailable.
repo="$(setup_repo previous-images-missing sha-333333333333)"
dir="$(run_case previous-images-missing "$repo" FAKE_IMAGES_MISSING=1 --)"
expect_exit "previous-images-missing" "$dir" 0
expect_out "previous-images-missing" "$dir" "No previous local images available for rollback"
expect_tag "previous-images-missing" "$repo" "sha-abcdef123456"

# 15. Invalid rollback tag is rejected before touching Docker.
repo="$(setup_repo invalid-rollback)"
dir="$(run_case invalid-rollback "$repo" -- --rollback latest)"
expect_exit "invalid-rollback" "$dir" 2
expect_out "invalid-rollback" "$dir" "invalid rollback tag"
expect_log_absent "invalid-rollback" "$dir" "up -d"

# 16. API_DOMAIN is needed for the in-place health check; refuse early when absent.
repo="$(setup_repo missing-api-domain)"
sed -i '/^API_DOMAIN=/d' "$repo/.env"
dir="$(run_case missing-api-domain "$repo" --)"
expect_exit "missing-api-domain" "$dir" 2
expect_out "missing-api-domain" "$dir" "API_DOMAIN in .env must contain only letters"
expect_log_absent "missing-api-domain" "$dir" "build api caddy"

# 17. A missing Origin CA certificate is refused before touching containers.
repo="$(setup_repo missing-cert)"
rm -f "$repo/infra/caddy/origin/api.pem"
dir="$(run_case missing-cert "$repo" --)"
expect_exit "missing-cert" "$dir" 2
expect_out "missing-cert" "$dir" "missing Cloudflare Origin CA certificate"
expect_log_absent "missing-cert" "$dir" "build api caddy"

# 18. A previous tag that only has the legacy chakra-web image is retagged for rollback.
repo="$(setup_repo legacy-caddy-image sha-111111111111)"
dir="$(run_case legacy-caddy-image "$repo" FAKE_LEGACY_CADDY_ONLY=1 --)"
expect_exit "legacy-caddy-image" "$dir" 0
expect_out "legacy-caddy-image" "$dir" "Previous local image tag: sha-111111111111"
expect_log "legacy-caddy-image" "$dir" "tag chakra-web:sha-111111111111 chakra-caddy:sha-111111111111"

if [ "$failures" -ne 0 ]; then
  printf '\n%d test(s) failed\n' "$failures" >&2
  exit 1
fi
printf '\nAll deployment script tests passed.\n'
