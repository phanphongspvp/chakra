import { conversationListSchema, conversationSchema, conversationSummarySchema, turnSchema, type SendTurn } from '@companion/shared';

export class ConversationRequestError extends Error {
  constructor(public status: number) { super('Không thể kết nối buổi hội thoại.'); }
}

// Lượt gửi chờ lâu hơn timeout 15 giây của backend để không bỏ ngang khi AI trả lời chậm.
async function request(path: string, signal: AbortSignal, body?: object, timeoutMs = 7000) {
  const response = await fetch(`/api/conversations${path}`, {
    credentials: 'same-origin', cache: 'no-store',
    signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]),
    ...(body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
  });
  if (!response.ok) throw new ConversationRequestError(response.status);
  return response.json();
}

export const listConversations = async (signal: AbortSignal) => conversationListSchema.parse(await request('', signal));
export const createConversation = async (signal: AbortSignal) => conversationSummarySchema.parse(await request('', signal, {}));
export const readConversation = async (id: string, signal: AbortSignal) => conversationSchema.parse(await request(`/${id}`, signal));
export const sendConversationTurn = async (id: string, body: SendTurn, signal: AbortSignal) => turnSchema.parse(await request(`/${id}/turns`, signal, body, 20000));
