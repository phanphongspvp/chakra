import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';

const root = resolve(import.meta.dirname, '..');
const readWorkflow = (name) => readFileSync(resolve(root, '.github/workflows', name), 'utf8');

// Cắt một job theo thụt lề 2 dấu cách để test không phải thêm thư viện YAML.
const jobBlock = (yaml, name) => {
  const lines = yaml.split('\n');
  const start = lines.findIndex((line) => line === `  ${name}:`);
  assert.notEqual(start, -1, `không thấy job ${name}`);
  const end = lines.findIndex((line, index) => index > start && /^ {2}\S/.test(line));
  return lines.slice(start, end === -1 ? undefined : end).join('\n');
};

test('job Rendered UI checks chặn PR ở giai đoạn 2', () => {
  const ci = readWorkflow('ci.yml');
  const job = jobBlock(ci, 'ui-check');
  assert.equal(/continue-on-error/.test(job), false, 'job ui-check còn continue-on-error');
  assert.match(job, /^\s+- name: Run rendered UI checks$/m);
  assert.match(job, /^\s+run: pnpm check:ui$/m);
});

test('deploy production chỉ chạy khi Quality checks thành công', () => {
  const deploy = jobBlock(readWorkflow('deploy-production.yml'), 'deploy');
  assert.match(deploy, /^\s+needs: \[[^\]]*\bquality\b[^\]]*\]$/m);
  assert.match(deploy, /needs\.quality\.result == 'success'/);
});
