import {
  conversationEndResponseSchema, conversationListSchema, conversationSchema, conversationSummarySchema,
  dailyTopicResponseSchema, turnSchema, type SendTurn,
} from '@companion/shared';
import { apiUrl } from './api';

export class ConversationRequestError extends Error {
  constructor(public status: number) { super('Không thể kết nối buổi hội thoại.'); }
}

// Lượt gửi chờ lâu hơn timeout 15 giây của backend để không bỏ ngang khi AI trả lời chậm.
async function request(path: string, signal: AbortSignal, body?: object, timeoutMs = 7000) {
  const response = await fetch(apiUrl(`/conversations${path}`), {
    credentials: 'include', cache: 'no-store',
    signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]),
    ...(body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
  });
  if (!response.ok) throw new ConversationRequestError(response.status);
  return response.json();
}

export const listConversations = async (signal: AbortSignal) => conversationListSchema.parse(await request('', signal));
export const createConversation = async (signal: AbortSignal, topicId: string) => conversationSummarySchema.parse(await request('', signal, { topicId }));
export const readConversation = async (id: string, signal: AbortSignal) => conversationSchema.parse(await request(`/${id}`, signal));
export const sendConversationTurn = async (id: string, body: SendTurn, signal: AbortSignal) => turnSchema.parse(await request(`/${id}/turns`, signal, body, 20000));

// Kết thúc buổi có thể gọi lại an toàn; backend chỉ gọi LLM khi chưa có góp ý.
// Chờ cả khóa buổi (tối đa 20 giây) và LLM (tối đa 15 giây).
export const endConversation = async (id: string, signal: AbortSignal) => conversationEndResponseSchema.parse(await request(`/${id}/end`, signal, {}, 40000));

// Chỉ dùng khi góp ý thất bại an toàn (quota/provider); unknown sẽ bị backend từ chối.
export const retryConversationFeedback = async (id: string, signal: AbortSignal) => conversationEndResponseSchema.parse(await request(`/${id}/feedback/retry`, signal, {}, 40000));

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
  return turnSchema.parse(await response.json());
}

// Chỉ đọc câu trả lời đã lưu qua backend; trình duyệt không bao giờ gọi nhà cung cấp TTS.
// Backend có thể tái sử dụng file âm thanh còn hạn nên gọi lại không tốn thêm hạn mức.
export async function speakConversationTurn(id: string, turnId: string, signal: AbortSignal) {
  const response = await fetch(apiUrl(`/conversations/${id}/turns/${turnId}/speech`), {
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
