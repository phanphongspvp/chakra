import type { FastifyBaseLogger } from 'fastify';
import type { Prisma, PrismaClient } from '@prisma/client';
import {
  conversationListItemSchema, conversationPageSchema, conversationSchema, conversationSummarySchema,
  dailyTopicResponseSchema, defaultConversationDurationMinutes, topicById, dailyTopicId, turnSchema, type SendTurn,
} from '@companion/shared';
import { acquireSessionLock, releaseSessionLock } from '../db/session-locks.js';
import { buildContext } from './context.js';
import { ConversationError } from './errors.js';
import { conversationFeedbackService, feedbackSelect, feedbackView } from './feedback-service.js';
import { createLlm, type Llm } from './llm.js';
import { conversationNoteService, noteSelect, noteView } from './note-service.js';
import { conversationProgressService } from './progress-service.js';
import { conversationTranslationService, translatedTurn, turnTranslationSelect } from './translation-service.js';
import { ProviderError } from './provider.js';
import { reserveUsage } from './usage.js';
import { hasAudioSignature } from '../stt/audio.js';
import { createStt, type Stt } from '../stt/stt.js';
import { SttError, type AudioMimeType } from '../stt/provider.js';
import { markSttUsage, reserveSttUsage, sttUsageStatus } from '../stt/usage.js';
import { createTts, type Tts } from '../tts/tts.js';
import { TtsError } from '../tts/provider.js';
import {
  expireFeedbackSpeechUsage, expireTtsUsage, feedbackSpeechUsageRow, markFeedbackSpeechUsage, markTtsUsage,
  reserveFeedbackSpeechUsage, reserveTtsUsage, ttsUsageRow, type TtsUsageRow,
} from '../tts/usage.js';

export { ConversationError } from './errors.js';

type TurnRow = { turnId: string; input: string; status: string; answer: string | null };
const toTurn = (row: TurnRow) => turnSchema.parse({ turnId: row.turnId, input: row.input, status: row.status, answer: row.answer });

type SummaryRow = { id: string; createdAt: Date; topic: string | null; topicTitle: string | null; endedAt: Date | null; durationMinutes: number | null };
const toSummary = (row: SummaryRow) => conversationSummarySchema.parse({
  id: row.id, createdAt: row.createdAt.toISOString(), topic: row.topic, topicTitle: row.topicTitle,
  endedAt: row.endedAt?.toISOString() ?? null,
  // Buổi cũ trước CHAKRA-118 lưu NULL; đọc thành 5 phút thay vì sửa dữ liệu lịch sử.
  durationMinutes: row.durationMinutes ?? defaultConversationDurationMinutes,
});

type ListRow = SummaryRow & { _count: { turns: number }; feedback: { status: string } | null };
const toListItem = (row: ListRow) => conversationListItemSchema.parse({
  ...toSummary(row),
  turnCount: row._count.turns,
  feedbackStatus: row.feedback?.status ?? null,
});

type Outcome = { status: 'replied'; answer: string; used: number } | { status: 'failed'; used: number } | { status: 'unknown' };

class SttTimeout extends Error {}
class TtsTimeout extends Error {}

const TX_OPTIONS = { timeout: 5000, maxWait: 5000 } as const;

// Câu trả lời dài bất thường chỉ đọc phần đầu, cắt ở ranh giới từ để không tốn phí và không cắt giữa từ.
export function speechText(answer: string, maxChars: number) {
  const text = answer.trim();
  if (text.length <= maxChars) return text;
  const cut = text.slice(0, maxChars);
  const boundary = cut.search(/\s+\S*$/);
  return (boundary > 0 ? cut.slice(0, boundary) : cut).trim();
}

// Chỉ dùng lại file còn hạn: file đã bị dọn hoặc hết hạn thì phải tạo lại.
function reusableSpeechFile(usage: TtsUsageRow | undefined) {
  if (usage?.status === 'done' && usage.fileName && usage.expiresAt && usage.expiresAt.getTime() > Date.now()) {
    return usage.fileName;
  }
  return undefined;
}

