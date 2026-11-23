import assert from 'node:assert/strict';
import { test } from 'node:test';
// `pnpm test` biên dịch @companion/shared trước khi chạy tệp này; fixture phải khớp schema đã xuất bản.
import {
  conversationNoteSchema, conversationPageSchema, conversationSchema, conversationSummarySchema, dailyTopicResponseSchema,
  healthResponseSchema, practiceProgressSchema, reminderSettingsSchema, sessionResponseSchema,
  verificationResponseSchema,
} from '../packages/shared/dist/index.js';
import { fixtureIds, resolveFixture } from './ui-fixtures.mjs';

const get = (path, scenario = 'default') => resolveFixture('GET', path, scenario);
const parsed = (schema, value, label) => {
  const result = schema.safeParse(value);
  assert.equal(result.success, true, `${label}: ${result.error?.issues.map((issue) => issue.message).join(', ')}`);
  return result.data;
};

test('phiên giả và các phản hồi GET khớp schema web dùng', () => {
  parsed(sessionResponseSchema, get('/api/auth/me').body, 'phiên');
  parsed(healthResponseSchema, get('/api/health').body, 'health');
  parsed(dailyTopicResponseSchema, get('/api/topics/today').body, 'chủ đề hôm nay');
  parsed(practiceProgressSchema, get('/api/progress').body, 'tiến bộ');
  parsed(conversationPageSchema, get('/api/conversations?limit=3').body, 'trang đầu');
  for (const id of Object.values(fixtureIds).filter((value) => value !== fixtureIds.user)) {
    parsed(conversationSchema, get(`/api/conversations/${id}`).body, `chi tiết ${id}`);
  }
});

test('trang danh sách phân trang bằng con trỏ và giữ tổng số buổi', () => {
  const first = parsed(conversationPageSchema, get('/api/conversations?limit=3').body, 'trang đầu');
  assert.equal(first.items.length, 3);
  assert.equal(first.total, 5);
  assert.equal(first.nextCursor, first.items[2].id);

  const second = parsed(conversationPageSchema, get(`/api/conversations?limit=3&cursor=${first.nextCursor}`).body, 'trang hai');
  assert.equal(second.items.length, 2);
  assert.equal(second.total, 5);
  assert.equal(second.nextCursor, null);
});

test('mỗi kịch bản mở đúng buổi đầu tiên cho màn Luyện tập', () => {
  const scenarios = ['default', 'feedback-ready', 'feedback-pending', 'turn-failed'];
  const expected = {
    default: fixtureIds.active,
    'feedback-ready': fixtureIds.ready,
    'feedback-pending': fixtureIds.pending,
    'turn-failed': fixtureIds.failedTurn,
  };
  for (const scenario of scenarios) {
    const page = parsed(conversationPageSchema, get('/api/conversations', scenario).body, scenario);
    assert.equal(page.items[0].id, expected[scenario], scenario);
    const detail = parsed(conversationSchema, get(`/api/conversations/${page.items[0].id}`, scenario).body, `${scenario} chi tiết`);
    assert.equal(detail.id, page.items[0].id, scenario);
  }

  const ready = parsed(conversationSchema, get(`/api/conversations/${fixtureIds.ready}`, 'feedback-ready').body, 'nhận xét sẵn sàng');
  assert.equal(ready.endedAt !== null, true);
  assert.equal(ready.feedback?.status, 'done');

  const pending = parsed(conversationSchema, get(`/api/conversations/${fixtureIds.pending}`, 'feedback-pending').body, 'nhận xét đang tạo');
  assert.equal(pending.feedback?.status, 'pending');
});

test('fixture bản dịch gắn đúng lượt AI và khớp schema', () => {
  const detail = parsed(conversationSchema, get(`/api/conversations/${fixtureIds.active}`, 'translation').body, 'bản dịch');
  assert.equal(detail.turns[0].translation, 'Đó là một khởi đầu nhẹ nhàng cho ngày mới. Bạn làm gì sau bữa sáng?');
  assert.equal(detail.turns[1].translation, null);
});

test('trạng thái nhận xét trong danh sách khớp chi tiết buổi', () => {
  const first = parsed(conversationPageSchema, get('/api/conversations?limit=3').body, 'trang đầu');
  const second = parsed(conversationPageSchema, get(`/api/conversations?limit=3&cursor=${first.nextCursor}`).body, 'trang hai');
  for (const item of [...first.items, ...second.items]) {
    const detail = parsed(conversationSchema, get(`/api/conversations/${item.id}`).body, `chi tiết ${item.id}`);
    assert.equal(detail.feedback?.status ?? null, item.feedbackStatus, item.id);
  }
});

test('kịch bản rỗng và lỗi tải trả đúng trạng thái', () => {
  const empty = parsed(conversationPageSchema, get('/api/conversations', 'empty').body, 'danh sách rỗng');
  assert.deepEqual(empty, { items: [], nextCursor: null, total: 0 });

  for (const path of ['/api/topics/today', '/api/conversations', `/api/conversations/${fixtureIds.active}`, '/api/progress']) {
    assert.equal(get(path, 'error').status, 500, path);
  }
});

