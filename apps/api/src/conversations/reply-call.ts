import type { FastifyBaseLogger } from 'fastify';
import type { Llm } from './llm.js';
import { ProviderError } from './provider.js';

export type ReplyOutcome = { status: 'replied'; answer: string; used: number } | { status: 'failed'; used: number } | { status: 'unknown' };

// Gọi nhà cung cấp ngoài mọi giao dịch. Không bao giờ tự thử lại: lỗi không rõ kết quả → 'unknown'.
// Tách khỏi service để giữ phụ thuộc và xử lý lỗi của nhà cung cấp ở một chỗ.
export async function callProvider(
  llm: Pick<Llm, 'provider' | 'config'>, log: FastifyBaseLogger,
  messages: Parameters<Llm['provider']['reply']>[0], systemPrompt: string, reserved: number,
): Promise<ReplyOutcome> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const reply = await Promise.race([
      llm.provider.reply(messages, controller.signal, systemPrompt),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => { controller.abort(); reject(new Error('Hết thời gian chờ nhà cung cấp.')); }, llm.config.timeoutMs);
      }),
    ]);
    const answer = reply.text.trim();
    const used = reply.tokens !== undefined && Number.isInteger(reply.tokens) && reply.tokens >= 0 ? reply.tokens : reserved;
    if (answer.length < 1 || answer.length > 2000) {
      log.warn({ llm: { reason: 'invalid' } }, 'Nhà cung cấp AI không trả kết quả dùng được.');
      return { status: 'failed', used };
    }
    return { status: 'replied', answer, used };
  } catch (error) {
    if (error instanceof ProviderError) {
      log.warn({ llm: { reason: error.kind, status: error.status } }, 'Nhà cung cấp AI không trả kết quả dùng được.');
      return { status: 'failed', used: error.kind === 'rejected' ? 0 : reserved };
    }
    // Chỉ ghi loại lỗi, không ghi thông điệp: có thể chứa dữ liệu từ nhà cung cấp.
    log.warn({ llm: { reason: controller.signal.aborted ? 'timeout' : 'error' } }, 'Không rõ nhà cung cấp AI đã xử lý lượt chưa.');
    return { status: 'unknown' };
  } finally {
    clearTimeout(timer);
  }
}
