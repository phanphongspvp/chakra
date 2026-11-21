import {
  conversationEndResponseSchema, conversationNoteSchema, conversationPageSchema, conversationSchema, conversationSummarySchema,
  dailyTopicResponseSchema, practiceProgressSchema, sendTurnResponseSchema, translationResponseSchema,
  type ConversationDifficulty, type ConversationDurationMinutes, type ConversationPage, type SendTurn,
} from '@companion/shared';
import { apiUrl } from './api';

export class ConversationRequestError extends Error {
  constructor(public status: number) { super('Không thể kết nối buổi hội thoại.'); }
}

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: object;
  timeoutMs?: number;
};

// Lượt gửi chờ lâu hơn timeout 15 giây của backend để không bỏ ngang khi AI trả lời chậm.
async function request(path: string, signal: AbortSignal, options: RequestOptions = {}) {
  const method = options.method ?? (options.body ? 'POST' : 'GET');
  const response = await fetch(apiUrl(`/conversations${path}`), {
    method, credentials: 'include', cache: 'no-store',
    signal: AbortSignal.any([signal, AbortSignal.timeout(options.timeoutMs ?? 7000)]),
    ...(options.body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(options.body) } : {}),
  });
  if (!response.ok) throw new ConversationRequestError(response.status);
  if (response.status === 204) return undefined;
  return response.json();
}

type ListOptions = { limit?: number; cursor?: string | null };

// Lịch sử có phân trang: trang đầu không truyền con trỏ, các trang sau dùng nextCursor.
export async function listConversations(signal: AbortSignal, options: ListOptions = {}): Promise<ConversationPage> {
  const params = new URLSearchParams();
  if (options.limit !== undefined) params.set('limit', String(options.limit));
  if (options.cursor) params.set('cursor', options.cursor);
  const query = params.toString() ? `?${params.toString()}` : '';
  return conversationPageSchema.parse(await request(query, signal));
}
export const createConversation = async (signal: AbortSignal, topicId: string, durationMinutes: ConversationDurationMinutes) =>
  conversationSummarySchema.parse(await request('', signal, { body: { topicId, durationMinutes } }));
export const readConversation = async (id: string, signal: AbortSignal) => conversationSchema.parse(await request(`/${id}`, signal));

// Đổi độ khó của buổi đang mở; chỉ áp dụng cho lượt AI kế tiếp, không sửa lượt đã trả lời.
export const setConversationDifficulty = async (id: string, difficulty: ConversationDifficulty, signal: AbortSignal) =>
  conversationSummarySchema.parse(await request(`/${id}/difficulty`, signal, { method: 'PATCH', body: { difficulty } }));

// Đổi chủ đề của buổi đang mở; câu trả lời và ghi chú đã lưu giữ nguyên, chỉ lượt AI kế tiếp dùng chủ đề mới.
export const setConversationTopic = async (id: string, topicId: string, signal: AbortSignal) =>
  conversationSummarySchema.parse(await request(`/${id}/topic`, signal, { method: 'PATCH', body: { topicId } }));
export const sendConversationTurn = async (id: string, body: SendTurn, signal: AbortSignal) => sendTurnResponseSchema.parse(await request(`/${id}/turns`, signal, { body, timeoutMs: 20000 }));

// Ghi chú học tập: PUT tạo mới hoặc cập nhật, DELETE xóa nhưng giữ buổi.
export const saveConversationNote = async (id: string, content: string, signal: AbortSignal) => conversationNoteSchema.parse(await request(`/${id}/note`, signal, { method: 'PUT', body: { content } }));
export async function deleteConversationNote(id: string, signal: AbortSignal) {
  await request(`/${id}/note`, signal, { method: 'DELETE', body: {} });
}

// Kết thúc buổi có thể gọi lại an toàn; backend chỉ gọi LLM khi chưa có góp ý.
// Chờ cả khóa buổi (tối đa 20 giây) và LLM (tối đa 15 giây).
export const endConversation = async (id: string, signal: AbortSignal) => conversationEndResponseSchema.parse(await request(`/${id}/end`, signal, { body: {}, timeoutMs: 40000 }));

