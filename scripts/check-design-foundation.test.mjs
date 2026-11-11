// Kiểm tra nền tảng thiết kế mới (CHAKRA-89): font tự host, không gọi Google Fonts
// và không còn định danh của hệ Quiet Fluency cũ trong mã/tài liệu.

import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { designFiles } from './check-design-tokens.mjs';

const root = resolve(import.meta.dirname, '..');
const fontsCssPath = resolve(root, 'apps/web/src/styles/fonts.css');

const textExtensions = new Set(['.css', '.html', '.js', '.json', '.md', '.mjs', '.ts', '.tsx', '.webmanifest']);

function textFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return textFiles(path);
    return textExtensions.has(extname(entry.name)) ? [path] : [];
  });
}

function sourceFiles() {
  return [
    ...textFiles(resolve(root, 'apps/web/src')),
    ...textFiles(resolve(root, 'apps/web/public')),
    resolve(root, 'apps/web/index.html'),
  ];
}

function docFiles() {
  return [resolve(root, 'README.md'), ...textFiles(resolve(root, 'docs'))];
}

function readFontFaces() {
  const css = readFileSync(fontsCssPath, 'utf8');
  const families = new Set();
  const urls = [];
  for (const block of css.matchAll(/@font-face\s*\{([^}]*)\}/g)) {
    const body = block[1];
    const family = body.match(/font-family:\s*'([^']+)'/)?.[1];
    if (family) families.add(family);
    for (const url of body.matchAll(/url\(['"]?([^'")]+)['"]?\)/g)) urls.push(url[1]);
  }
  return { css, families: [...families].sort(), urls };
}

test('fonts.css chỉ khai báo Inter và Source Serif 4 từ file nội bộ', () => {
  const { css, families, urls } = readFontFaces();
  assert.deepEqual(families, ['Inter', 'Source Serif 4']);
  assert.ok(urls.length >= 6, `chỉ thấy ${urls.length} khai báo font`);
  for (const url of urls) {
    assert.ok(url.startsWith('/fonts/'), `font phải tự host, gặp ${url}`);
    assert.ok(existsSync(resolve(root, 'apps/web/public', url.slice(1))), `thiếu file ${url}`);
  }
  assert.doesNotMatch(css, /fonts\.(googleapis|gstatic)\.com/);
});

test('web không gọi Google Fonts khi chạy', () => {
  const matches = [];
  for (const file of sourceFiles()) {
    const content = readFileSync(file, 'utf8');
    if (/fonts\.(googleapis|gstatic)\.com/.test(content)) matches.push(file);
  }
  assert.deepEqual(matches, []);
});

test('mã và tài liệu không còn font/màu Quiet Fluency', () => {
  const retired = /Newsreader|Manrope|#f6fafc|#062326/i;
  const matches = [];
  for (const file of [...sourceFiles(), ...docFiles()]) {
    if (retired.test(readFileSync(file, 'utf8'))) matches.push(file);
  }
  assert.deepEqual(matches, []);
});

test('DESIGN.md và styles.css có đủ token màu/font tối thiểu', () => {
  const doc = readFileSync(resolve(root, designFiles.doc), 'utf8');
  const css = readFileSync(resolve(root, designFiles.css), 'utf8');
  for (const token of [
    'surface',
    'sheet',
    'on-surface',
    'on-surface-variant',
    'line',
    'field-border',
    'accent-voice',
    'success',
    'error',
    'on-primary',
  ]) {
    assert.match(css, new RegExp(`--color-${token}:`), `thiếu token --color-${token}`);
    assert.match(doc, new RegExp(`--color-${token}`), `tài liệu thiếu token --color-${token}`);
  }
  assert.match(css, /--font-body:\s*'Inter'/);
  assert.match(css, /--font-reading:\s*'Source Serif 4'/);
  assert.match(doc, /--font-body/);
  assert.match(doc, /--font-reading/);
  assert.doesNotMatch(doc, /name:\s*Quiet Fluency/);
});