// Giữ chỗ còn mới thì chờ; kết quả chưa xác định thì không gọi lại để tránh tính phí hai lần.
function assertSpeechUsageIdle(usage: TtsUsageRow | undefined, staleBefore: Date) {
  if (usage?.status === 'reserved' && usage.reservedAt.getTime() > staleBefore.getTime()) {
    throw new ConversationError(409, 'Đang tạo giọng nói cho lượt này. Hãy chờ một chút rồi bấm Phát lại.');
  }
  if (usage?.status === 'unknown') {
    throw new ConversationError(502, 'Chưa rõ nhà cung cấp đã tạo âm thanh cho lượt này chưa. Để tránh phí hai lần, hãy đọc câu trả lời bằng văn bản.');
  }
}

// Giữ chỗ thất bại: lượt khác vừa giữ chỗ/kết thúc trong lúc chờ khóa, hoặc đã hết hạn mức.
function throwSpeechReserveFailure(current: TtsUsageRow | undefined): never {
  if (current?.status === 'reserved' || current?.status === 'done') {
    throw new ConversationError(409, 'Đang tạo giọng nói cho lượt này. Hãy chờ một chút rồi bấm Phát lại.');
  }
  if (current?.status === 'unknown') {
    throw new ConversationError(502, 'Chưa rõ nhà cung cấp đã tạo âm thanh cho lượt này chưa. Để tránh phí hai lần, hãy đọc câu trả lời bằng văn bản.');
  }
  throw new ConversationError(429, 'Đã hết hạn mức tạo giọng nói. Hãy đọc câu trả lời bằng văn bản và thử lại sau.');
}

// Giới hạn số lượt đang xử lý để luôn chừa kết nối database cho đăng nhập/đọc.
const MAX_ACTIVE_SENDS = 3;

const upsertTurn = (tx: Prisma.TransactionClient, sessionId: string, turn: { turnId: string; input: string; status: string; answer: string | null }) =>
  tx.conversationTurn.upsert({
    where: { sessionId_turnId: { sessionId, turnId: turn.turnId } },
    create: { sessionId, turnId: turn.turnId, input: turn.input, status: turn.status, answer: turn.answer },
    update: { status: turn.status, answer: turn.answer },
  });

export type ConversationDeps = { llm?: Llm; stt?: Stt; tts?: Tts };

