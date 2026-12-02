import { URL } from 'node:url';

// Fixture cố định cho kiểm tra giao diện sau đăng nhập.
// Không dùng tài khoản thật, PostgreSQL, Gemini/STT/TTS hay dữ liệu người dùng;
// mọi giá trị ở đây chỉ để dàn trang và được kiểm tra lại bằng schema dùng chung.

const FIXTURE_DATE = '2026-11-12';
const FIXTURE_CREATED_AT = '2026-11-01T00:00:00.000Z';
// Hạn phiên cách hiện tại 7 ngày để không vượt giới hạn 32-bit (~24,8 ngày) của setTimeout trên Chromium.
const FIXTURE_EXPIRES_AT = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

export const fixtureIds = {
  user: '5e6f7081-92a3-4e1f-8a3b-4c5d6e7f8091',
  active: '0f8e2c1a-4b3d-4c5e-8f90-1a2b3c4d5e6f',
  ready: '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d',
  pending: '2b3c4d5e-6f70-4b8c-9d0e-1f2a3b4c5d6e',
  failedTurn: '3c4d5e6f-7081-4c9d-8e1f-2a3b4c5d6e7f',
  older: '4d5e6f70-8192-4d0e-9f2a-3b4c5d6e7f80',
  created: '5f607182-a3b4-4e2f-9b5c-6d7e8f9012a3',
};

const turnIds = [
  '6f708192-a3b4-4f2a-9b4c-5d6e7f8091a2',
  '708192a3-b4c5-4a3b-8c5d-6e7f8091a2b3',
  '8192a3b4-c5d6-4b4c-9d6e-7f8091a2b3c4',
  '92a3b4c5-d6e7-4c5d-8e7f-8091a2b3c4d5',
];

const json = (status, body) => ({ status, body });
const notFound = () => json(404, { error: 'not_found' });
const serverError = () => json(500, { message: 'Không tải được dữ liệu kiểm tra.' });

const session = {
  user: { id: fixtureIds.user, username: 'ban_hoc', createdAt: FIXTURE_CREATED_AT },
  expiresAt: FIXTURE_EXPIRES_AT,
};

const summaries = {
  active: {
    id: fixtureIds.active, createdAt: '2026-11-12T07:30:00.000Z',
    topic: 'morning-routines', topicTitle: 'Morning routines', endedAt: null, durationMinutes: 5, level: 'A1',
  },
  ready: {
    id: fixtureIds.ready, createdAt: '2026-11-11T09:00:00.000Z',
    topic: 'weekend-plans', topicTitle: 'Weekend plans', endedAt: '2026-11-11T09:12:00.000Z', durationMinutes: 10, level: 'A1',
  },
  pending: {
    id: fixtureIds.pending, createdAt: '2026-11-10T18:00:00.000Z',
    topic: 'ordering-coffee', topicTitle: 'Ordering coffee', endedAt: '2026-11-10T18:10:00.000Z', durationMinutes: 5, level: 'A2',
  },
  failedTurn: {
    id: fixtureIds.failedTurn, createdAt: '2026-11-09T10:00:00.000Z',
    topic: 'travel-plans', topicTitle: 'Travel plans', endedAt: null, durationMinutes: 15, level: 'A2',
  },
  older: {
    id: fixtureIds.older, createdAt: '2026-11-08T09:00:00.000Z',
    topic: 'hobbies', topicTitle: 'Free-time hobbies', endedAt: '2026-11-08T09:20:00.000Z', durationMinutes: 15, level: 'B1',
  },
  // Buổi do kịch bản tạo buổi mới nhận được; không nằm trong danh sách trang đầu.
  created: {
    id: fixtureIds.created, createdAt: '2026-11-12T08:00:00.000Z',
    topic: 'morning-routines', topicTitle: 'Morning routines', endedAt: null, durationMinutes: 5, level: 'A1',
  },
};

const listMeta = {
  active: { turnCount: 2, feedbackStatus: null },
  ready: { turnCount: 3, feedbackStatus: 'done' },
  pending: { turnCount: 2, feedbackStatus: 'pending' },
  failedTurn: { turnCount: 3, feedbackStatus: null },
  older: { turnCount: 1, feedbackStatus: 'unknown' },
  created: { turnCount: 0, feedbackStatus: null },
};

const turns = {
  repliedHabit: {
    turnId: turnIds[0], input: 'I usually wake up at six thirty.', status: 'replied',
    answer: 'That sounds like a calm start to the day. What do you do after breakfast?',
    // Bản dịch đã lưu (CHAKRA-119); fixture khác không có bản dịch nên đọc thành null.
    translation: 'Đó là một khởi đầu nhẹ nhàng cho ngày mới. Bạn làm gì sau bữa sáng?',
  },
  repliedWeekend: {
    turnId: turnIds[1], input: 'This weekend I am going to visit my parents.', status: 'replied',
    answer: 'Visiting family sounds lovely. Who will you travel with?',
  },
  transcribed: {
    turnId: turnIds[2], input: 'I walk to school with my sister.', status: 'transcribed', answer: null,
  },
  failed: {
    turnId: turnIds[3], input: 'Sometimes I listen to music before class.', status: 'failed', answer: null,
  },
};

