import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { checkWorkflow } from './check-agent-workflow.mjs';

let fixture;
beforeEach(() => {
  fixture = mkdtempSync(resolve(tmpdir(), 'chakra-workflow-'));
  const root = resolve(import.meta.dirname, '..');
  for (const file of ['package.json', 'AGENTS.md', 'README.md', '.agents', '.github', 'docs', 'scripts']) {
    cpSync(resolve(root, file), resolve(fixture, file), { recursive: true });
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

test('không nhận nhầm câu tiếng Việt thành lệnh pnpm', () => {
  const path = resolve(fixture, 'README.md');
  writeFileSync(path, `${readFileSync(path, 'utf8')}\npnpm hoạt động từ thư mục gốc.\n`);
  assert.deepEqual(checkWorkflow(fixture), []);
});