// Gom phụ thuộc nhà cung cấp vào một đối tượng: thêm lớp mới không phải sửa danh sách tham số ở mọi nơi gọi.
export function conversationService(database: PrismaClient, log: FastifyBaseLogger, deps: ConversationDeps = {}) {
  const llm = deps.llm ?? createLlm({});
  const stt = deps.stt ?? createStt({});
  const tts = deps.tts ?? createTts({});
  const { provider, config } = llm;
  const allowedBytes = stt.config.maxBytes;
  let activeSends = 0;
  const waitingSends: (() => void)[] = [];
  const feedback = conversationFeedbackService(database, log, { provider, config }, withSlot);
  const notes = conversationNoteService(database);
  const translations = conversationTranslationService(database, log, { provider, config });
  const progress = conversationProgressService(database);

  async function list(userId: string, query: { limit: number; cursor?: string | undefined }) {
    // Con trỏ phải thuộc người dùng; nếu không, trả lỗi thay vì dùng vị trí của người khác.
    if (query.cursor) {
      const owned = await database.conversation.findFirst({
        where: { id: query.cursor, userId }, select: { id: true },
      });
      if (!owned) throw new ConversationError(400, 'Con trỏ lịch sử không hợp lệ.');
    }
    const [rows, total] = await Promise.all([
      database.conversation.findMany({
        where: { userId },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: query.limit + 1,
        ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
        select: {
          id: true, createdAt: true, topic: true, topicTitle: true, endedAt: true, durationMinutes: true,
          _count: { select: { turns: true } },
          feedback: { select: { status: true } },
        },
      }),
      database.conversation.count({ where: { userId } }),
    ]);
    const visible = rows.slice(0, query.limit);
    return conversationPageSchema.parse({
      items: visible.map(toListItem),
      nextCursor: rows.length > query.limit ? visible.at(-1)!.id : null,
      total,
    });
  }

  async function create(userId: string, topicId: string, durationMinutes: number) {
    // Danh sách chủ đề là nguồn tiêu đề tại thời điểm tạo; lưu lại để lịch sử không phụ thuộc danh sách sau này.
    const topicTitle = topicById(topicId)?.title ?? null;
    const row = await database.conversation.create({
      data: { userId, topic: topicId, topicTitle, durationMinutes },
      select: { id: true, createdAt: true, topic: true, topicTitle: true, endedAt: true, durationMinutes: true },
    });
    return toSummary(row);
  }

  // Chủ đề gợi ý hôm nay tính từ người dùng và ngày UTC; không gọi AI, không cần lưu trạng thái.
  function topicToday(userId: string, now = new Date()) {
    const date = now.toISOString().slice(0, 10);
    return dailyTopicResponseSchema.parse({ date, topicId: dailyTopicId(userId, date) });
  }

  async function read(userId: string, sessionId: string) {
    const row = await database.conversation.findFirst({
      where: { id: sessionId, userId },
      select: {
        id: true, createdAt: true, topic: true, topicTitle: true, endedAt: true, durationMinutes: true,
        feedback: { select: feedbackSelect },
        note: { select: noteSelect },
        turns: {
          orderBy: { position: 'asc' },
          select: { turnId: true, input: true, status: true, answer: true, ...turnTranslationSelect },
        },
      },
    });
    if (!row) throw new ConversationError(404);
    const summary = toSummary(row);
    return conversationSchema.parse({
      ...summary,
      turns: row.turns.map(translatedTurn),
      feedback: row.feedback ? feedbackView(row.feedback) : null,
      note: row.note ? noteView(row.note) : null,
    });
  }

  // Gọi nhà cung cấp ngoài mọi giao dịch. Không bao giờ tự thử lại: lỗi không rõ kết quả → 'unknown'.
  async function callProvider(messages: Parameters<typeof provider.reply>[0], systemPrompt: string, reserved: number): Promise<Outcome> {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const reply = await Promise.race([
        provider.reply(messages, controller.signal, systemPrompt),
        new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => { controller.abort(); reject(new Error('Hết thời gian chờ nhà cung cấp.')); }, config.timeoutMs);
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

  async function sendLocked(userId: string, sessionId: string, request: SendTurn) {
    const prepared = await database.$transaction(async (tx) => {
      const owned = await tx.conversation.findFirst({ where: { id: sessionId, userId }, select: { topic: true, endedAt: true } });
      if (!owned) throw new ConversationError(404);
      if (owned.endedAt) throw new ConversationError(409, 'Buổi đã kết thúc. Hãy tạo buổi mới để luyện tiếp.');
      const existing = await tx.conversationTurn.findUnique({
        where: { sessionId_turnId: { sessionId, turnId: request.turnId } },
      });
      if (existing && existing.input !== request.input) throw new ConversationError(409);
      // replied/unknown trả lại kết quả đã lưu; failed (chắc chắn chưa có kết quả) và transcribed (đã chép lời,
      // chưa gọi LLM xong) mới được gọi LLM lại.
      if (existing && existing.status !== 'failed' && existing.status !== 'transcribed') return { turn: toTurn(existing) };

      // Có giữ chỗ chưa chốt mà chưa có kết quả: lần gọi trước bị ngắt giữa chừng (vd. tiến trình dừng).
      const open = await tx.llmUsage.findFirst({
        where: { sessionId, turnId: request.turnId, usedTokens: null }, select: { id: true },
      });
      if (open) {
        const turn = turnSchema.parse({ ...request, status: 'unknown', answer: null });
        await upsertTurn(tx, sessionId, turn);
        return { turn };
      }

      const history = await tx.conversationTurn.findMany({
        where: { sessionId, status: 'replied', turnId: { not: request.turnId } },
        orderBy: { position: 'desc' },
        take: config.contextTurns,
        select: { input: true, answer: true },
      });
      const recent = history.reverse().flatMap((row) => row.answer === null ? [] : [{ input: row.input, answer: row.answer }]);
      const context = buildContext(recent, request.input, config, topicById(owned.topic));
      const reserved = context.inputTokens + config.maxOutputTokens;
      const usageId = await reserveUsage(tx, { userId, sessionId, turnId: request.turnId }, reserved, config);
      if (!usageId) throw new ConversationError(429, 'Đã hết hạn mức sử dụng AI. Hãy thử lại sau.');
      return { messages: context.messages, systemPrompt: context.systemPrompt, reserved, usageId };
    }, TX_OPTIONS);
    if ('turn' in prepared) return prepared.turn;

    const outcome = await callProvider(prepared.messages, prepared.systemPrompt, prepared.reserved);
    const turn = turnSchema.parse({ ...request, status: outcome.status, answer: outcome.status === 'replied' ? outcome.answer : null });
    // Nếu bước này lỗi, giữ chỗ vẫn chưa chốt nên gửi lại sẽ thành 'unknown' thay vì gọi lần hai.
    await database.$transaction(async (tx) => {
      if (outcome.status !== 'unknown') {
        await tx.llmUsage.updateMany({ where: { id: BigInt(prepared.usageId) }, data: { usedTokens: outcome.used } });
      }
      await upsertTurn(tx, sessionId, turn);
    }, TX_OPTIONS);
    return turn;
  }

  // Chỉ ghi loại lỗi và mã HTTP; không ghi âm thanh, bản chép lời hay thông điệp của nhà cung cấp.
  async function markStt(sessionId: string, turnId: string, status: 'failed' | 'unknown') {
    await database.$transaction((tx) => markSttUsage(tx, sessionId, turnId, status), TX_OPTIONS).catch(() => undefined);
  }

  async function callStt(file: string, mimeType: AudioMimeType, signal?: AbortSignal) {
    const controller = new AbortController();
    const relay = () => controller.abort();
    signal?.addEventListener('abort', relay, { once: true });
    // Sự kiện abort đã qua trước khi đăng ký thì không tới relay; hủy ngay để không gửi âm thanh đi.
    if (signal?.aborted) controller.abort();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        stt.provider.transcribe(file, mimeType, controller.signal),
        new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => { controller.abort(); reject(new SttTimeout()); }, stt.config.timeoutMs);
        }),
      ]);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', relay);
    }
  }

  function validateAudio(audio: Buffer, mimeType: AudioMimeType) {
    if (audio.length === 0) throw new ConversationError(400, 'Âm thanh rỗng. Hãy ghi âm lại.');
    if (audio.length > allowedBytes) throw new ConversationError(413, 'Âm thanh quá lớn. Hãy ghi đoạn ngắn hơn.');
    if (!hasAudioSignature(audio, mimeType)) throw new ConversationError(400, 'Tệp âm thanh không hợp lệ hoặc không khớp định dạng.');
  }

  // Kiểm tra chủ sở hữu, lượt đã có và giữ chỗ trước khi gọi STT: mọi bước nằm trong một giao dịch ngắn.
  async function prepareTranscription(tx: Prisma.TransactionClient, userId: string, sessionId: string, request: { turnId: string; audio: Buffer }, signal?: AbortSignal) {
    const owned = await tx.conversation.findFirst({ where: { id: sessionId, userId }, select: { id: true, endedAt: true } });
    if (!owned) throw new ConversationError(404);
    if (owned.endedAt) throw new ConversationError(409, 'Buổi đã kết thúc. Hãy tạo buổi mới để luyện tiếp.');
    const existing = await tx.conversationTurn.findUnique({
      where: { sessionId_turnId: { sessionId, turnId: request.turnId } },
    });
    if (existing) return { turn: toTurn(existing) };

    // Lượt đã có giữ chỗ nghĩa là lần gọi trước đang chạy hoặc tiến trình đã dừng: không gọi STT lần hai.
    const usage = await sttUsageStatus(tx, sessionId, request.turnId);
    if (usage && usage !== 'failed') throw new ConversationError(409, 'Lượt ghi âm này đã hoặc đang được xử lý. Hãy ghi một lượt mới.');
    // Trình duyệt đã ngắt kết nối trong lúc chờ slot/khóa: không giữ chỗ, không gọi STT; gửi lại cùng lượt vẫn được.
    if (signal?.aborted) throw new ConversationError(503, 'Yêu cầu đã bị hủy. Hãy gửi lại bản ghi.');
    const reserved = await reserveSttUsage(tx, { userId, sessionId, turnId: request.turnId }, request.audio.length, stt.config);
    if (!reserved) throw new ConversationError(429, 'Đã hết hạn mức nhận dạng giọng nói. Hãy thử lại sau.');
    return { reserved: true as const };
  }

  // Ghi nhận lượt lỗi và đổi lỗi của nhà cung cấp thành phản hồi cho người dùng; luôn kết thúc bằng lỗi.
  async function failTranscription(sessionId: string, turnId: string, error: unknown, signal?: AbortSignal): Promise<never> {
    const aborted = signal?.aborted ?? false;
    if (error instanceof SttError) {
      const status = error.kind === 'rejected' ? 'failed' : 'unknown';
      log.warn({ stt: { reason: error.kind, status: error.status } }, 'Nhà cung cấp nhận dạng giọng nói không trả kết quả dùng được.');
      await markStt(sessionId, turnId, status);
      // 429 của Gemini là giới hạn tần suất/hạn mức, không phải âm thanh sai; cho thử lại sau và báo đúng loại.
      if (status === 'failed' && error.status === 429) throw new ConversationError(429, 'Gemini đang giới hạn tần suất nhận dạng. Hãy chờ một phút rồi thử lại.');
      if (status === 'failed') throw new ConversationError(422, 'Không nhận dạng được âm thanh. Hãy ghi âm lại.');
      // Đã xử lý (có thể đã tính phí) nhưng không có lời nói: không gọi lại lượt này, báo người dùng ghi lại.
      if (error.kind === 'empty') throw new ConversationError(422, 'Không nghe thấy lời nói. Hãy ghi âm lại.');
      throw new ConversationError(502, 'Chưa rõ nhà cung cấp đã xử lý âm thanh chưa. Hãy ghi một lượt mới.');
    }
    log.warn({ stt: { reason: error instanceof SttTimeout ? 'timeout' : aborted ? 'cancelled' : 'error' } }, 'Không rõ nhà cung cấp nhận dạng giọng nói đã xử lý chưa.');
    await markStt(sessionId, turnId, 'unknown');
    throw new ConversationError(502, 'Chưa rõ nhà cung cấp đã xử lý âm thanh chưa. Hãy ghi một lượt mới.');
  }

  async function transcribeLocked(userId: string, sessionId: string, request: { turnId: string; audio: Buffer; mimeType: AudioMimeType }, signal?: AbortSignal) {
    validateAudio(request.audio, request.mimeType);

    const prepared = await database.$transaction((tx) => prepareTranscription(tx, userId, sessionId, request, signal), TX_OPTIONS);
    if ('turn' in prepared) {
      // Đã chép lời nhưng chưa có câu trả lời (tiến trình dừng giữa chừng): chỉ gọi LLM, không gọi lại STT.
      if (prepared.turn.status === 'transcribed') return sendLocked(userId, sessionId, { turnId: request.turnId, input: prepared.turn.input });
      return prepared.turn;
    }

    let file: string;
    try {
      file = await stt.tempStore.write(request.audio);
    } catch {
      await markStt(sessionId, request.turnId, 'failed');
      throw new ConversationError(503, 'Không thể xử lý âm thanh. Hãy thử lại.');
    }

    let transcript: string;
    try {
      transcript = (await callStt(file, request.mimeType, signal) ?? '').replaceAll('\u0000', '').trim();
    } catch (error) {
      return failTranscription(sessionId, request.turnId, error, signal);
    } finally {
      await stt.tempStore.remove(file);
    }

    if (!transcript) {
      log.warn({ stt: { reason: 'empty' } }, 'Bản chép lời rỗng.');
      await markStt(sessionId, request.turnId, 'unknown');
      throw new ConversationError(422, 'Không nghe thấy lời nói. Hãy ghi âm lại.');
    }
    // Model có thể trả câu giải thích thay vì bản chép lời; chỉ nhận nội dung nằm trong giới hạn của hợp đồng.
    if (transcript.length > 2000) {
      log.warn({ stt: { reason: 'invalid' } }, 'Bản chép lời không dùng được.');
      await markStt(sessionId, request.turnId, 'unknown');
      throw new ConversationError(502, 'Không nhận dạng được nội dung phù hợp. Hãy ghi một lượt mới.');
    }

    // Lưu bản chép lời ngay, trước khi gọi LLM: LLM lỗi hay tiến trình dừng vẫn không mất và không chạy lại STT.
    await database.$transaction(async (tx) => {
      await upsertTurn(tx, sessionId, { turnId: request.turnId, input: transcript, status: 'transcribed', answer: null });
      await markSttUsage(tx, sessionId, request.turnId, 'done');
    }, TX_OPTIONS);
    return sendLocked(userId, sessionId, { turnId: request.turnId, input: transcript });
  }

  async function withSlot<T>(work: () => Promise<T>) {
    if (activeSends < MAX_ACTIVE_SENDS) activeSends++;
    else await new Promise<void>((resolve) => waitingSends.push(resolve));
    try {
      return await work();
    } finally {
      // Chuyển thẳng chỗ cho lượt đang chờ, nếu có.
      const next = waitingSends.shift();
      if (next) next(); else activeSends--;
    }
  }

  async function send(userId: string, sessionId: string, request: SendTurn) {
    return withSlot(async () => {
      const ttlMs = config.timeoutMs + 10_000;
      const waitMs = config.timeoutMs + 5_000;
      let token: string | undefined;
      try {
        token = await acquireSessionLock(database, sessionId, { ttlMs, waitMs });
        return await sendLocked(userId, sessionId, request);
      } catch (error) {
        if (error instanceof ConversationError) throw error;
        throw new ConversationError(503);
      } finally {
        if (token) await releaseSessionLock(database, sessionId, token).catch(() => undefined);
      }
    });
  }

  async function transcribe(userId: string, sessionId: string, request: { turnId: string; audio: Buffer; mimeType: AudioMimeType }, signal?: AbortSignal) {
    return withSlot(async () => {
      const ttlMs = stt.config.timeoutMs + config.timeoutMs + 20_000;
      const waitMs = stt.config.timeoutMs + config.timeoutMs + 10_000;
      let token: string | undefined;
      try {
        token = await acquireSessionLock(database, sessionId, { ttlMs, waitMs });
        return await transcribeLocked(userId, sessionId, request, signal);
      } catch (error) {
        if (error instanceof ConversationError) throw error;
        throw new ConversationError(503);
      } finally {
        if (token) await releaseSessionLock(database, sessionId, token).catch(() => undefined);
      }
    });
  }

  // Gọi TTS ngoài giao dịch, không tự thử lại: lỗi không rõ kết quả → 'unknown' và không gọi lại cùng lượt.
  // Không ngắt lời gọi khi trình duyệt đóng kết nối: để nó chạy tới hạn của chính nó rồi lưu âm thanh, vì kết quả
  // chắc chắn (đã trả phí hoặc chưa) tốt hơn trạng thái "chưa xác định" khóa vĩnh viễn lượt đọc.
  async function callTts(text: string) {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const wav = await Promise.race([
        tts.provider.synthesize(text, controller.signal),
        new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => { controller.abort(); reject(new TtsTimeout()); }, tts.config.timeoutMs);
        }),
      ]);
      // Chỉ nhận WAV hoàn chỉnh: adapter chịu trách nhiệm thêm header cho PCM thô.
      if (wav.length === 0 || wav.subarray(0, 4).toString('latin1') !== 'RIFF') {
        // Nhà cung cấp đã xử lý nhưng trả dữ liệu không dùng được: có thể đã tính phí → 'unknown', không gọi lại.
        log.warn({ tts: { reason: 'invalid' } }, 'Nhà cung cấp giọng nói không trả âm thanh dùng được.');
        return { status: 'unknown' as const };
      }
      return { status: 'done' as const, wav };
    } catch (error) {
      if (error instanceof TtsError) {
        log.warn({ tts: { reason: error.kind, status: error.status } }, 'Nhà cung cấp giọng nói không trả kết quả dùng được.');
        // Chỉ 'rejected' (4xx: chưa tạo âm thanh, chưa tính phí) mới chắc chắn được thử lại.
        return error.kind === 'rejected'
          ? { status: 'failed' as const, httpStatus: error.status }
          : { status: 'unknown' as const };
      }
      // Chỉ ghi loại lỗi, không ghi thông điệp: có thể chứa dữ liệu từ nhà cung cấp.
      log.warn({ tts: { reason: controller.signal.aborted ? 'timeout' : 'error' } }, 'Không rõ nhà cung cấp giọng nói đã xử lý lượt chưa.');
      return { status: 'unknown' as const };
    } finally {
      clearTimeout(timer);
    }
  }

  // Thao tác trên dòng giữ chỗ của một âm thanh: câu trả lời của lượt (`tts_usage`) hoặc câu ví dụ của nhận xét
  // (`feedback_speech_usage`). Hai loại dùng chung luồng gọi nhà cung cấp, lưu file và xử lý lỗi bên dưới.
  type SpeechUsage = {
    mark: (tx: Prisma.TransactionClient, status: 'done' | 'failed' | 'unknown', file?: { fileName: string; expiresAt: Date }) => Promise<void>;
    expire: (tx: Prisma.TransactionClient) => Promise<void>;
  };

  const turnSpeechUsage = (sessionId: string, turnId: string): SpeechUsage => ({
    mark: (tx, status, file) => markTtsUsage(tx, sessionId, turnId, status, file),
    expire: (tx) => expireTtsUsage(tx, sessionId, turnId),
  });

  const feedbackSpeechUsage = (sessionId: string, requestId: string): SpeechUsage => ({
    mark: (tx, status, file) => markFeedbackSpeechUsage(tx, sessionId, requestId, status, file),
    expire: (tx) => expireFeedbackSpeechUsage(tx, sessionId, requestId),
  });

  // Giữ chỗ quá lâu nghĩa là tiến trình đã dừng giữa chừng: cho tạo lại thay vì khóa lượt đọc vĩnh viễn.
  const speechStaleBefore = () => new Date(Date.now() - Math.max(2 * tts.config.timeoutMs, 60_000));

  async function markTts(usage: SpeechUsage, status: 'failed' | 'unknown') {
    await database.$transaction((tx) => usage.mark(tx, status), TX_OPTIONS).catch(() => undefined);
  }

  // Kiểm tra lượt và giữ chỗ tạo giọng nói trong một giao dịch ngắn; trả về file còn hạn hoặc nội dung cần đọc.
  async function prepareSpeech(tx: Prisma.TransactionClient, userId: string, sessionId: string, turnId: string, signal: AbortSignal | undefined, staleBefore: Date) {
    const turn = await tx.conversationTurn.findFirst({
      where: { sessionId, turnId, conversation: { userId } },
      select: { status: true, answer: true },
    });
    if (!turn) throw new ConversationError(404);
    if (turn.status !== 'replied' || !turn.answer) throw new ConversationError(409, 'Lượt này chưa có câu trả lời để đọc.');
    const usage = await ttsUsageRow(tx, sessionId, turnId);
    const fileName = reusableSpeechFile(usage);
    if (fileName) return { fileName };
    assertSpeechUsageIdle(usage, staleBefore);
    // Trình duyệt đã đóng kết nối trước khi giữ chỗ: không phát sinh phí.
    if (signal?.aborted) throw new ConversationError(503, 'Yêu cầu đã bị hủy. Hãy bấm Phát lại.');
    const text = speechText(turn.answer, tts.config.maxChars);
    const reserved = await reserveTtsUsage(tx, { userId, sessionId, turnId }, text.length, tts.config, staleBefore);
    if (!reserved) throwSpeechReserveFailure(await ttsUsageRow(tx, sessionId, turnId));
    return { text };
  }

  // Chỉ đọc câu ví dụ đã lưu của nhận xét `done` thuộc đúng người dùng; không nhận văn bản từ client.
  async function prepareFeedbackSpeech(tx: Prisma.TransactionClient, userId: string, sessionId: string, signal: AbortSignal | undefined, staleBefore: Date) {
    const feedback = await tx.conversationFeedback.findFirst({
      where: { sessionId, conversation: { userId } },
      select: { requestId: true, status: true, example: true },
    });
    if (!feedback) throw new ConversationError(404);
    if (feedback.status !== 'done' || !feedback.example) throw new ConversationError(409, 'Nhận xét chưa có câu ví dụ để đọc.');
    const { requestId } = feedback;
    const usage = await feedbackSpeechUsageRow(tx, sessionId, requestId);
    const fileName = reusableSpeechFile(usage);
    if (fileName) return { requestId, fileName };
    assertSpeechUsageIdle(usage, staleBefore);
    if (signal?.aborted) throw new ConversationError(503, 'Yêu cầu đã bị hủy. Hãy bấm Phát lại.');
    const text = speechText(feedback.example, tts.config.maxChars);
    const reserved = await reserveFeedbackSpeechUsage(tx, { userId, sessionId, requestId }, text.length, tts.config, staleBefore);
    if (!reserved) throwSpeechReserveFailure(await feedbackSpeechUsageRow(tx, sessionId, requestId));
    return { requestId, text };
  }

  // Trả file còn hạn, hoặc gọi nhà cung cấp cho nội dung đã giữ chỗ rồi lưu file và đánh dấu kết quả.
  async function deliverSpeech(prepared: { fileName: string } | { text: string }, usage: SpeechUsage) {
    if ('fileName' in prepared) {
      try {
        return { wav: await tts.store.read(prepared.fileName), cached: true };
      } catch {
        // File đã bị dọn (ví dụ máy chủ khởi động lại): cho tạo lại khi người dùng bấm Phát lần nữa.
        await database.$transaction((tx) => usage.expire(tx), TX_OPTIONS).catch(() => undefined);
        throw new ConversationError(410, 'Âm thanh đã được dọn. Hãy bấm Phát để tạo lại.');
      }
    }

    const outcome = await callTts(prepared.text);
    if (outcome.status === 'unknown') {
      await markTts(usage, 'unknown');
      throw new ConversationError(502, 'Chưa rõ nhà cung cấp đã tạo âm thanh chưa. Để tránh phí hai lần, hãy đọc câu trả lời bằng văn bản.');
    }
    if (outcome.status === 'failed') {
      await markTts(usage, 'failed');
      // 429 của Gemini là giới hạn tần suất/hạn mức; câu trả lời văn bản vẫn dùng được.
      if (outcome.httpStatus === 429) throw new ConversationError(429, 'Gemini đang giới hạn tần suất tạo giọng nói. Hãy đọc văn bản và thử lại sau.');
      throw new ConversationError(502, 'Không tạo được giọng nói cho lượt này. Câu trả lời văn bản vẫn có sẵn.');
    }

    let fileName: string;
    try {
      fileName = await tts.store.write(outcome.wav);
    } catch {
      await markTts(usage, 'failed');
      throw new ConversationError(503, 'Không lưu được âm thanh. Hãy bấm Phát lại.');
    }
    const expiresAt = new Date(Date.now() + tts.config.retentionHours * 60 * 60 * 1000);
    try {
      await database.$transaction((tx) => usage.mark(tx, 'done', { fileName, expiresAt }), TX_OPTIONS);
    } catch {
      await tts.store.remove(fileName);
      await markTts(usage, 'failed');
      throw new ConversationError(503, 'Không lưu được âm thanh. Hãy bấm Phát lại.');
    }
    return { wav: outcome.wav, cached: false };
  }

  // Tạo giọng nói cho câu trả lời đã lưu: không gọi lại STT/LLM, không tạo lượt mới.
  async function speech(userId: string, sessionId: string, turnId: string, signal?: AbortSignal) {
    const staleBefore = speechStaleBefore();
    const prepared = await database.$transaction(
      (tx) => prepareSpeech(tx, userId, sessionId, turnId, signal, staleBefore), TX_OPTIONS);
    return deliverSpeech(prepared, turnSpeechUsage(sessionId, turnId));
  }

  // Phát âm câu ví dụ của nhận xét cuối buổi (ADR-011): không gọi lại LLM, dùng chung hạn mức TTS.
  async function feedbackSpeech(userId: string, sessionId: string, signal?: AbortSignal) {
    const staleBefore = speechStaleBefore();
    const prepared = await database.$transaction(
      (tx) => prepareFeedbackSpeech(tx, userId, sessionId, signal, staleBefore), TX_OPTIONS);
    return deliverSpeech(prepared, feedbackSpeechUsage(sessionId, prepared.requestId));
  }

  return {
    list, create, read, topicToday, send, transcribe, speech, feedbackSpeech, translation: translations.translation,
    progress: progress.get,
    saveNote: notes.save,
    deleteNote: notes.remove,
    end: feedback.end,
    retryFeedback: feedback.retryFeedback,
  };
}
