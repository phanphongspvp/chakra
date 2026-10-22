#!/bin/bash
# PostToolUse (Edit|Write): run ESLint on the edited TS/JS file and feed errors back to Claude.
file=$(jq -r '.tool_input.file_path // empty')
case "$file" in
  *.ts|*.tsx|*.js|*.mjs) ;;
  *) exit 0 ;;
esac
[ -f "$file" ] || exit 0

cd "$CLAUDE_PROJECT_DIR" || exit 0
if ! out=$(pnpm exec eslint --no-warn-ignored "$file" 2>&1); then
  echo "$out" >&2
  exit 2
fi