test('kịch bản đang tải bản ghi và mic bị chặn giữ nguyên dữ liệu, chỉ treo request audio', () => {
  const audioPath = `/api/conversations/${fixtureIds.active}/turns/${fixtureIds.failedTurn}/audio`;
  for (const scenario of ['uploading', 'mic-denied']) {
    const page = parsed(conversationPageSchema, get('/api/conversations', scenario).body, scenario);
    assert.equal(page.items[0].id, fixtureIds.active, scenario);
    parsed(conversationSchema, get(`/api/conversations/${fixtureIds.active}`, scenario).body, `${scenario} chi tiết`);
  }

  // Chỉ kịch bản đang tải mới treo phản hồi; `null` nghĩa là trình duyệt không nhận phản hồi.
  assert.equal(resolveFixture('POST', audioPath, 'uploading'), null);
  assert.equal(resolveFixture('POST', audioPath, 'mic-denied').status, 404);
  assert.equal(resolveFixture('POST', audioPath, 'default').status, 404);
});

test('màn đăng nhập nhận 401 còn endpoint lạ nhận 404', () => {
  assert.equal(get('/api/auth/me', 'login').status, 401);
  assert.equal(get('/api/auth/me', 'register').status, 401);
  assert.equal(get('/api/auth/me', 'verify').status, 401);
  assert.equal(get('/api/auth/me', 'password').status, 401);
  assert.equal(resolveFixture('POST', '/api/auth/register', 'verify').status, 202);
  assert.equal(resolveFixture('POST', '/api/auth/register/resend', 'verify').status, 202);
  parsed(verificationResponseSchema, resolveFixture('POST', '/api/auth/register/verify', 'verify').body, 'xác minh email');
  parsed(sessionResponseSchema, resolveFixture('POST', '/api/auth/register/complete', 'verify').body, 'hoàn tất đăng ký');
  assert.equal(get('/api/khong-ton-tai').status, 404);
  assert.equal(get(`/api/conversations/${fixtureIds.older}`).status, 200);
  assert.equal(get('/api/conversations/00000000-0000-4000-8000-000000000000').status, 404);
});

test('ghi chú dùng đúng hợp đồng của màn Luyện tập', () => {
  const saved = resolveFixture('PUT', `/api/conversations/${fixtureIds.active}/note`, 'default');
  assert.equal(saved.status, 200);
  parsed(conversationNoteSchema, saved.body, 'ghi chú');
  assert.equal(resolveFixture('DELETE', `/api/conversations/${fixtureIds.active}/note`, 'default').status, 204);
});

test('tạo buổi mới trả tóm tắt rỗng hợp lệ cho kịch bản giao diện', () => {
  const created = resolveFixture('POST', '/api/conversations', 'new-session', { topicId: 'morning-routines', durationMinutes: 5 });
  assert.equal(created.status, 201);
  const summary = parsed(conversationSummarySchema, created.body, 'tạo buổi mới');
  assert.equal(summary.id, fixtureIds.created);
  assert.equal(summary.endedAt, null);
  assert.equal(resolveFixture('POST', `/api/conversations/${fixtureIds.active}/turns`, 'default').status, 404);
});

test('đổi chủ đề trả tóm tắt buổi hợp lệ cho kịch bản giao diện', () => {
  const changed = resolveFixture('PATCH', `/api/conversations/${fixtureIds.active}/topic`, 'topic-change');
  assert.equal(changed.status, 200);
  const summary = parsed(conversationSummarySchema, changed.body, 'đổi chủ đề');
  assert.equal(summary.id, fixtureIds.active);
  assert.equal(summary.topic, 'travel-plans');
  assert.equal(summary.topicTitle, 'Travel plans');
});

test('tùy chọn nhắc học khớp schema và mặc định tắt', () => {
  const settings = parsed(reminderSettingsSchema, get('/api/reminders').body, 'nhắc học');
  assert.deepEqual(settings, {
    enabled: false, hour: 19, timezone: 'Asia/Ho_Chi_Minh', email: 'ban_hoc@example.com',
  });

  const changed = resolveFixture('PATCH', '/api/reminders', 'default', {
    enabled: true, hour: 20, timezone: 'Asia/Ho_Chi_Minh',
  });
  assert.equal(changed.status, 200);
  const parsedChanged = parsed(reminderSettingsSchema, changed.body, 'bật nhắc học');
  assert.equal(parsedChanged.enabled, true);
  assert.equal(parsedChanged.hour, 20);

  const missing = parsed(reminderSettingsSchema, get('/api/reminders', 'reminder-no-email').body, 'chưa có email');
  assert.equal(missing.email, null);
  assert.equal(missing.enabled, false);

  assert.equal(resolveFixture('GET', '/api/reminders', 'reminder-enabled').body.enabled, true);
});
