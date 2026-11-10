#!/usr/bin/env node
// Kiểm tra giao diện đã render ở các chiều rộng điện thoại/máy tính.
// Chỉ dùng phản hồi giả lập: không kết nối API thật, PostgreSQL, AI hoặc dữ liệu người dùng.

import { spawn, spawnSync } from 'node:child_process';
import console from 'node:console';
import { existsSync } from 'node:fs';
import { createServer } from 'node:net';
import path from 'node:path';
import process from 'node:process';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath, URL } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import { chromium } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HOST = '127.0.0.1';
const PORT = 4173;
const BASE_URL = `http://${HOST}:${PORT}`;
const VIEWPORTS = [
  { width: 320, height: 800 },
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
];
const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const BLOCKING_IMPACTS = new Set(['critical', 'serious']);
const CHROME_PATHS = [
  process.env.CHROME_PATH,
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
];

// Fixture cố định cho màn hình đăng nhập. Màn hình sau đăng nhập sẽ bổ sung sau.
const API_FIXTURES = {
  '/api/health': { status: 200, body: { status: 'ok' } },
  '/api/auth/me': { status: 401, body: { error: 'unauthenticated' } },
};

function run(command, args) {
  const result = spawnSync(command, args, { cwd: ROOT, stdio: 'inherit', env: process.env });
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(' ')} thất bại với mã ${result.status ?? 'không xác định'}`);
  }
}

function buildWeb() {
  console.log('• Biên dịch gói chung và web…');
  run('pnpm', ['--filter', '@companion/shared', 'build']);
  run('pnpm', ['--filter', '@companion/web', 'build']);
}

function delay(ms) {
  return wait(ms);
}

function assertPortFree(host, port) {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.unref();
    probe.once('error', (error) => {
      reject(new Error(`Cổng ${host}:${port} đang được dùng; dừng tiến trình khác rồi chạy lại.`, { cause: error }));
    });
    probe.listen({ host, port }, () => {
      probe.close(() => resolve());
    });
  });
}

async function startPreview() {
  await assertPortFree(HOST, PORT);
  const child = spawn(
    'pnpm',
    ['--filter', '@companion/web', 'exec', 'vite', 'preview', '--host', HOST, '--port', String(PORT), '--strictPort'],
    { cwd: ROOT, detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe'], env: process.env },
  );
  let output = '';
  let exited = false;
  child.stdout.on('data', (chunk) => { output += chunk; });
  child.stderr.on('data', (chunk) => { output += chunk; });
  child.once('exit', () => { exited = true; });
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (exited) break;
    try {
      const response = await globalThis.fetch(`${BASE_URL}/`);
      if (response.ok) return child;
    } catch {
      // Máy chủ chưa mở cổng; chờ tiếp.
    }
    await delay(200);
  }
  stopServer(child);
  throw new Error(`vite preview không sẵn sàng sau 20 giây.\n${output.trim()}`);
}

function stopServer(child) {
  if (!child) return;
  try {
    if (process.platform === 'win32') child.kill();
    else process.kill(-child.pid, 'SIGTERM');
  } catch {
    // Tiến trình đã dừng.
  }
}

async function launchBrowser() {
  try {
    return await chromium.launch({ headless: true });
  } catch (error) {
    const fallback = CHROME_PATHS.find((candidate) => candidate && existsSync(candidate));
    if (!fallback) {
      throw new Error(
        `Không mở được Chromium của Playwright. Chạy "pnpm exec playwright install chromium" hoặc đặt CHROME_PATH. Lỗi gốc: ${error.message}`,
        { cause: error },
      );
    }
    console.warn(`• Không thấy Chromium của Playwright; dùng Chrome có sẵn tại ${fallback}`);
    return chromium.launch({ headless: true, executablePath: fallback });
  }
}

async function installRoutes(page) {
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.startsWith('/api/')) {
      const fixture = API_FIXTURES[url.pathname] ?? { status: 404, body: { error: 'not_found' } };
      await route.fulfill({
        status: fixture.status,
        contentType: 'application/json',
        body: JSON.stringify(fixture.body),
      });
      return;
    }
    if (url.hostname === HOST || url.hostname === 'localhost') {
      await route.continue();
      return;
    }
    await route.abort();
  });
}

/* global document, window, getComputedStyle */
export function collectGeometry() {
  const isVisible = (element) => {
    const style = getComputedStyle(element);
    const rect = element.getBoundingClientRect();
    return style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 1 && rect.height > 1;
  };
  const describe = (element) => ({
    tag: element.tagName.toLowerCase(),
    className: typeof element.className === 'string' ? element.className.slice(0, 80) : '',
  });

  const overflow = document.documentElement.scrollWidth > window.innerWidth + 1;
  const offenders = [];
  if (overflow) {
    for (const element of document.querySelectorAll('body *')) {
      if (!isVisible(element) || element.closest('[aria-hidden="true"]')) continue;
      const rect = element.getBoundingClientRect();
      if (rect.right > window.innerWidth + 1 || rect.left < -1) {
        offenders.push({ ...describe(element), left: Math.round(rect.left), right: Math.round(rect.right) });
      }
      if (offenders.length >= 5) break;
    }
  }

  const smallText = [];
  for (const element of document.querySelectorAll('body *')) {
    const hasOwnText = [...element.childNodes].some((node) => node.nodeType === 3 && node.textContent.trim() !== '');
    if (!hasOwnText || ['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE'].includes(element.tagName)) continue;
    if (!isVisible(element) || element.closest('[aria-hidden="true"]')) continue;
    const fontSize = Number.parseFloat(getComputedStyle(element).fontSize);
    if (fontSize < 11) {
      smallText.push({
        ...describe(element),
        fontSize,
        text: element.textContent.trim().slice(0, 60),
      });
    }
  }

  return {
    overflow,
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    offenders,
    smallText,
  };
}

function describeTarget(node) {
  if (!node.target) return '';
  return Array.isArray(node.target) ? node.target.join(' ') : String(node.target);
}

function printViolation(violation) {
  console.log(`  - [${violation.impact}] ${violation.id}: ${violation.help}`);
  for (const node of violation.nodes.slice(0, 3)) {
    const lines = (node.failureSummary ?? '').split('\n').map((line) => line.trim()).filter(Boolean);
    const summary = lines.slice(1).join(' ') || lines[0] || '';
    console.log(`    ${describeTarget(node)}${summary ? ` — ${summary}` : ''}`);
  }
  if (violation.nodes.length > 3) console.log(`    … và ${violation.nodes.length - 3} phần tử khác`);
}

function auditViewport(browser, viewport) {
  return (async () => {
    const context = await browser.newContext({ viewport, serviceWorkers: 'block' });
    const page = await context.newPage();
    await installRoutes(page);
    try {
      await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle', timeout: 20000 });
      const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
      const geometry = await page.evaluate(collectGeometry);
      return { results, geometry };
    } finally {
      await context.close();
    }
  })();
}

function reportViewport(viewport, { results, geometry }) {
  const blocking = results.violations.filter((violation) => BLOCKING_IMPACTS.has(violation.impact));
  const advisory = results.violations.filter((violation) => !BLOCKING_IMPACTS.has(violation.impact));
  const label = `${viewport.width}x${viewport.height}`;
  console.log(`\n${label}: ${blocking.length} lỗi axe chặn, ${advisory.length} cảnh báo axe, ${geometry.overflow ? 'CÓ' : 'không'} tràn ngang, ${geometry.smallText.length} chữ dưới 11px`);
  for (const violation of blocking) printViolation(violation);
  for (const violation of advisory) printViolation(violation);
  if (geometry.overflow) {
    console.log(`  - tràn ngang: scrollWidth ${geometry.scrollWidth} > viewport ${geometry.innerWidth}; thu hẹp phần tử rộng nhất hoặc thêm min-width: 0/overflow-x phù hợp`);
    for (const item of geometry.offenders) {
      console.log(`    ${item.tag}${item.className ? `.${item.className.split(/\s+/).join('.')}` : ''} (${item.left}…${item.right}px)`);
    }
  }
  for (const item of geometry.smallText) {
    console.log(`  - chữ ${item.fontSize}px tại ${item.tag}${item.className ? `.${item.className.split(/\s+/).join('.')}` : ''}: “${item.text}”; tăng lên tối thiểu 11px nếu là chữ chức năng`);
  }
  return blocking.length + (geometry.overflow ? 1 : 0) + geometry.smallText.length;
}

async function main() {
  let server;
  let browser;
  try {
    buildWeb();
    console.log('• Mở vite preview…');
    server = await startPreview();
    browser = await launchBrowser();
    console.log(`• Quét ${BASE_URL}/ ở ${VIEWPORTS.map(({ width }) => width).join('/')}px`);
    let failures = 0;
    for (const viewport of VIEWPORTS) {
      const result = await auditViewport(browser, viewport);
      failures += reportViewport(viewport, result);
    }
    console.log(`\nKết quả: ${failures === 0 ? 'ĐẠT (không có P0)' : `KHÔNG ĐẠT (${failures} P0)`}`);
    process.exitCode = failures === 0 ? 0 : 1;
  } catch (error) {
    console.error(`\nKhông hoàn tất kiểm tra giao diện: ${error.message}`);
    process.exitCode = 1;
  } finally {
    if (browser) await browser.close().catch(() => {});
    stopServer(server);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
