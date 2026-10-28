#!/bin/bash
# Dùng chung cho hook của mọi agent: chạy ESLint trên một file TS/JS vừa sửa.
# Đạt hoặc không phải file TS/JS: exit 0. Có lỗi: in lỗi ra stdout và exit 1.
file="$1"
case "$file" in
  *.ts|*.tsx|*.js|*.mjs) ;;
  *) exit 0 ;;
esac
[ -f "$file" ] || exit 0

cd "$(dirname "$0")/../.." || exit 0
pnpm exec eslint --no-warn-ignored "$file" 2>&1