// Chỉ dùng khi góp ý thất bại an toàn (quota/provider); unknown sẽ bị backend từ chối.
export const retryConversationFeedback = async (id: string, signal: AbortSignal) => conversationEndResponseSchema.parse(await request(`/${id}/feedback/retry`, signal, { body: {}, timeoutMs: 40000 }));

// Chỉ gọi khi người dùng bấm Dịch; backend trả bản dịch đã lưu nếu có, nên bấm lại không gọi LLM.
// Chờ LLM tối đa 15 giây ở backend.
export const translateConversationTurn = async (id: string, turnId: string, signal: AbortSignal) =>
  translationResponseSchema.parse(await request(`/${id}/turns/${turnId}/translation`, signal, { body: {}, timeoutMs: 30000 }));

// Khung tiến bộ tối giản; lỗi tải không chặn phần còn lại của Lịch sử.
export async function fetchProgress(signal: AbortSignal) {
  const response = await fetch(apiUrl('/progress'), {
    credentials: 'include', cache: 'no-store',
    signal: AbortSignal.any([signal, AbortSignal.timeout(7000)]),
  });
  if (!response.ok) throw new ConversationRequestError(response.status);
  return practiceProgressSchema.parse(await response.json());
}

// Chủ đề gợi ý hôm nay do backend chọn ổn định theo ngày và người dùng; trình duyệt không tự chọn.
export async function fetchTodayTopic(signal: AbortSignal) {
  const response = await fetch(apiUrl('/topics/today'), {
    credentials: 'include', cache: 'no-store',
    signal: AbortSignal.any([signal, AbortSignal.timeout(7000)]),
  });
  if (!response.ok) throw new ConversationRequestError(response.status);
  return dailyTopicResponseSchema.parse(await response.json());
}

// Chờ cả STT (tối đa 20 giây) và LLM (tối đa 15 giây) ở backend.
export async function sendConversationAudio(id: string, turnId: string, audio: Blob, seconds: number, signal: AbortSignal) {
  const response = await fetch(apiUrl(`/conversations/${id}/turns/${turnId}/audio`), {
    method: 'POST', credentials: 'include', cache: 'no-store',
    headers: { 'Content-Type': audio.type || 'audio/webm', 'X-Audio-Seconds': String(seconds) },
    body: audio,
    signal: AbortSignal.any([signal, AbortSignal.timeout(40000)]),
  });
  if (!response.ok) throw new ConversationRequestError(response.status);
  return sendTurnResponseSchema.parse(await response.json());
}

// Chỉ đọc câu trả lời đã lưu qua backend; trình duyệt không bao giờ gọi nhà cung cấp TTS.
// Backend có thể tái sử dụng file âm thanh còn hạn nên gọi lại không tốn thêm hạn mức.
export function speakConversationTurn(id: string, turnId: string, signal: AbortSignal) {
  return fetchSpeech(`/conversations/${id}/turns/${turnId}/speech`, signal);
}

// Câu ví dụ của nhận xét cuối buổi: backend tự đọc `example` đã lưu, trình duyệt không gửi văn bản (ADR-011).
export function speakFeedbackExample(id: string, signal: AbortSignal) {
  return fetchSpeech(`/conversations/${id}/feedback/speech`, signal);
}

async function fetchSpeech(path: string, signal: AbortSignal) {
  const response = await fetch(apiUrl(path), {
    method: 'POST', credentials: 'include', cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
    // TTS tối đa 20 giây ở backend; chờ thêm để không bỏ ngang khi mạng chậm.
    signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]),
  });
  if (!response.ok) throw new ConversationRequestError(response.status);
  const audio = await response.blob();
  if (audio.size === 0 || (audio.type !== '' && audio.type !== 'audio/wav')) throw new ConversationRequestError(502);
  return audio;
}
