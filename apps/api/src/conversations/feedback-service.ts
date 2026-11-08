import { randomUUID } from 'node:crypto';
import type { FastifyBaseLogger } from 'fastify';
import type { Prisma, PrismaClient } from '@prisma/client';
import { conversationEndResponseSchema, conversationFeedbackSchema, topicById, type FeedbackContent } from '@companion/shared';
import { acquireSessionLock, releaseSessionLock } from '../db/session-locks.js';
import { ConversationError } from './errors.js';
import { buildFeedbackContext, parseFeedback } from './feedback.js';
import type { LlmConfig } from './llm.js';
import { ProviderError, type ChatMessage, type ConversationProvider } from './provider.js';
import { reserveUsage } from './usage.js';

const TX_OPTIONS = { timeout: 5000, maxWait: 5000 } as const;

export type FeedbackRow = { status: string; reason: string | null; priority: string | null; explanation: string | null; example: string | null };
export const feedbackSelect = { status: true, reason: true, priority: true, explanation: true, example: true } as const;
const retryableFeedback = (row: FeedbackRow) => row.status === 'failed' && (row.reason === 'quota' || row.reason === 'provider');
export function feedbackView(row: FeedbackRow) {
  return conversationFeedbackSchema.parse({
    status: row.status,
    reason: row.reason,
    retryable: retryableFeedback(row),
    priority: row.priority,
    explanation: row.explanation,
    example: row.example,
  });
}

type FeedbackOutcome =
  | { status: 'done'; content: FeedbackContent; used: number }
  | { status: 'failed'; reason: 'provider'; used: 0 }
  | { status: 'unknown'; reason: 'timeout' | 'invalid' | 'error'; used?: number };

type FeedbackCall = { messages: ChatMessage[]; systemPrompt: string; reserved: number; usageId: string };
type EndPrepared = { id: string; endedAt: Date; feedback: FeedbackRow; call?: FeedbackCall };

type WithSlot = <T>(work: () => Promise<T>) => Promise<T>;

