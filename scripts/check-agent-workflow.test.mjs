import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { checkWorkflow } from './check-agent-workflow.mjs';
import { decide } from '../.agents/hooks/guard-tool.mjs';

let fixture;
beforeEach(() => {
  fixture = mkdtempSync(resolve(tmpdir(), 'chakra-workflow-'));
  const root = resolve(import.meta.dirname, '..');
  for (const file of ['package.json', 'opencode.json', '.mcp.json', 'AGENTS.md', 'README.md', '.agents', '.github', '.opencode', 'docs', 'scripts']) {
    cpSync(resolve(root, file), resolve(fixture, file), { recursive: true });
  }
  // Tạo lại symlink tương đối; cpSync sẽ đổi nó thành đường dẫn tuyệt đối về repo thật.
  mkdirSync(resolve(fixture, '.claude'));
  symlinkSync('../.agents/skills', resolve(fixture, '.claude/skills'));
  for (const file of ['settings.json', 'rules', 'hooks']) {
    cpSync(resolve(root, '.claude', file), resolve(fixture, '.claude', file), { recursive: true });
  }
});
afterEach(() => rmSync(fixture, { recursive: true, force: true }));

test('quy trình đầy đủ có thể kiểm tra trong bản sao độc lập', () => {
  assert.deepEqual(checkWorkflow(fixture), []);
});

test('phát hiện skill bị thiếu', () => {
  rmSync(resolve(fixture, '.agents/skills/chakra-fix-bug/SKILL.md'));
  assert.ok(checkWorkflow(fixture).some((error) => error.includes('chakra-fix-bug/SKILL.md: thiếu file')));
});

test('phát hiện skill mới chưa khai báo', () => {
  const dir = resolve(fixture, '.agents/skills/chakra-new-skill');
  mkdirSync(dir, { recursive: true });
  writeFileSync(resolve(dir, 'SKILL.md'), '---\nname: chakra-new-skill\ndescription: Thử skill mới.\n---\n\nNội dung.\n');
  assert.ok(checkWorkflow(fixture).some((error) => error.includes('chưa khai báo trong skillNames')));
});

test('phát hiện khai báo tên skill không khớp thư mục', () => {
  const path = resolve(fixture, '.agents/skills/chakra-deliver-issue/SKILL.md');
  writeFileSync(path, readFileSync(path, 'utf8').replace('name: chakra-deliver-issue', 'name: wrong-name'));
  assert.ok(checkWorkflow(fixture).some((error) => error.includes('name/description')));
});

test('phát hiện đường dẫn hỏng thay vì báo đạt', () => {
  rmSync(resolve(fixture, '.github/pull_request_template.md'));
  assert.ok(checkWorkflow(fixture).some((error) => error.includes('tham chiếu không tồn tại')));
});

test('phát hiện tên script đã lỗi thời', () => {
  const path = resolve(fixture, 'docs/issues/README.md');
  writeFileSync(path, `${readFileSync(path, 'utf8')}\nChạy \`pnpm obsolete-check\`.\n`);
  assert.ok(checkWorkflow(fixture).some((error) => error.includes('script gốc không tồn tại: obsolete-check')));
});

test('phát hiện skill mất hướng dẫn bắt buộc', () => {
  const path = resolve(fixture, '.agents/skills/chakra-verify-change/SKILL.md');
  writeFileSync(path, readFileSync(path, 'utf8').replace('**Dấu hiệu dừng:**', '**Ghi chú:**'));
  assert.ok(checkWorkflow(fixture).some((error) => error.includes('thiếu hướng dẫn bắt buộc')));
});

test('phát hiện skill thiếu lệnh OpenCode', () => {
  rmSync(resolve(fixture, '.opencode/commands/chakra-verify-change.md'));
  assert.ok(checkWorkflow(fixture).some((error) => error.includes('chakra-verify-change.md: thiếu lệnh OpenCode')));
});

test('phát hiện lệnh OpenCode nạp sai skill', () => {
  const path = resolve(fixture, '.opencode/commands/chakra-fix-bug.md');
  writeFileSync(path, readFileSync(path, 'utf8').replace('`chakra-fix-bug`', '`chakra-other`'));
  assert.ok(checkWorkflow(fixture).some((error) => error.includes('không nạp đúng skill chakra-fix-bug')));
});

