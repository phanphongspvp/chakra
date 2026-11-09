import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { checkDesignTokens, designFiles } from './check-design-tokens.mjs';

const root = resolve(import.meta.dirname, '..');
let fixture;

beforeEach(() => {
  fixture = mkdtempSync(resolve(tmpdir(), 'chakra-design-'));
  for (const file of [designFiles.css, designFiles.doc]) {
    mkdirSync(resolve(fixture, file, '..'), { recursive: true });
    cpSync(resolve(root, file), resolve(fixture, file));
  }
});
afterEach(() => rmSync(fixture, { recursive: true, force: true }));

const path = (file) => resolve(fixture, file);
const read = (file) => readFileSync(path(file), 'utf8');
const write = (file, content) => writeFileSync(path(file), content);
const edit = (file, change) => write(file, change(read(file)));

test('mã và tài liệu hiện tại khớp nhau', () => {
  assert.deepEqual(checkDesignTokens(fixture), []);
});

test('phát hiện token trong mã lệch tài liệu', () => {
  edit(designFiles.css, (css) => css.replace('--color-primary: #062326;', '--color-primary: #062325;'));
  assert.ok(checkDesignTokens(fixture).some((error) => error.includes('token --color-primary = #062325 lệch')));
});

test('phát hiện tài liệu thiếu token đang dùng', () => {
  edit(designFiles.doc, (doc) => doc.replace(/^ {2}tertiary: .*$/m, ''));
  assert.ok(checkDesignTokens(fixture).some((error) => error.includes('thiếu token --color-tertiary')));
});

test('phát hiện tài liệu thừa token ngoài mã', () => {
  edit(designFiles.doc, (doc) => doc.replace('colors:\n', "colors:\n  legacy: '#123456'\n"));
  assert.ok(checkDesignTokens(fixture).some((error) => error.includes('colors.legacy = #123456 không có token')));
});

test('phát hiện font trong tài liệu lệch mã', () => {
  edit(designFiles.doc, (doc) => doc.replace('  display: Newsreader', '  display: Inter'));
  assert.ok(checkDesignTokens(fixture).some((error) => error.includes('fonts.display = Inter')));
});

test('phát hiện màu hex literal ngoài :root', () => {
  edit(designFiles.css, (css) => `${css}\n.probe { color: #123456; }\n`);
  assert.ok(checkDesignTokens(fixture).some((error) => error.includes('mã màu hex ngoài :root: #123456')));
});

test('phát hiện rgba literal ngoài :root', () => {
  edit(designFiles.css, (css) => `${css}\n.probe { background: rgba(0, 0, 0, 0.5); }\n`);
  assert.ok(checkDesignTokens(fixture).some((error) => error.includes('hàm màu rgb/rgba ngoài :root')));
});

test('phát hiện font-family literal ngoài :root', () => {
  edit(designFiles.css, (css) => `${css}\n.probe { font-family: Inter, sans-serif; }\n`);
  assert.ok(checkDesignTokens(fixture).some((error) => error.includes('font-family literal ngoài :root')));
});

test('cho phép transparent, currentColor, inherit và font token', () => {
  edit(
    designFiles.css,
    (css) =>
      `${css}\n.probe { color: transparent; border-color: currentColor; fill: inherit; font-family: var(--font-body); }\n`,
  );
  assert.deepEqual(checkDesignTokens(fixture), []);
});

test('phát hiện màu cũ còn sót trong phần prose', () => {
  edit(designFiles.doc, (doc) => `${doc}\nOld canvas: #abcdef.\n`);
  assert.ok(checkDesignTokens(fixture).some((error) => error.includes('mã màu #abcdef trong tài liệu')));
});

test('bỏ qua mã màu nằm trong comment CSS', () => {
  edit(designFiles.css, (css) => css.replace('/* Màu */', '/* Màu cũ #123456 */'));
  assert.deepEqual(checkDesignTokens(fixture), []);
});