// Tách khỏi service.ts để giữ mỗi file dưới giới hạn dòng; dùng chung provider, hạn mức và khóa buổi.
export function conversationFeedbackService(
  database: PrismaClient,
  log: FastifyBaseLogger,
  deps: { provider: ConversationProvider; config: LlmConfig },
  withSlot: WithSlot,
) {
  const { provider, config } = deps;

  const response = (id: string, endedAt: Date, feedback: FeedbackRow) => conversationEndResponseSchema.parse({
    id, endedAt: endedAt.toISOString(), feedback: feedbackView(feedback),
  });

  async function recentRepliedTurns(tx: Prisma.TransactionClient, sessionId: string) {
    const rows = await tx.conversationTurn.findMany({
      where: { sessionId, status: 'replied' },
      orderBy: { position: 'desc' },
      take: config.contextTurns,
      select: { input: true, answer: true },
    });
    return rows.reverse().flatMap((row) => row.answer === null ? [] : [{ input: row.input, answer: row.answer }]);
  }

  // Gọi nhà cung cấp ngoài giao dịch. Chỉ rejected chắc chắn chưa xử lý mới được thử lại;
  // timeout/lỗi mạng hoặc JSON không dùng được là "unknown" và không tự gọi lại.
  async function callProvider(messages: ChatMessage[], systemPrompt: string, reserved: number): Promise<FeedbackOutcome> {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const reply = await Promise.race([
        provider.reply(messages, controller.signal, systemPrompt),
        new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => { controller.abort(); reject(new Error('Hết thời gian chờ nhà cung cấp.')); }, config.timeoutMs);
        }),
      ]);
      const used = reply.tokens !== undefined && Number.isInteger(reply.tokens) && reply.tokens >= 0 ? reply.tokens : reserved;
      const content = parseFeedback(reply.text);
      if (!content) {
        log.warn({ llm: { reason: 'invalid' } }, 'Nhà cung cấp AI không trả góp ý dùng được.');
        return { status: 'unknown', reason: 'invalid', used };
      }
      return { status: 'done', content, used };
    } catch (error) {
      if (error instanceof ProviderError) {
        log.warn({ llm: { reason: error.kind, status: error.status } }, 'Nhà cung cấp AI không trả góp ý dùng được.');
        return error.kind === 'rejected'
          ? { status: 'failed', reason: 'provider', used: 0 }
          : { status: 'unknown', reason: 'invalid', used: reserved };
      }
      log.warn({ llm: { reason: controller.signal.aborted ? 'timeout' : 'error' } }, 'Không rõ nhà cung cấp AI đã xử lý góp ý chưa.');
      return { status: 'unknown', reason: controller.signal.aborted ? 'timeout' : 'error' };
    } finally {
      clearTimeout(timer);
    }
  }

  async function saveFeedback(sessionId: string, call: FeedbackCall, outcome: FeedbackOutcome) {
    return database.$transaction(async (tx) => {
      if (outcome.status === 'done') {
        await tx.llmUsage.updateMany({ where: { id: BigInt(call.usageId) }, data: { usedTokens: outcome.used } });
        return tx.conversationFeedback.update({
          where: { sessionId },
          data: { status: 'done', reason: null, ...outcome.content },
          select: feedbackSelect,
        });
      }
      if (outcome.status === 'failed') {
        await tx.llmUsage.updateMany({ where: { id: BigInt(call.usageId) }, data: { usedTokens: 0 } });
        return tx.conversationFeedback.update({
          where: { sessionId },
          data: { status: 'failed', reason: outcome.reason, priority: null, explanation: null, example: null },
          select: feedbackSelect,
        });
      }
      if (outcome.used !== undefined) {
        await tx.llmUsage.updateMany({ where: { id: BigInt(call.usageId) }, data: { usedTokens: outcome.used } });
      }
      return tx.conversationFeedback.update({
        where: { sessionId },
        data: { status: 'unknown', reason: outcome.reason, priority: null, explanation: null, example: null },
        select: feedbackSelect,
      });
    }, TX_OPTIONS);
  }

  async function runFeedback(prepared: EndPrepared) {
    if (!prepared.call) return response(prepared.id, prepared.endedAt, prepared.feedback);
    const outcome = await callProvider(prepared.call.messages, prepared.call.systemPrompt, prepared.call.reserved);
    const feedback = await saveFeedback(prepared.id, prepared.call, outcome);
    return response(prepared.id, prepared.endedAt, feedback);
  }

  // Chuẩn bị trong giao dịch ngắn: khóa buổi đã giữ ở ngoài nên chỉ một yêu cầu kết thúc chạy.
  async function prepareEnd(tx: Prisma.TransactionClient, userId: string, sessionId: string): Promise<EndPrepared> {
    const row = await tx.conversation.findFirst({
      where: { id: sessionId, userId },
      select: {
        id: true, endedAt: true, topic: true,
        feedback: { select: { ...feedbackSelect, updatedAt: true } },
      },
    });
    if (!row) throw new ConversationError(404);
    const endedAt = row.endedAt ?? new Date();
    if (!row.endedAt) await tx.conversation.update({ where: { id: sessionId }, data: { endedAt } });

    if (row.feedback) {
      // Tiến trình dừng giữa chừng để lại pending: chỉ đánh dấu unknown khi đã quá hạn chờ, không gọi lại.
      if (row.feedback.status === 'pending' && row.feedback.updatedAt.getTime() <= Date.now() - (config.timeoutMs + 10_000)) {
        const feedback = await tx.conversationFeedback.update({
          where: { sessionId }, data: { status: 'unknown', reason: 'timeout' }, select: feedbackSelect,
        });
        return { id: row.id, endedAt, feedback };
      }
      const feedback: FeedbackRow = {
        status: row.feedback.status,
        reason: row.feedback.reason,
        priority: row.feedback.priority,
        explanation: row.feedback.explanation,
        example: row.feedback.example,
      };
      return { id: row.id, endedAt, feedback };
    }

    const turns = await recentRepliedTurns(tx, sessionId);
    if (turns.length === 0) {
      const feedback = await tx.conversationFeedback.create({
        data: { sessionId, requestId: randomUUID(), status: 'failed', reason: 'empty' }, select: feedbackSelect,
      });
      return { id: row.id, endedAt, feedback };
    }

    const context = buildFeedbackContext(turns, config, topicById(row.topic));
    const reserved = context.inputTokens + config.maxOutputTokens;
    const requestId = randomUUID();
    const usageId = await reserveUsage(tx, { userId, sessionId, turnId: requestId }, reserved, config);
    if (!usageId) {
      const feedback = await tx.conversationFeedback.create({
        data: { sessionId, requestId, status: 'failed', reason: 'quota' }, select: feedbackSelect,
      });
      return { id: row.id, endedAt, feedback };
    }
    const feedback = await tx.conversationFeedback.create({
      data: { sessionId, requestId, status: 'pending' }, select: feedbackSelect,
    });
    return { id: row.id, endedAt, feedback, call: { ...context, reserved, usageId } };
  }

  async function endLocked(userId: string, sessionId: string) {
    const prepared = await database.$transaction((tx) => prepareEnd(tx, userId, sessionId), TX_OPTIONS);
    return runFeedback(prepared);
  }

  async function prepareRetry(tx: Prisma.TransactionClient, userId: string, sessionId: string): Promise<EndPrepared> {
    const row = await tx.conversation.findFirst({
      where: { id: sessionId, userId },
      select: {
        id: true, endedAt: true, topic: true,
        feedback: { select: { ...feedbackSelect, updatedAt: true } },
      },
    });
    if (!row) throw new ConversationError(404);
    if (!row.endedAt || !row.feedback) throw new ConversationError(409, 'Buổi này chưa kết thúc hoặc chưa có góp ý.');
    if (row.feedback.status === 'pending') throw new ConversationError(409, 'Góp ý đang được tạo. Hãy chờ một chút.');
    if (row.feedback.status === 'done') throw new ConversationError(409, 'Buổi này đã có góp ý.');
    if (row.feedback.status === 'unknown') {
      throw new ConversationError(409, 'Chưa rõ lần trước đã xử lý chưa. Để tránh tính phí hai lần, không tự thử lại.');
    }
    if (!retryableFeedback(row.feedback)) throw new ConversationError(409, 'Lần lỗi này không thể thử lại an toàn.');

    const turns = await recentRepliedTurns(tx, sessionId);
    if (turns.length === 0) {
      const feedback = await tx.conversationFeedback.update({
        where: { sessionId }, data: { status: 'failed', reason: 'empty' }, select: feedbackSelect,
      });
      return { id: row.id, endedAt: row.endedAt, feedback };
    }

    const context = buildFeedbackContext(turns, config, topicById(row.topic));
    const reserved = context.inputTokens + config.maxOutputTokens;
    const requestId = randomUUID();
    const usageId = await reserveUsage(tx, { userId, sessionId, turnId: requestId }, reserved, config);
    if (!usageId) {
      const feedback = await tx.conversationFeedback.update({
        where: { sessionId }, data: { status: 'failed', reason: 'quota', priority: null, explanation: null, example: null },
        select: feedbackSelect,
      });
      return { id: row.id, endedAt: row.endedAt, feedback };
    }
    const feedback = await tx.conversationFeedback.update({
      where: { sessionId },
      data: { requestId, status: 'pending', reason: null, priority: null, explanation: null, example: null },
      select: feedbackSelect,
    });
    return { id: row.id, endedAt: row.endedAt, feedback, call: { ...context, reserved, usageId } };
  }

  async function retryLocked(userId: string, sessionId: string) {
    const prepared = await database.$transaction((tx) => prepareRetry(tx, userId, sessionId), TX_OPTIONS);
    return runFeedback(prepared);
  }

  async function withSession<T>(sessionId: string, ttlMs: number, waitMs: number, work: () => Promise<T>) {
    let token: string | undefined;
    try {
      token = await acquireSessionLock(database, sessionId, { ttlMs, waitMs });
      return await work();
    } catch (error) {
      if (error instanceof ConversationError) throw error;
      throw new ConversationError(503);
    } finally {
      if (token) await releaseSessionLock(database, sessionId, token).catch(() => undefined);
    }
  }

  async function end(userId: string, sessionId: string) {
    return withSlot(() => withSession(
      sessionId, config.timeoutMs + 10_000, config.timeoutMs + 5_000, () => endLocked(userId, sessionId),
    ));
  }

  async function retryFeedback(userId: string, sessionId: string) {
    return withSlot(() => withSession(
      sessionId, config.timeoutMs + 10_000, config.timeoutMs + 5_000, () => retryLocked(userId, sessionId),
    ));
  }

  return { end, retryFeedback };
}
