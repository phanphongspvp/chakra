#!/bin/bash
# Hook lint của Antigravity, tương đương PostToolUse của Claude.
# PostToolUse của Antigravity không trả nội dung về cho model, nên chia hai bước:
#   collect (PostToolUse): chạy ESLint trên file vừa ghi/sửa, lưu lỗi vào file tạm theo hội thoại.
#   inject (PreInvocation): đưa lỗi đã lưu vào lần gọi model kế tiếp rồi xóa file tạm.
# Luôn exit 0 và in JSON hợp lệ để hook lỗi không chặn agent.
mode="$1"
input=$(cat)
root="$(cd "$(dirname "$0")/../.." && pwd)"
conversation=$(jq -r '.conversationId // "default"' <<<"$input" 2>/dev/null)
store="${TMPDIR:-/tmp}/chakra-agy-lint-${conversation//[^A-Za-z0-9_-]/_}.txt"

case "$mode" in
  collect)
    tool=$(jq -r '.toolCall.name // empty' <<<"$input" 2>/dev/null)
    case "$tool" in
      write_file|edit_file|write_to_file|replace_file_content|multi_replace_file_content) ;;
      *) echo '{}'; exit 0 ;;
    esac
    file=$(jq -r '.toolCall.args | (.Path // .TargetFile // .AbsolutePath // .FilePath // empty)' <<<"$input" 2>/dev/null)
    if [ -n "$file" ] && ! out=$("$root/scripts/agent-hooks/lint-file.sh" "$file"); then
      printf 'ESLint báo lỗi sau khi sửa %s, hãy sửa trước khi tiếp tục:\n%s\n\n' "$file" "$out" >>"$store"
    fi
    echo '{}'
    ;;
  inject)
    if [ -s "$store" ]; then
      jq -n --rawfile message "$store" '{injectSteps: [{systemMessage: {systemMessage: $message}}]}'
      rm -f "$store"
    else
      echo '{}'
    fi
    ;;
  *) echo '{}' ;;
esac
exit 0
