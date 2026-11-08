// Hook PreToolUse của Antigravity: áp dụng quyền `ask`/`deny` của Claude Code (.claude/settings.json)
// để mọi agent dùng chung một danh sách quyền. Không khớp quy tắc nào thì không in gì,
// Antigravity giữ cách hỏi quyền mặc định của người dùng.
import { readFileSync } from 'node:fs';
import { isAbsolute, relative, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const root = resolve(import.meta.dirname, '../..');

// Tên tool của Antigravity CLI và Antigravity IDE/2.0 tương ứng với nhóm quyền của Claude.
const commandTools = new Set(['run_command']);
const readTools = new Set(['read_file', 'view_file']);
const editTools = new Set(['write_file', 'edit_file', 'write_to_file', 'replace_file_content', 'multi_replace_file_content']);
const pathKeys = ['Path', 'TargetFile', 'AbsolutePath', 'FilePath', 'File'];

const globToRegExp = (pattern) =>
  new RegExp(`^${pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replaceAll('*', '.*')}$`, 's');

// Tách lệnh ghép để `cd x && git reset --hard` cũng bị kiểm tra như Claude.
const splitCommand = (command) => command.split(/&&|\|\||;|\||\n/).map((part) => part.trim()).filter(Boolean);

export function decide(payload, permissions, workspace = root) {
  const name = payload?.toolCall?.name;
  const args = payload?.toolCall?.args ?? {};
  const targets = [];
  if (commandTools.has(name) || (name === 'manage_task' && args.Action === 'send_input')) {
    const command = name === 'run_command' ? args.CommandLine : args.Input;
    if (typeof command === 'string') targets.push(...splitCommand(command).map((value) => ['Bash', value]));
  } else if (readTools.has(name) || editTools.has(name)) {
    const raw = pathKeys.map((key) => args[key]).find((value) => typeof value === 'string' && value);
    if (raw) {
      const path = relative(workspace, isAbsolute(raw) ? raw : resolve(workspace, raw));
      for (const tool of readTools.has(name) ? ['Read'] : ['Edit', 'Write']) targets.push([tool, path]);
    }
  }

  for (const action of ['deny', 'ask']) {
    for (const rule of permissions?.[action] ?? []) {
      const [, tool, pattern] = rule.match(/^(\w+)\((.+)\)$/) ?? [];
      const hit = targets.find(([kind, value]) => kind === tool && globToRegExp(pattern).test(value));
      if (hit) {
        return { decision: action, reason: `Quy tắc ${action} ${rule} trong .claude/settings.json (áp dụng cho Antigravity).` };
      }
    }
  }
  return null;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { permissions } = JSON.parse(readFileSync(resolve(root, '.claude/settings.json'), 'utf8'));
    const result = decide(JSON.parse(readFileSync(0, 'utf8') || '{}'), permissions);
    if (result) process.stdout.write(JSON.stringify(result));
  } catch (error) {
    // Không đọc được quyền: hỏi người dùng thay vì tự cho phép.
    process.stdout.write(JSON.stringify({ decision: 'ask', reason: `Hook quyền của repo lỗi: ${error.message}` }));
  }
}
