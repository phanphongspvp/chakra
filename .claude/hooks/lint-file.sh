#!/bin/bash
# PostToolUse (Edit|Write): run ESLint on the edited TS/JS file and feed errors back to Claude.
file=$(jq -r '.tool_input.file_path // empty')
[ -n "$file" ] || exit 0

if ! out=$("$CLAUDE_PROJECT_DIR/scripts/agent-hooks/lint-file.sh" "$file"); then
  echo "$out" >&2
  exit 2
fi
