import type { FastifyBaseLogger } from 'fastify';
import type { Prisma, PrismaClient } from '@prisma/client';
import { translationResponseSchema } from '@companion/shared';
import { estimateTokens } from './context.js';
import { ConversationError } from './errors.js';
import type { LlmConfig } from './llm.js';
import { ProviderError, TRANSLATION_SYSTEM_PROMPT, type ConversationProvider } from './provider.js';
import { markTranslation, reserveTranslation, translationRow, type TranslationResult } from './translation-usage.js';
import { reserveUsage } from './usage.js';

const TX_OPTIONS = { timeout: 5000, maxWait: 5000 } as const;

// Chọn và gắn bản dịch đã lưu vào lượt khi đọc chi tiết buổi; nơi gọi không cần biết trạng thái nội bộ.
export const turnTranslationSelect = { translation: { select: { status: true, text: true } } } as const;
export const translatedTurn = (turn: { turnId: string; input: string; status: string; answer: string | null;
  translation: { status: string; text: string | null } | null }) => ({
  turnId: turn.turnId, input: turn.input, status: turn.status, answer: turn.answer,
  translation: turn.translation?.status === 'done' ? turn.translation.text : null,
});
// Khớp giới hạn `translation` của hợp đồng dùng chung; dài hơn thì coi là phản hồi không dùng được.
const MAX_TRANSLATION_CHARS = 3000;

type Outcome =
  | { status: 'done'; text: string; used: number }
  | { status: 'failed'; used: 0 }
  | { status: 'unknown'; reason: 'timeout' | 'invalid' | 'error'; used: number };

type Prepared =
  | { translation: string }
  | { unknown: { reason: 'timeout' | 'invalid' | 'error' } }
  | { answer: string; reserved: number; usageId: string };

