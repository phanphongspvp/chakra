// Chỉ giả lập; không có SDK, khóa hoặc lời gọi mạng tới nhà cung cấp.
export interface ConversationProvider {
  reply(input: string, signal: AbortSignal): Promise<string>;
}

export const fakeConversationProvider: ConversationProvider = {
  async reply(input, signal) {
    signal.throwIfAborted();
    return input.toLowerCase().includes('hello')
      ? 'Hello! What do you like to do in your free time?'
      : 'That sounds interesting. Can you tell me a little more?';
  },
};