const readyFeedback = {
  status: 'done', reason: null, retryable: false,
  priority: 'Dùng trạng từ tần suất để câu tự nhiên hơn',
  explanation: 'Câu của bạn đúng thì hiện tại đơn. Thêm "usually" hoặc "often" sẽ giúp người nghe hiểu thói quen rõ hơn.',
  example: 'I usually wake up at six thirty and have breakfast at home.',
};

const pendingFeedback = {
  status: 'pending', reason: null, retryable: false,
  priority: null, explanation: null, example: null,
};

const fixtureNote = {
  content: 'Ghi chú fixture, không phải dữ liệu người dùng thật.',
  createdAt: '2026-11-11T09:13:00.000Z',
  updatedAt: '2026-11-11T09:13:00.000Z',
};

const details = {
  active: { ...summaries.active, turns: [turns.repliedHabit, turns.repliedWeekend], feedback: null, note: null },
  ready: {
    ...summaries.ready,
    turns: [turns.repliedWeekend, turns.failed, turns.transcribed],
    feedback: readyFeedback,
    note: fixtureNote,
  },
  pending: { ...summaries.pending, turns: [turns.repliedHabit, turns.transcribed], feedback: pendingFeedback, note: null },
  failedTurn: { ...summaries.failedTurn, turns: [turns.repliedHabit, turns.failed, turns.transcribed], feedback: null, note: null },
  older: {
    ...summaries.older,
    turns: [turns.repliedHabit],
    feedback: { status: 'unknown', reason: 'error', retryable: false, priority: null, explanation: null, example: null },
    note: null,
  },
  created: { ...summaries.created, turns: [], feedback: null, note: null },
};

// Thứ tự buổi quyết định buổi nào mở đầu tiên trên màn Luyện tập.
const listOrders = {
  default: ['active', 'ready', 'pending', 'failedTurn', 'older'],
  login: ['active', 'ready', 'pending', 'failedTurn', 'older'],
  offline: ['active', 'ready', 'pending', 'failedTurn', 'older'],
  'feedback-ready': ['ready', 'active', 'pending', 'failedTurn', 'older'],
  'feedback-pending': ['pending', 'ready', 'active', 'failedTurn', 'older'],
  'turn-failed': ['failedTurn', 'active', 'ready', 'pending', 'older'],
  translation: ['active', 'ready', 'pending', 'failedTurn', 'older'],
  uploading: ['active', 'ready', 'pending', 'failedTurn', 'older'],
  'mic-denied': ['active', 'ready', 'pending', 'failedTurn', 'older'],
  'feedback-note': ['ready', 'active', 'pending', 'failedTurn', 'older'],
  'feedback-note-empty': ['pending', 'ready', 'active', 'failedTurn', 'older'],
  empty: [],
  error: ['active', 'ready', 'pending', 'failedTurn', 'older'],
};

const progress = {
  endedSessions: 3,
  totalTurns: 11,
  practiceDays: 4,
  // Luôn là "vừa luyện" để kịch bản mặc định không tự hiện thẻ quay lại theo ngày thực.
  lastPracticedAt: new Date(Date.now() - 86_400_000).toISOString(),
};

// Kịch bản riêng cho thẻ quay lại: lần luyện rất cũ để chắc chắn đã nghỉ đủ ngưỡng.
const comebackProgress = { ...progress, lastPracticedAt: '2020-01-01T00:00:00.000Z' };

const keyById = Object.fromEntries(Object.entries(summaries).map(([key, value]) => [value.id, key]));

function conversationListItem(id) {
  return { ...summaries[id], ...listMeta[id] };
}

function listFixture(url, scenario) {
  const order = listOrders[scenario] ?? listOrders.default;
  const requested = Number(url.searchParams.get('limit'));
  const limit = Number.isInteger(requested) && requested > 0 ? Math.min(requested, 50) : 20;
  const cursorKey = keyById[url.searchParams.get('cursor') ?? ''];
  const cursorIndex = cursorKey ? order.indexOf(cursorKey) : -1;
  const start = cursorKey ? Math.max(0, cursorIndex + 1) : 0;
  const ids = order.slice(start, start + limit);
  const items = ids.map(conversationListItem);
  const nextCursor = start + limit < order.length ? items.at(-1)?.id ?? null : null;
  return json(200, { items, nextCursor, total: order.length });
}

const errorPaths = new Set(['/api/topics/today', '/api/conversations', '/api/progress']);

function conversationDetail(id) {
  const key = keyById[id];
  return key && Object.hasOwn(details, key) ? details[key] : null;
}

