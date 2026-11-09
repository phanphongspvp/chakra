import console from 'node:console';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

export const designFiles = {
  css: 'apps/web/src/styles/styles.css',
  doc: 'docs/design/DESIGN.md',
};

// Token màu/font trong :root phải khớp frontmatter; các nhóm khác chưa thuộc phạm vi issue.
const tokenSections = {
  color: 'colors',
  font: 'fonts',
};

const literalPatterns = [
  { label: 'mã màu hex', pattern: /#[0-9a-f]{3,8}\b/gi },
  { label: 'hàm màu rgb/rgba', pattern: /\brgba?\s*\(/gi },
  { label: 'hàm màu hsl/hsla', pattern: /\bhsla?\s*\(/gi },
];

function lineOf(text, index) {
  return text.slice(0, index).split('\n').length;
}

function unquote(value) {
  return value.trim().replace(/^(['"])(.*)\1$/, '$2');
}

function normalizeColor(value) {
  const color = unquote(value).toLowerCase();
  const hex = color.match(/^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/)?.[1];
  if (!hex) return color.replace(/\s+/g, ' ');
  const digits = hex.length <= 4 ? [...hex].map((digit) => `${digit}${digit}`).join('') : hex;
  return `#${digits}`;
}

function primaryFamily(value) {
  return unquote(value.split(',')[0]).toLowerCase();
}

function normalizeTokenValue(section, value) {
  return section === 'colors' ? normalizeColor(value) : primaryFamily(value);
}

function tokenName(section, key) {
  return `--${section === 'colors' ? 'color' : 'font'}-${key}`;
}

// Bỏ comment và thay mọi block :root bằng khoảng trắng cùng độ dài để giữ số dòng.
function readCss(css) {
  const source = css.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ' '));
  const tokens = new Map();
  let masked = source;
  for (const match of source.matchAll(/:root\s*\{([^}]*)\}/g)) {
    for (const declaration of match[1].matchAll(/--([a-z0-9-]+)\s*:\s*([^;]+);/g)) {
      const [, name, value] = declaration;
      const section = Object.keys(tokenSections).find((prefix) => name.startsWith(`${prefix}-`));
      if (section) tokens.set(`--${name}`, value.trim());
    }
    const blank = match[0].replace(/[^\n]/g, ' ');
    masked = masked.slice(0, match.index) + blank + masked.slice(match.index + match[0].length);
  }
  return { tokens, masked };
}

// Chỉ đọc frontmatter dạng `colors:`/`fonts:` một cấp, đúng cấu trúc tài liệu đang dùng.
function readDesignDoc(markdown) {
  const match = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!match) return null;
  const sections = { colors: new Map(), fonts: new Map() };
  let current = null;
  for (const line of match[1].split(/\r?\n/)) {
    const heading = line.match(/^([a-z]+):\s*$/);
    if (heading) {
      current = sections[heading[1]] ?? null;
      continue;
    }
    const entry = line.match(/^ {2}([a-z0-9-]+):\s*(.+?)\s*$/);
    if (current && entry) current.set(entry[1], unquote(entry[2]));
  }
  return {
    sections,
    body: markdown.slice(match[0].length),
    bodyStart: match[0].length,
  };
}

function checkTokenPairs(cssTokens, sections) {
  const errors = [];
  for (const [name, value] of cssTokens) {
    const bare = name.slice(2);
    const section = Object.keys(tokenSections).find((prefix) => bare.startsWith(`${prefix}-`));
    const key = bare.slice(section.length + 1);
    const expectedSection = tokenSections[section];
    const documented = sections[expectedSection].get(key);
    if (documented === undefined) {
      errors.push(`${designFiles.doc}: thiếu token ${name} (${value}) đang dùng trong ${designFiles.css}.`);
    } else if (normalizeTokenValue(expectedSection, documented) !== normalizeTokenValue(expectedSection, value)) {
      errors.push(
        `${designFiles.css}: token ${name} = ${value} lệch ${designFiles.doc}: ${expectedSection}.${key} = ${documented}.`,
      );
    }
  }
  for (const [section, entries] of Object.entries(sections)) {
    for (const [key, value] of entries) {
      const name = tokenName(section, key);
      if (!cssTokens.has(name)) {
        errors.push(`${designFiles.doc}: ${section}.${key} = ${value} không có token ${name} tương ứng trong ${designFiles.css}.`);
      }
    }
  }
  return errors;
}

function checkLiterals(css) {
  const errors = [];
  for (const { label, pattern } of literalPatterns) {
    for (const match of css.masked.matchAll(pattern)) {
      errors.push(
        `${designFiles.css}:${lineOf(css.masked, match.index)}: ${label} ngoài :root: ${match[0].trim()}.`,
      );
    }
  }
  for (const match of css.masked.matchAll(/\bfont-family\s*:\s*([^;}]+)/gi)) {
    const value = match[1].trim();
    if (/^var\(--font-[a-z0-9-]+\)$/i.test(value)) continue;
    errors.push(
      `${designFiles.css}:${lineOf(css.masked, match.index)}: font-family literal ngoài :root: ${value}.`,
    );
  }
  return errors;
}

function checkProseColors(markdown, doc, cssTokens) {
  const valid = new Set(
    [...cssTokens]
      .filter(([name]) => name.startsWith('--color-'))
      .map(([, value]) => normalizeColor(value)),
  );
  const errors = [];
  for (const match of doc.body.matchAll(/#[0-9a-f]{3,8}\b/gi)) {
    if (valid.has(normalizeColor(match[0]))) continue;
    errors.push(
      `${designFiles.doc}:${lineOf(markdown, doc.bodyStart + match.index)}: mã màu ${match[0]} trong tài liệu không có trong bộ token.`,
    );
  }
  return errors;
}

export function checkDesignTokens(root) {
  const cssPath = resolve(root, designFiles.css);
  const docPath = resolve(root, designFiles.doc);
  let cssSource;
  let markdown;
  try {
    cssSource = readFileSync(cssPath, 'utf8');
    markdown = readFileSync(docPath, 'utf8');
  } catch (error) {
    return [`Không đọc được file thiết kế: ${error.message}`];
  }

  const css = readCss(cssSource);
  const errors = checkLiterals(css);
  const doc = readDesignDoc(markdown);
  if (!doc) {
    errors.push(`${designFiles.doc}: thiếu frontmatter YAML chứa colors/fonts.`);
    return errors;
  }
  errors.push(...checkTokenPairs(css.tokens, doc.sections));
  errors.push(...checkProseColors(markdown, doc, css.tokens));
  return errors;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const errors = checkDesignTokens(resolve(import.meta.dirname, '..'));
    if (errors.length) {
      console.error(errors.join('\n'));
      process.exitCode = 1;
    } else {
      console.log(
        `Đạt: token màu/font trong ${designFiles.css} khớp ${designFiles.doc} và không có màu/font literal ngoài :root.`,
      );
    }
  } catch (error) {
    console.error(`Không kiểm tra được design token: ${error.message}`);
    process.exitCode = 1;
  }
}
