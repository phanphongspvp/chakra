import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const hooksDir = path.join(repoRoot, 'scripts/git-hooks');
const tempDirs = [];

after(() => {
  for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
});

function run(command, args, cwd) {
  return spawnSync(command, args, { cwd, encoding: 'utf8' });
}

// Repo tạm dùng đúng hook và cấu hình ESLint của repo thật; node_modules chỉ là liên kết tới repo thật.
function createRepo({ linkModules = true } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chakra-hook-'));
  tempDirs.push(dir);
  assert.equal(run('git', ['init', '--quiet'], dir).status, 0);
  run('git', ['config', 'user.email', 'test@example.invalid'], dir);
  run('git', ['config', 'user.name', 'Chakra Hook Test'], dir);
  run('git', ['config', 'commit.gpgsign', 'false'], dir);
  run('git', ['config', 'core.hooksPath', hooksDir], dir);
  fs.copyFileSync(path.join(repoRoot, 'eslint.config.js'), path.join(dir, 'eslint.config.js'));
  fs.writeFileSync(path.join(dir, 'package.json'), '{"name":"hook-test","private":true,"type":"module"}\n');
  if (linkModules) fs.symlinkSync(path.join(repoRoot, 'node_modules'), path.join(dir, 'node_modules'), 'dir');
  // Commit file cấu hình trước để mỗi kịch bản chỉ staged đúng file cần kiểm tra.
  run('git', ['add', '--all'], dir);
  assert.equal(run('git', ['commit', '--quiet', '--no-verify', '-m', 'init'], dir).status, 0);
  return dir;
}

// File phải nằm trong apps/*/src để nhận luật độ dài/độ phức tạp như mã nguồn thật.
function writeSource(dir, relativePath, content) {
  const target = path.join(dir, relativePath);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content);
}

function commit(dir, message = 'test commit') {
  return run('git', ['add', '--all'], dir).status === 0
    ? run('git', ['commit', '--quiet', '-m', message], dir)
    : { status: 1, stdout: '', stderr: 'git add thất bại' };
}

test('cho phép commit khi file staged đạt lint', () => {
  const dir = createRepo();
  writeSource(dir, 'apps/web/src/good.ts', 'export const value = 1;\n');
  const result = commit(dir);
  assert.equal(result.status, 0, result.stderr);
});

test('chặn commit khi file staged còn lỗi lint', () => {
  const dir = createRepo();
  writeSource(dir, 'apps/web/src/bad.ts', 'debugger;\nexport const value = 1;\n');
  const result = commit(dir);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Commit bị chặn/);
  assert.match(result.stdout + result.stderr, /no-debugger/);
});

test('chặn commit khi file mã nguồn dài hơn 500 dòng', () => {
  const dir = createRepo();
  const lines = Array.from({ length: 501 }, (_value, index) => `export const value${index} = ${index};`);
  writeSource(dir, 'apps/api/src/long.ts', `${lines.join('\n')}\n`);
  const result = commit(dir);
  assert.notEqual(result.status, 0);
  assert.match(result.stdout + result.stderr, /max-lines/);
});

test('chặn commit khi hàm có độ phức tạp lớn hơn 15', () => {
  const dir = createRepo();
  const branches = Array.from({ length: 16 }, (_value, index) => `  if (value === ${index}) return ${index};`);
  writeSource(dir, 'packages/shared/src/complex.ts', `export function pick(value: number): number {\n${branches.join('\n')}\n  return -1;\n}\n`);
  const result = commit(dir);
  assert.notEqual(result.status, 0);
  assert.match(result.stdout + result.stderr, /complexity/);
});

test('bỏ qua giới hạn độ dài cho file kiểm thử', () => {
  const dir = createRepo();
  const lines = Array.from({ length: 501 }, (_value, index) => `export const value${index} = ${index};`);
  writeSource(dir, 'apps/api/src/long.test.ts', `${lines.join('\n')}\n`);
  const result = commit(dir);
  assert.equal(result.status, 0, result.stderr);
});

test('xử lý đúng tên file có dấu tiếng Việt', () => {
  const dir = createRepo();
  writeSource(dir, 'apps/web/src/tệp-kiểm-tra.ts', 'export const value = 1;\n');
  const result = commit(dir);
  assert.equal(result.status, 0, result.stderr);
});

test('không chạy ESLint khi không có file TS/JS staged', () => {
  const dir = createRepo({ linkModules: false });
  fs.writeFileSync(path.join(dir, 'README.md'), '# hook test\n');
  const result = commit(dir);
  assert.equal(result.status, 0, result.stderr);
});