/**
 * Trả phản hồi cố định theo kịch bản.
 * `login` chỉ đổi `/api/auth/me` thành 401 để quét màn đăng nhập.
 * `error` làm các endpoint dữ liệu màn hình trả 500; health và phiên vẫn hoạt động.
 * `uploading` trả `null` cho request tải bản ghi: không phản hồi để giữ trạng thái đang tải.
 */
export function resolveFixture(method, rawUrl, scenario = 'default', body = null) {
  const url = new URL(rawUrl, 'http://fixture.local');
  const pathname = url.pathname;
  const verb = method.toUpperCase();

  if (pathname === '/api/health') return json(200, { status: 'ok' });
  // Ba trạng thái xác thực đều chưa đăng nhập: đăng nhập, đăng ký và nhập mã.
  const signedOut = ['login', 'register', 'verify', 'password'].includes(scenario);
  if (pathname === '/api/auth/me') {
    return signedOut ? json(401, { error: 'unauthenticated' }) : json(200, session);
  }

  // Đăng ký công khai (CHAKRA-148) dùng phản hồi giả, không gửi email thật.
  if (verb === 'POST' && pathname === '/api/auth/register') {
    return json(202, { message: 'Nếu email có thể đăng ký, mã xác minh sẽ được gửi trong ít phút.' });
  }
  if (verb === 'POST' && pathname === '/api/auth/register/resend') {
    return json(202, { message: 'Nếu email có thể đăng ký, mã xác minh sẽ được gửi trong ít phút.' });
  }
  if (verb === 'POST' && pathname === '/api/auth/register/verify') {
    return json(200, { verificationToken: 'a'.repeat(64) });
  }
  if (verb === 'POST' && pathname === '/api/auth/register/complete') return json(200, session);

  if (pathname === '/api/reminders') {
    const email = scenario === 'reminder-no-email' ? null : 'ban_hoc@example.com';
    if (verb === 'GET') {
      return json(200, {
        enabled: scenario === 'reminder-enabled', hour: 19, timezone: 'Asia/Ho_Chi_Minh', email,
      });
    }
    if (verb === 'PATCH') {
      const input = body && typeof body === 'object' ? body : {};
      return json(200, {
        enabled: typeof input.enabled === 'boolean' ? input.enabled : false,
        hour: typeof input.hour === 'number' ? input.hour : 19,
        timezone: typeof input.timezone === 'string' ? input.timezone : 'Asia/Ho_Chi_Minh',
        email,
      });
    }
    return notFound();
  }

  const noteMatch = pathname.match(/^\/api\/conversations\/([^/]+)\/note$/);
  if (noteMatch) {
    if (verb === 'PUT') return json(200, fixtureNote);
    if (verb === 'DELETE') return { status: 204 };
    return notFound();
  }

  // Đổi mức CEFR trong buổi (CHAKRA-149): trả lại đúng mức client vừa chọn.
  const levelMatch = pathname.match(/^\/api\/conversations\/([^/]+)\/level$/);
  if (verb === 'PATCH' && levelMatch) {
    const key = keyById[levelMatch[1]];
    const requested = body && typeof body === 'object' && typeof body.level === 'string' ? body.level : 'A1';
    return json(200, { ...summaries[key], level: requested });
  }

  // Kịch bản đổi chủ đề (CHAKRA-133): tổng quát hóa bằng một chủ đề cố định, không đọc body.
  const topicMatch = pathname.match(/^\/api\/conversations\/([^/]+)\/topic$/);
  if (verb === 'PATCH' && topicMatch) {
    return json(200, { ...summaries.active, topic: 'travel-plans', topicTitle: 'Travel plans' });
  }

  if (scenario === 'error' && (errorPaths.has(pathname) || pathname.startsWith('/api/conversations/'))) {
    return serverError();
  }

  // Tạo buổi mới (CHAKRA-144): luôn trả cùng một buổi rỗng để đếm đúng số lần POST.
  if (verb === 'POST' && pathname === '/api/conversations') return json(201, summaries.created);

  const audioMatch = pathname.match(/^\/api\/conversations\/([^/]+)\/turns\/([^/]+)\/audio$/);
  if (verb === 'POST' && audioMatch) {
    // `null` = không gửi phản hồi, để trình duyệt giữ trạng thái "đang tải bản ghi".
    return scenario === 'uploading' ? null : notFound();
  }

  if (verb === 'GET' && pathname === '/api/topics/today') {
    return json(200, { date: FIXTURE_DATE, topicId: 'morning-routines' });
  }
  if (verb === 'GET' && pathname === '/api/progress') {
    return json(200, scenario === 'comeback' ? comebackProgress : progress);
  }
  if (verb === 'GET' && pathname === '/api/conversations') return listFixture(url, scenario);

  const detailMatch = pathname.match(/^\/api\/conversations\/([^/]+)$/);
  if (verb === 'GET' && detailMatch) {
    const detail = conversationDetail(detailMatch[1]);
    return detail ? json(200, detail) : notFound();
  }

  return notFound();
}