// Bản dịch câu AI (CHAKRA-119): chỉ gọi khi người học bấm Dịch, lưu theo đúng lượt và dùng chung
// hạn mức LLM. Tách khỏi service.ts để hội thoại không phải sửa khi thay đổi luồng dịch.
export function conversationTranslationService(
  database: PrismaClient,
  log: FastifyBaseLogger,
  deps: { provider: ConversationProvider; config: LlmConfig },
) {
  const { provider, config } = deps;

  // Giữ chỗ quá lâu nghĩa là tiến trình đã dừng giữa chừng: cho bấm Dịch lại thay vì khóa lượt vĩnh viễn.
  const staleBefore = () => new Date(Date.now() - Math.max(2 * config.timeoutMs, 60_000));

  function view(turnId: string, result: TranslationResult) {
    if (result.status === 'done') {
      return translationResponseSchema.parse({ turnId, status: 'done', translation: result.text, retryable: false });
    }
    if (result.status === 'failed') {
      return translationResponseSchema.parse({ turnId, status: 'failed', reason: result.reason, translation: null, retryable: true });
    }
    return translationResponseSchema.parse({ turnId, status: 'unknown', reason: result.reason, translation: null, retryable: false });
  }

  // Kết quả gọi nhà cung cấp → hàng lưu bền; chỉ bị từ chối rõ ràng mới đánh dấu thử lại được.
  function storedResult(outcome: Outcome): TranslationResult {
    if (outcome.status === 'done') return { status: 'done', text: outcome.text };
    if (outcome.status === 'failed') return { status: 'failed', reason: 'provider' };
    return { status: 'unknown', reason: outcome.reason };
  }

  // Gọi nhà cung cấp ngoài giao dịch. Chỉ rejected chắc chắn chưa xử lý mới cho thử lại;
  // timeout/lỗi mạng/phản hồi không dùng được là "unknown" và không tự gọi lại.
  async function callProvider(text: string, reserved: number): Promise<Outcome> {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const reply = await Promise.race([
        provider.translate(text, controller.signal),
        new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => { controller.abort(); reject(new Error('Hết thời gian chờ nhà cung cấp.')); }, config.timeoutMs);
        }),
      ]);
      const translation = reply.text.trim();
      const used = reply.tokens !== undefined && Number.isInteger(reply.tokens) && reply.tokens >= 0 ? reply.tokens : reserved;
      if (translation.length < 1 || translation.length > MAX_TRANSLATION_CHARS) {
        log.warn({ llm: { reason: 'invalid' } }, 'Nhà cung cấp AI không trả bản dịch dùng được.');
        return { status: 'unknown', reason: 'invalid', used };
      }
      return { status: 'done', text: translation, used };
    } catch (error) {
      if (error instanceof ProviderError) {
        log.warn({ llm: { reason: error.kind, status: error.status } }, 'Nhà cung cấp AI không trả bản dịch dùng được.');
        return error.kind === 'rejected'
          ? { status: 'failed', used: 0 }
          : { status: 'unknown', reason: 'invalid', used: reserved };
      }
      // Chỉ ghi loại lỗi, không ghi thông điệp: có thể chứa dữ liệu từ nhà cung cấp.
      log.warn({ llm: { reason: controller.signal.aborted ? 'timeout' : 'error' } }, 'Không rõ nhà cung cấp AI đã xử lý bản dịch chưa.');
      return { status: 'unknown', reason: controller.signal.aborted ? 'timeout' : 'error', used: reserved };
    } finally {
      clearTimeout(timer);
    }
  }

  // Trạng thái đã lưu quyết định luôn kết quả: đã có bản dịch thì trả lại, chưa xác định thì không gọi lại,
  // đang dịch thì chờ. Trả undefined khi cần gọi nhà cung cấp (chưa có, đã thất bại an toàn hoặc giữ chỗ cũ).
  function reuseExisting(existing: Awaited<ReturnType<typeof translationRow>>): Prepared | undefined {
    if (existing?.status === 'done' && existing.text) return { translation: existing.text };
    if (existing?.status === 'unknown' && existing.reason) {
      return { unknown: { reason: existing.reason as 'timeout' | 'invalid' | 'error' } };
    }
    if (existing?.status === 'reserved' && existing.reservedAt.getTime() > staleBefore().getTime()) {
      throw new ConversationError(409, 'Đang dịch lượt này. Hãy chờ một chút rồi bấm Dịch lại.');
    }
    return undefined;
  }

  // Kiểm tra chủ sở hữu, trả bản đã lưu hoặc giữ chỗ trong một giao dịch ngắn.
  async function prepare(
    tx: Prisma.TransactionClient,
    userId: string,
    sessionId: string,
    turnId: string,
    signal: AbortSignal | undefined,
  ): Promise<Prepared> {
    const turn = await tx.conversationTurn.findFirst({
      where: { sessionId, turnId, conversation: { userId } },
      select: { status: true, answer: true },
    });
    if (!turn) throw new ConversationError(404);
    if (turn.status !== 'replied' || !turn.answer) throw new ConversationError(409, 'Lượt này chưa có câu trả lời để dịch.');

    const existing = reuseExisting(await translationRow(tx, sessionId, turnId));
    if (existing) return existing;
    // Trình duyệt đã đóng kết nối trước khi giữ chỗ: không phát sinh phí.
    if (signal?.aborted) throw new ConversationError(503, 'Yêu cầu đã bị hủy. Hãy bấm Dịch lại.');

    const reserved = estimateTokens(TRANSLATION_SYSTEM_PROMPT) + estimateTokens(turn.answer) + config.translationMaxOutputTokens;
    const usageId = await reserveUsage(tx, { userId, sessionId, turnId }, reserved, config);
    if (!usageId) throw new ConversationError(429, 'Đã hết hạn mức sử dụng AI. Hãy thử lại sau.');
    const claimed = await reserveTranslation(tx, { userId, sessionId, turnId }, staleBefore());
    if (!claimed) {
      // Yêu cầu khác vừa giữ chỗ: trả lại suất token đã giữ để không tính hai lần.
      await tx.llmUsage.updateMany({ where: { id: BigInt(usageId) }, data: { usedTokens: 0 } });
      throw new ConversationError(409, 'Đang dịch lượt này. Hãy chờ một chút rồi bấm Dịch lại.');
    }
    return { answer: turn.answer, reserved, usageId };
  }

  async function save(sessionId: string, turnId: string, usageId: string, outcome: Outcome) {
    await database.$transaction(async (tx) => {
      await tx.llmUsage.updateMany({
        where: { id: BigInt(usageId) },
        data: { usedTokens: outcome.status === 'failed' ? 0 : outcome.used },
      });
      await markTranslation(tx, sessionId, turnId, storedResult(outcome));
    }, TX_OPTIONS);
  }

  async function translation(userId: string, sessionId: string, turnId: string, signal?: AbortSignal) {
    const prepared = await database.$transaction((tx) => prepare(tx, userId, sessionId, turnId, signal), TX_OPTIONS);
    if ('translation' in prepared) return view(turnId, { status: 'done', text: prepared.translation });
    if ('unknown' in prepared) return view(turnId, { status: 'unknown', reason: prepared.unknown.reason });

    const outcome = await callProvider(prepared.answer, prepared.reserved);
    // Nếu bước này lỗi, giữ chỗ vẫn chưa chốt nên lần bấm sau sẽ thấy "đang dịch" thay vì gọi lần hai.
    await save(sessionId, turnId, prepared.usageId, outcome);
    if (outcome.status === 'done') return view(turnId, { status: 'done', text: outcome.text });
    if (outcome.status === 'failed') return view(turnId, { status: 'failed', reason: 'provider' });
    return view(turnId, { status: 'unknown', reason: outcome.reason });
  }

  return { translation };
}
