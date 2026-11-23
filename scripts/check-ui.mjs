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
import { resolveFixture, fixtureIds } from './ui-fixtures.mjs';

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
const FONT_HOSTS = new Set(['fonts.googleapis.com', 'fonts.gstatic.com']);
const CHROME_PATHS = [
  process.env.CHROME_PATH,
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
];

// Năm màn hình chính; điều hướng bằng tab/rail như người dùng thật, kịch bản deep link mở thẳng URL.
const SCREENS = {
  login: { label: 'Đăng nhập', auth: false, path: '/', ready: '#login-title' },
  home: { label: 'Trang chủ', auth: true, path: '/', ready: '.home-title' },
  practice: { label: 'Luyện tập', auth: true, nav: 1, path: '/practice', ready: '#conversation-title' },
  history: { label: 'Lịch sử', auth: true, nav: 2, path: '/history', ready: '.history-title' },
  profile: { label: 'Hồ sơ', auth: true, nav: 3, path: '/profile', ready: '.profile-username' },
};

// Kịch bản dữ liệu giả lập; kịch bản `default` quét đủ bốn màn hình sau đăng nhập.
// `deep-link` mở thẳng URL của từng màn hình thay vì bấm tab/rail.
const SCENARIOS = [
  { id: 'login', label: 'Đăng nhập', screens: ['login'] },
  {
    id: 'register', label: 'Đăng ký bằng email', screens: ['login'], expect: { login: '#register-email' },
    prepare: async (page) => {
      await page.getByRole('button', { name: 'Tạo tài khoản mới' }).click();
    },
  },
  {
    id: 'verify', label: 'Nhập mã xác minh', screens: ['login'], expect: { login: '#verify-code' },
    prepare: async (page) => {
      await page.getByRole('button', { name: 'Tạo tài khoản mới' }).click();
      await page.getByLabel('Email @gmail.com').fill('learner.ui@gmail.com');
      await page.getByRole('button', { name: 'Gửi mã xác minh' }).click();
    },
  },
  {
    id: 'password', label: 'Tạo mật khẩu', screens: ['login'], expect: { login: '#register-password' },
    prepare: async (page) => {
      await page.getByRole('button', { name: 'Tạo tài khoản mới' }).click();
      await page.getByLabel('Email @gmail.com').fill('learner.ui@gmail.com');
      await page.getByRole('button', { name: 'Gửi mã xác minh' }).click();
      await page.locator('#verify-code').fill('012345');
      await page.getByRole('button', { name: 'Xác minh email' }).click();
    },
  },
  {
    id: 'default', label: 'Dữ liệu mặc định', screens: ['home', 'practice', 'history', 'profile'],
    expect: { home: '.recent-list', practice: '.turn-ai', history: '.history-list', profile: '.profile-api-status' },
  },
  {
    id: 'deep-link', label: 'Mở trực tiếp bằng URL', direct: true,
    screens: ['home', 'practice', 'history', 'profile'],
    expect: { home: '.recent-list', practice: '.turn-ai', history: '.history-list', profile: '.profile-api-status' },
    assert: async (page, screenId) => {
      const failures = [];
      const path = new URL(page.url()).pathname;
      if (path !== SCREENS[screenId].path) failures.push(`URL là ${path}, cần ${SCREENS[screenId].path}`);
      const current = page.locator('.nav-item[aria-current="page"], .rail-item[aria-current="page"]');
      const count = await current.count();
      if (count !== 1) failures.push(`có ${count} mục aria-current="page" thay vì 1`);
      return failures;
    },
  },
  {
    id: 'empty', label: 'Trạng thái rỗng', screens: ['home', 'history'],
    expect: { home: '.home-state:not(.home-state-error)', history: '.empty-state' },
  },
  {
    id: 'error', label: 'Lỗi tải dữ liệu', screens: ['home', 'history'],
    expect: { home: '.home-state-error', history: '.history-state-error' },
  },
  { id: 'feedback-ready', label: 'Nhận xét sẵn sàng', screens: ['practice'], expect: { practice: '.feedback-success' } },
  { id: 'feedback-pending', label: 'Nhận xét đang tạo', screens: ['practice'], expect: { practice: '.feedback-spinner' } },
  {
    id: 'feedback-note', label: 'Ghi chú cuối buổi', screens: ['practice'], expect: { practice: '.feedback-success' },
    prepare: async (page) => {
      await page.getByRole('button', { name: 'Ghi chú của buổi' }).click();
    },
    assert: async (page) => notePopoverFailures(page, 'Ghi chú fixture, không phải dữ liệu người dùng thật.'),
  },
  {
    id: 'feedback-note-empty', label: 'Ghi chú cuối buổi chưa có nội dung', screens: ['practice'],
    expect: { practice: '.feedback-spinner' },
    prepare: async (page) => {
      await page.getByRole('button', { name: 'Ghi chú của buổi' }).click();
    },
    assert: async (page) => notePopoverFailures(page, 'Chưa có ghi chú cho buổi này.'),
  },
  {
    id: 'new-session', label: 'Tạo buổi mới', screens: ['practice'], expect: { practice: '.turn-ai' },
    assert: async (page) => {
      const failures = [];
      let posts = 0;
      page.on('request', (request) => {
        if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/conversations') posts += 1;
      });
      const draft = 'I usually walk to school.';
      const composer = page.locator('.practice-dock textarea, .practice-dock input').first();
      await composer.fill(draft);
      const create = page.getByRole('button', { name: 'Buổi mới' });
      await create.click();
      const dialog = page.getByRole('dialog', { name: 'Tạo buổi mới?' });
      if (await dialog.count() !== 1) return ['không mở hộp xác nhận tạo buổi mới'];
      const focused = await page.evaluate(() => document.activeElement?.textContent?.trim() ?? '');
      if (focused !== 'Hủy') failures.push(`focus ban đầu trong hộp xác nhận là “${focused}”, cần “Hủy”`);
      await dialog.getByRole('button', { name: 'Hủy' }).click();
      if (posts !== 0) failures.push('bấm Hủy mà vẫn gọi POST /conversations');
      if (await composer.inputValue() !== draft) failures.push('bấm Hủy làm mất bản nháp');
      await create.click();
      await page.getByRole('button', { name: 'Xác nhận tạo buổi' }).click();
      await page.locator('.practice-hint').waitFor({ timeout: 5000 })
        .catch(() => failures.push('không mở buổi mới sau khi xác nhận'));
      if (posts !== 1) failures.push(`tạo buổi ${posts} lần thay vì 1`);
      if (!(await create.isDisabled())) failures.push('nút tạo buổi vẫn bật ngay sau khi tạo');
      await create.evaluate((element) => { element.click(); element.click(); });
      await delay(300);
      if (posts !== 1) failures.push(`bấm nhanh tạo thêm buổi: ${posts} lần`);
      return failures;
    },
  },
  { id: 'turn-failed', label: 'Lượt gửi lỗi', screens: ['practice'], expect: { practice: '.turn-failure' } },
  {
    id: 'dock-collapse', label: 'Thu gọn bảng nhập', screens: ['practice'], viewports: [320, 390],
    expect: { practice: '.turn-ai' },
    prepare: async (page) => {
      await page.getByRole('button', { name: 'Thu gọn bảng nhập' }).click();
    },
    assert: async (page) => {
      const failures = [];
      const dock = page.locator('.practice-dock');
      const height = await dock.evaluate((el) => Math.round(el.getBoundingClientRect().height));
      if (height > 80) failures.push(`bảng thu gọn cao ${height}px, cần khoảng 72px`);
      if (await page.locator('.practice-dock input, .practice-dock textarea').count() !== 0) failures.push('ô gõ vẫn hiện khi thu gọn');
      if (await page.getByRole('button', { name: 'Gợi ý' }).count() !== 0) failures.push('chip Gợi ý vẫn hiện khi thu gọn');
      if (await page.getByRole('button', { name: 'Nhấn để nói' }).count() !== 1) failures.push('thiếu nút mic trong thanh thu gọn');
      const expand = page.getByRole('button', { name: 'Mở rộng bảng nhập' });
      if (await expand.getAttribute('aria-expanded') !== 'false') failures.push('nút mở rộng thiếu aria-expanded="false"');
      await expand.click();
      if (await page.locator('.practice-dock input, .practice-dock textarea').count() !== 1) failures.push('không mở rộng lại được ô gõ');
      if (await page.getByRole('button', { name: 'Thu gọn bảng nhập' }).count() !== 1) failures.push('không có lại nút thu gọn');
      return failures;
    },
  },
  {
    id: 'translation', label: 'Bản dịch tiếng Việt', screens: ['practice'],
    expect: { practice: '.translation-text' },
    prepare: async (page) => {
      await page.getByRole('button', { name: 'Hiện bản dịch' }).first().click();
    },
    assert: async (page) => {
      const failures = [];
      const text = page.locator('.translation-text').first();
      if ((await text.getAttribute('lang')) !== 'vi') failures.push('bản dịch thiếu lang="vi"');
      if (!(await text.innerText()).includes('khởi đầu nhẹ nhàng')) failures.push('sai nội dung bản dịch');
      if (!(await page.locator('.turn-ai').first().innerText()).includes('calm start')) failures.push('câu tiếng Anh bị mất');
      await page.getByRole('button', { name: 'Ẩn bản dịch' }).first().click();
      if (await page.locator('.translation-text').count() !== 0) failures.push('không ẩn được bản dịch');
      // Bàn phím: nút là phần tử gốc nên Enter mở lại bản dịch, không cần chuột.
      const show = page.getByRole('button', { name: 'Hiện bản dịch' }).first();
      await show.focus();
      await page.keyboard.press('Enter');
      if (await page.locator('.translation-text').count() !== 1) failures.push('không mở lại được bản dịch bằng bàn phím');
      return failures;
    },
  },
  {
    id: 'topic-change', label: 'Đổi chủ đề trong buổi', screens: ['practice'],
    expect: { practice: '.turn-ai' },
    prepare: async (page) => {
      await page.getByRole('button', { name: 'Đổi chủ đề' }).click();
    },
    assert: async (page) => {
      const failures = [];
      const dialog = page.getByRole('dialog', { name: 'Đổi chủ đề buổi luyện' });
      if (await dialog.count() !== 1) return ['không mở được hộp đổi chủ đề'];
      if (await dialog.getByText('Đang dùng').count() !== 1) failures.push('thiếu nhãn chủ đề đang dùng');
      await page.getByRole('radio', { name: /Travel plans/ }).check();
      await page.getByRole('button', { name: 'Xác nhận đổi' }).click();
      const title = page.locator('#conversation-title');
      await title.filter({ hasText: 'Travel plans' }).waitFor({ timeout: 5000 })
        .catch(() => failures.push('tiêu đề không đổi theo chủ đề mới'));
      if (await page.getByRole('dialog').count() !== 0) failures.push('hộp đổi chủ đề không đóng sau khi xác nhận');
      return failures;
    },
  },
  { id: 'offline', label: 'Ngoại tuyến', screens: ['practice'], expect: { practice: '.turn-ai' } },
  {
    id: 'uploading',
    label: 'Đang tải bản ghi',
    screens: ['practice'],
    mic: 'stream',
    expect: { practice: '.voice-upload' },
    prepare: async (page) => {
      await page.locator('.voice-button').click();
      // Chờ một nhịp để MediaRecorder có dữ liệu trước khi dừng.
      await page.waitForTimeout(300);
      await page.getByRole('button', { name: 'Dừng và gửi' }).click();
    },
    assert: async (page) => {
      const failures = [];
      const text = await page.locator('.voice-upload').innerText();
      if (!text.includes('Đang tải bản ghi lên…')) failures.push('thiếu nhãn “Đang tải bản ghi lên…”');
      if (!text.includes('Bước 1/2')) failures.push('thiếu nhãn “Bước 1/2”');
      if (!(await page.getByRole('button', { name: 'Hủy' }).isEnabled())) failures.push('nút Hủy bị tắt');
      const composer = page.locator('.practice-dock textarea, .practice-dock input').first();
      if (await composer.isEnabled()) failures.push('ô gõ vẫn bật khi đang tải bản ghi');
      return failures;
    },
  },
  {
    id: 'mic-denied',
    label: 'Mic bị chặn',
    screens: ['practice'],
    mic: 'denied',
    expect: { practice: '.mic-alert' },
    prepare: async (page) => {
      await page.locator('.voice-button').click();
    },
    assert: async (page) => {
      const failures = [];
      const alert = await page.locator('.mic-alert').innerText();
      if (!alert.includes('Chưa dùng được micro.')) failures.push('thiếu nhãn “Chưa dùng được micro.”');
      if (!alert.includes('từ chối quyền micro')) failures.push('thiếu hướng dẫn theo mã denied');
      if (!(await page.getByRole('button', { name: 'Thử lại' }).isEnabled())) failures.push('nút Thử lại bị tắt');
      const composer = page.locator('.practice-dock textarea, .practice-dock input').first();
      if (!(await composer.isEnabled())) failures.push('ô gõ bị khóa khi chỉ micro bị chặn');
      await composer.focus();
      await page.keyboard.type('hello');
      if ((await composer.inputValue()) !== 'hello') failures.push('ô gõ không nhận chữ từ bàn phím');
      return failures;
    },
  },
  {
    id: 'duration-select',
    label: 'Chọn thời lượng buổi',
    screens: ['home'],
    expect: { home: '.topic-duration' },
    assert: async (page) => {
      const failures = [];
      const radios = page.locator('.topic-duration input[type="radio"]');
      if (await radios.count() !== 3) failures.push(`có ${await radios.count()} lựa chọn thời lượng thay vì 3`);
      if (!(await page.getByRole('radio', { name: '5 phút', exact: true }).isChecked())) failures.push('mặc định không phải 5 phút');
      await page.getByRole('radio', { name: '10 phút', exact: true }).check();
      if (!(await page.getByRole('radio', { name: '10 phút', exact: true }).isChecked())) failures.push('không chọn được 10 phút');
      // Radio phải giữ kích thước gốc và nhãn nằm trên một dòng, không bị khung ô nhập kéo giãn.
      const chip = await page.locator('.topic-duration-option').first().evaluate((label) => {
        const input = label.querySelector('input');
        const text = label.querySelector('span');
        const inputRect = input.getBoundingClientRect();
        const textRect = text.getBoundingClientRect();
        return {
          inputWidth: inputRect.width,
          inputHeight: inputRect.height,
          textHeight: textRect.height,
          lineHeight: Number.parseFloat(getComputedStyle(text).lineHeight),
        };
      });
      if (chip.inputWidth > 24 || chip.inputHeight > 24) {
        failures.push(`radio bị kéo thành ${Math.round(chip.inputWidth)}x${Math.round(chip.inputHeight)}px thay vì khoảng 16x16px`);
      }
      if (chip.textHeight > chip.lineHeight * 1.5) failures.push('nhãn thời lượng bị xuống dòng trong chip');
      return failures;
    },
  },
  {
    id: 'comeback',
    label: 'Quay lại sau thời gian nghỉ',
    screens: ['home'],
    expect: { home: '.comeback-card' },
    assert: async (page) => {
      const failures = [];
      const card = page.locator('.comeback-card');
      const text = await card.innerText();
      if (!text.includes('Bắt đầu 2 phút')) failures.push('thẻ không mời buổi 2 phút');
      if (/streak|XP|liên tiếp|điểm/i.test(text)) failures.push('thẻ dùng số liệu tạo áp lực');
      await page.getByRole('button', { name: 'Bỏ qua hôm nay' }).click();
      if (await page.locator('.comeback-card').count() !== 0) failures.push('không ẩn được thẻ sau khi bỏ qua');
      return failures;
    },
  },
  {
    id: 'timer-reminder',
    label: 'Nhắc tới mốc thời lượng',
    screens: ['practice'],
    expect: { practice: '.practice-timer-reminder' },
    init: async (page) => {
      // Giả lập buổi đã bắt đầu 6 phút trước trong tab này để mốc 5 phút đã qua.
      await page.addInitScript(({ key, startedAt }) => {
        window.sessionStorage.setItem(key, startedAt);
      }, { key: `chakra.practice.started.${fixtureIds.active}`, startedAt: String(Date.now() - 6 * 60 * 1000) });
    },
    assert: async (page) => {
      const failures = [];
      const clock = await page.locator('.practice-timer').innerText();
      if (!/Đã luyện 6:0\d \/ 5:00/.test(clock)) failures.push(`đồng hồ hiển thị “${clock}”`);
      if (!(await page.locator('.practice-timer-reminder').innerText()).includes('Đã tới mốc 5:00')) {
        failures.push('thiếu lời nhắc tới mốc');
      }
      const composer = page.locator('.practice-dock textarea, .practice-dock input').first();
      if (!(await composer.isEnabled())) failures.push('ô gõ bị khóa khi tới mốc');
      await page.getByRole('button', { name: 'Tiếp tục' }).click();
      if (await page.locator('.practice-timer-reminder').count() !== 0) failures.push('băng nhắc vẫn còn sau khi chọn Tiếp tục');
      const overtime = await page.locator('.practice-timer').innerText();
      if (!/Vượt mốc 1:0\d/.test(overtime)) failures.push(`không hiện thời gian vượt mốc: “${overtime}”`);
      return failures;
    },
  },
  {
    id: 'reminder-settings',
    label: 'Nhắc học qua email',
    screens: ['profile'],
    expect: { profile: '.reminder-settings' },
    assert: async (page) => {
      const failures = [];
      const toggle = page.getByRole('checkbox', { name: 'Bật nhắc qua email' });
      if (await toggle.isChecked()) failures.push('mặc định không tắt');
      if (await page.getByLabel('Giờ nhận').inputValue() !== '19') failures.push('giờ mặc định không phải 19');
      if (await page.getByLabel('Giờ nhận').locator('option').count() !== 13) failures.push('không đủ 13 lựa chọn giờ');
      await toggle.click();
      await page.locator('.reminder-toggle input:checked').waitFor({ timeout: 3000 }).catch(() => undefined);
      if (!(await toggle.isChecked())) failures.push('không bật được nhắc học');
      return failures;
    },
  },
  {
    id: 'reminder-no-email',
    label: 'Chưa có email nhắc học',
    screens: ['profile'],
    expect: { profile: '.reminder-no-email' },
    assert: async (page) => {
      const failures = [];
      if (!(await page.locator('.reminder-no-email').innerText()).includes('Chưa có email nhắc học')) {
        failures.push('thiếu hướng dẫn liên hệ chủ hệ thống');
      }
      if (await page.getByRole('checkbox', { name: 'Bật nhắc qua email' }).count() !== 0) {
        failures.push('vẫn hiện công tắc khi tài khoản chưa có email');
      }
      return failures;
    },
  },
];