test('phát hiện symlink skill của Claude Code bị hỏng', () => {
  // unlinkSync gỡ chính symlink. rmSync trên symlink trỏ tới thư mục ném ERR_FS_EISDIR với Node 24.
  unlinkSync(resolve(fixture, '.claude/skills'));
  assert.ok(checkWorkflow(fixture).some((error) => error.includes('.claude/skills')));
});

test('phát hiện OpenCode thiếu quy tắc theo thư mục của Claude', () => {
  writeFileSync(resolve(fixture, '.claude/rules/new.md'), '# Quy tắc mới\n');
  assert.ok(checkWorkflow(fixture).some((error) => error.includes('instructions thiếu .claude/rules/new.md')));
});

test('phát hiện quyền deny của Claude chưa có ở OpenCode', () => {
  const path = resolve(fixture, 'opencode.json');
  writeFileSync(path, readFileSync(path, 'utf8').replace('"git reset --hard*": "deny"', '"git reset --hard*": "ask"'));
  assert.ok(checkWorkflow(fixture).some((error) => error.includes('permission.bash["git reset --hard*"] phải là "deny"')));
});

test('phát hiện OpenCode thiếu cc-safety-net', () => {
  const path = resolve(fixture, 'opencode.json');
  writeFileSync(path, readFileSync(path, 'utf8').replace(/"plugin": \[[^\]]*\],\n/, ''));
  assert.ok(checkWorkflow(fixture).some((error) => error.includes('cc-safety-net')));
});

test('phát hiện plugin lint của OpenCode không dùng script chung', () => {
  rmSync(resolve(fixture, '.opencode/plugins/chakra-lint.js'));
  assert.ok(checkWorkflow(fixture).some((error) => error.includes('chakra-lint.js: phải tồn tại')));
});

test('không nhận nhầm câu tiếng Việt thành lệnh pnpm', () => {
  const path = resolve(fixture, 'README.md');
  writeFileSync(path, `${readFileSync(path, 'utf8')}\npnpm hoạt động từ thư mục gốc.\n`);
  assert.deepEqual(checkWorkflow(fixture), []);
});

test('phát hiện Antigravity thiếu quy tắc theo thư mục của Claude', () => {
  writeFileSync(resolve(fixture, '.claude/rules/new.md'), '---\npaths: apps/new/**\n---\n\n# Quy tắc mới\n');
  assert.ok(checkWorkflow(fixture).some((error) => error.includes('.agents/rules/new.md: thiếu quy tắc Antigravity')));
});

test('phát hiện quy tắc Antigravity lệch nội dung với Claude', () => {
  const path = resolve(fixture, '.agents/rules/api.md');
  writeFileSync(path, `${readFileSync(path, 'utf8')}\n- Dòng chỉ có ở Antigravity.\n`);
  assert.ok(checkWorkflow(fixture).some((error) => error.includes('.agents/rules/api.md: nội dung phải giống')));
});

test('phát hiện Antigravity thiếu cc-safety-net', () => {
  const path = resolve(fixture, '.agents/hooks.json');
  writeFileSync(path, readFileSync(path, 'utf8').replace('hook --agy-cli', 'hook --other'));
  assert.ok(checkWorkflow(fixture).some((error) => error.includes('.agents/hooks.json: thiếu hook "cc-safety-net hook --agy-cli"')));
});

test('phát hiện MCP playwright của Antigravity lệch với Claude', () => {
  const path = resolve(fixture, '.agents/plugins/chakra-playwright/mcp_config.json');
  writeFileSync(path, readFileSync(path, 'utf8').replace('0.0.83', '0.0.1'));
  assert.ok(checkWorkflow(fixture).some((error) => error.includes('MCP playwright phải khớp')));
});

test('hook quyền Antigravity áp dụng ask/deny của Claude', () => {
  const permissions = JSON.parse(readFileSync(resolve(import.meta.dirname, '../.claude/settings.json'), 'utf8')).permissions;
  const run = (CommandLine) => decide({ toolCall: { name: 'run_command', args: { CommandLine } } }, permissions, '/repo')?.decision;
  assert.equal(run('cd apps && git reset --hard'), 'deny');
  assert.equal(run('gh pr merge 12'), 'ask');
  assert.equal(run('git push origin feat/x'), undefined);
  const file = (name, Path) => decide({ toolCall: { name, args: { Path } } }, permissions, '/repo')?.decision;
  assert.equal(file('read_file', '/repo/.env'), 'deny');
  assert.equal(file('edit_file', '/repo/.env'), 'deny');
  assert.equal(file('read_file', '/repo/.env.example'), undefined);
});
