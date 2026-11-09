export class ConversationError extends Error {
  constructor(public statusCode: number, message = 'Không thể xử lý buổi hội thoại.') { super(message); }
}