/** Bảng ghi chú cuối buổi phải nằm trong viewport và nút mở phải full-width (CHAKRA-144). */
async function notePopoverFailures(page, expectedText) {
  const failures = [];
  const popover = page.locator('.dock-popover.note-popover-page');
  if (await popover.count() !== 1) return ['không mở được bảng ghi chú của buổi'];
  const viewport = page.viewportSize();
  const box = await popover.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return { top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right };
  });
  if (box.top < -1 || box.bottom > viewport.height + 1) {
    failures.push(`bảng ghi chú ngoài viewport: ${Math.round(box.top)}…${Math.round(box.bottom)} / cao ${viewport.height}`);
  }
  if (box.left < -1 || box.right > viewport.width + 1) failures.push('bảng ghi chú tràn ngang');
  if (!(await popover.innerText()).includes(expectedText)) failures.push('bảng ghi chú thiếu nội dung mong đợi');
  const width = await page.locator('.feedback-actions').evaluate((element) => element.getBoundingClientRect().width);
  const trigger = await page.getByRole('button', { name: 'Ghi chú của buổi' }).evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return { width: rect.width, height: rect.height };
  });
  if (Math.abs(trigger.width - width) > 1) {
    failures.push(`nút ghi chú rộng ${Math.round(trigger.width)}px thay vì ${Math.round(width)}px`);
  }
  if (trigger.height < 44) failures.push(`nút ghi chú cao ${Math.round(trigger.height)}px, cần 44px`);
  return failures;
}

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

