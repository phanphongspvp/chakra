import { feedbackContentSchema, type FeedbackContent } from '@companion/shared';
import { estimateTokens, type HistoryTurn, type TopicContext } from './context.js';
import type { ChatMessage } from './provider.js';

export const FEEDBACK_SYSTEM_PROMPT = [
  'You are an English writing coach for a Vietnamese learner at CEFR level A1-A2.',
  'Read the learner turns and choose exactly one most useful correction.',
  'Correct only the learner, not the assistant. Do not list multiple errors.',
  'Return only a JSON object with exactly these keys: priority, explanation, example.',
  'priority: a short Vietnamese phrase naming the issue (at most 200 characters).',
  'explanation: one or two short Vietnamese sentences (at most 600 characters).',
  'example: one corrected English sentence (at most 300 characters).',
  'Do not score, do not mention CEFR levels, and do not comment on pronunciation.',
  'If the learner made no clear mistake, choose one small improvement.',
].join(' ');

export type FeedbackContext = { messages: ChatMessage[]; systemPrompt: string; inputTokens: number };

function topicLine(topic: TopicContext | undefined) {
  if (!topic) return 'No topic was selected.';
  return `Topic: "${topic.title.trim().slice(0, 80)}". ${topic.description.trim().slice(0, 160)}`;
}

// Chỉ lấy các lượt đã có câu trả lời, mới nhất trước, dừng khi hết ngân sách đầu vào.
// Không cắt giữa một cặp hỏi-đáp để giữ ngữ cảnh dễ hiểu cho mô hình.
export function buildFeedbackContext(
  turns: HistoryTurn[],
  limits: { maxInputTokens: number; contextTurns: number },
  topic?: TopicContext,
): FeedbackContext {
  const systemPrompt = `${FEEDBACK_SYSTEM_PROMPT}\n${topicLine(topic)}`;
  let budget = limits.maxInputTokens - estimateTokens(systemPrompt);
  const blocks: string[] = [];
  const recent = turns.slice(Math.max(0, turns.length - limits.contextTurns));
  for (const turn of recent.slice().reverse()) {
    const block = `Learner: ${turn.input}\nAssistant: ${turn.answer}`;
    const cost = estimateTokens(block);
    if (cost > budget) break;
    budget -= cost;
    blocks.unshift(block);
  }
  const userContent = ['Review this practice session.', ...blocks].join('\n\n');
  const messages: ChatMessage[] = [{ role: 'user', content: userContent }];
  return { messages, systemPrompt, inputTokens: estimateTokens(systemPrompt) + estimateTokens(userContent) };
}

// Nhà cung cấp có thể bọc JSON trong code fence; chỉ nhận đúng một object và kiểm tra giới hạn bằng schema dùng chung.
export function parseFeedback(text: string): FeedbackContent | undefined {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start < 0 || end <= start) return undefined;
  try {
    return feedbackContentSchema.parse(JSON.parse(trimmed.slice(start, end + 1)));
  } catch {
    return undefined;
  }
}