async function installRoutes(page, scenario) {
  await page.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname.startsWith('/api/')) {
      let body = null;
      try { body = request.postDataJSON(); } catch {
        // Request không có JSON body; fixture chỉ cần body cho PATCH tùy chọn nhắc học.
      }
      const fixture = resolveFixture(request.method(), request.url(), scenario, body);
      // `null` = fixture cố ý không phản hồi để giữ trạng thái đang tải.
      if (!fixture) return;
      await route.fulfill({
        status: fixture.status,
        contentType: 'application/json',
        body: fixture.body === undefined ? '' : JSON.stringify(fixture.body),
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

/**
 * Giả lập micro ngay trong trình duyệt để kiểm tra trạng thái ghi âm mà không cần micro thật.
 * `stream` trả âm thanh tổng hợp từ WebAudio; `denied` từ chối quyền như khi người dùng bấm "Chặn".
 */
function installMicStub(page, mode) {
  return page.addInitScript((stubMode) => {
    if (!navigator.mediaDevices) return;
    if (stubMode === 'denied') {
      navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));
      return;
    }
    navigator.mediaDevices.getUserMedia = async () => {
      const context = new AudioContext();
      await context.resume();
      const oscillator = context.createOscillator();
      const destination = context.createMediaStreamDestination();
      oscillator.connect(destination);
      oscillator.start();
      return destination.stream;
    };
  }, mode);
}

/** Theo dõi font ngoài và asset 404 trên từng trang, không phụ thuộc nội dung màn hình. */
function trackAssets(page) {
  const state = { externalFonts: new Set(), assetErrors: new Set() };
  page.on('request', (request) => {
    const host = new URL(request.url()).hostname;
    if (FONT_HOSTS.has(host)) state.externalFonts.add(request.url());
  });
  page.on('response', (response) => {
    const url = new URL(response.url());
    const type = response.request().resourceType();
    if (response.status() >= 400 && (type === 'font' || type === 'image'
      || url.pathname.startsWith('/fonts/') || url.pathname.startsWith('/icons/'))) {
      state.assetErrors.add(`${response.status()} ${url.pathname}`);
    }
  });
  page.on('requestfailed', (request) => {
    const url = new URL(request.url());
    // Request tới font ngoài đã được ghi riêng; không tính hai lần.
    if (FONT_HOSTS.has(url.hostname)) return;
    const type = request.resourceType();
    if (type === 'font' || type === 'image' || url.pathname.startsWith('/fonts/') || url.pathname.startsWith('/icons/')) {
      state.assetErrors.add(`failed ${url.pathname} (${request.failure()?.errorText ?? 'unknown'})`);
    }
  });
  return state;
}

async function waitForQuiet(page) {
  await page.waitForLoadState('networkidle', { timeout: 15000 });
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

/**
 * Chờ animation ngắn (ví dụ rise-in) kết thúc để màu/tương phản không bị đo giữa lúc mờ dần.
 * Spinner vô hạn có thể không bao giờ xong nên dừng chờ sau 2,5 giây.
 */
async function waitForAnimations(page) {
  await page.evaluate(async () => {
    const running = document.getAnimations().filter((animation) => animation.playState === 'running');
    await Promise.race([
      Promise.allSettled(running.map((animation) => animation.finished)),
      new Promise((resolve) => setTimeout(resolve, 2500)),
    ]);
  });
}

async function openScreen(page, screen, direct = false) {
  await page.goto(`${BASE_URL}${direct ? screen.path : '/'}`, { waitUntil: 'networkidle', timeout: 20000 });
  if (direct) {
    await page.waitForSelector(screen.ready, { timeout: 15000 });
    await waitForQuiet(page);
  } else {
    await page.waitForSelector(screen.auth ? '.home-title' : '#login-title', { timeout: 15000 });
    if (screen.nav !== undefined) {
      await page.locator('.nav-item, .rail-item').nth(screen.nav).click();
      await page.waitForSelector(screen.ready, { timeout: 15000 });
      await waitForQuiet(page);
    }
  }
  await page.evaluate(async () => { await document.fonts.ready; });
}

/* global document, window, getComputedStyle, requestAnimationFrame, setTimeout, AudioContext, DOMException, navigator */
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

async function auditScreen(browser, viewport, scenario, screenId) {
  const screen = SCREENS[screenId];
  const context = await browser.newContext({ viewport, serviceWorkers: 'block' });
  const page = await context.newPage();
  const assets = trackAssets(page);
  await installRoutes(page, scenario.id);
  if (scenario.mic) await installMicStub(page, scenario.mic);
  if (scenario.init) await scenario.init(page);
  try {
    await openScreen(page, screen, scenario.direct === true);
    if (scenario.prepare) await scenario.prepare(page);
    const expected = scenario.expect?.[screenId];
    if (expected) await page.waitForSelector(expected, { timeout: 10000 });
    await waitForAnimations(page);
    if (scenario.id === 'offline') {
      await context.setOffline(true);
      await page.waitForSelector('.practice-offline', { timeout: 10000 });
      await waitForAnimations(page);
    }
    const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
    const geometry = await page.evaluate(collectGeometry);
    const scenarioFailures = scenario.assert ? await scenario.assert(page, screenId) : [];
    return {
      results,
      geometry,
      scenarioFailures,
      externalFonts: [...assets.externalFonts],
      assetErrors: [...assets.assetErrors],
    };
  } finally {
    if (scenario.id === 'offline') await context.setOffline(false).catch(() => {});
    await context.close();
  }
}

function reportScreen(name, viewport, { results, geometry, scenarioFailures, externalFonts, assetErrors }) {
  const blocking = results.violations.filter((violation) => BLOCKING_IMPACTS.has(violation.impact));
  const advisory = results.violations.filter((violation) => !BLOCKING_IMPACTS.has(violation.impact));
  const label = `${name} @ ${viewport.width}x${viewport.height}`;
  const failures = blocking.length + (geometry.overflow ? 1 : 0) + geometry.smallText.length
    + externalFonts.length + assetErrors.length + scenarioFailures.length;
  console.log(`\n${label}: ${blocking.length} lỗi axe chặn, ${advisory.length} cảnh báo axe, `
    + `${geometry.overflow ? 'CÓ' : 'không'} tràn ngang, ${geometry.smallText.length} chữ dưới 11px, `
    + `${externalFonts.length} request font ngoài, ${assetErrors.length} asset lỗi`);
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
  for (const url of externalFonts) console.log(`  - request font ngoài: ${url}; chuyển sang font tự host`);
  for (const error of assetErrors) console.log(`  - asset lỗi: ${error}`);
  for (const failure of scenarioFailures) console.log(`  - sai trạng thái: ${failure}`);
  return failures;
}

async function main() {
  let server;
  let browser;
  try {
    buildWeb();
    console.log('• Mở vite preview…');
    server = await startPreview();
    browser = await launchBrowser();
    console.log(`• Quét ${BASE_URL} qua điều hướng tab/rail và URL trực tiếp ở ${VIEWPORTS.map(({ width }) => width).join('/')}px`);
    let failures = 0;
    let audits = 0;
    for (const viewport of VIEWPORTS) {
      for (const scenario of SCENARIOS) {
        // Kịch bản chỉ dành cho mobile khai báo `viewports`; bỏ qua độ rộng còn lại.
        if (scenario.viewports && !scenario.viewports.includes(viewport.width)) continue;
        for (const screenId of scenario.screens) {
          const result = await auditScreen(browser, viewport, scenario, screenId);
          failures += reportScreen(`${scenario.label} · ${SCREENS[screenId].label}`, viewport, result);
          audits += 1;
        }
      }
    }
    console.log(`\nĐã quét ${audits} lượt (màn hình × trạng thái × độ rộng).`);
    console.log(`Kết quả: ${failures === 0 ? 'ĐẠT (không có P0)' : `KHÔNG ĐẠT (${failures} P0)`}`);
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
