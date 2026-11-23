import { describe, expect, it } from 'vitest';
import { buildReminderMessage } from './email.js';

describe('thư nhắc học', () => {
  it('giữ header huỷ một-chạm và câu chung, không chứa dữ liệu học tập', () => {
    const message = buildReminderMessage({
      to: 'learner@example.com',
      appUrl: 'https://app.example/practice',
      unsubscribeUrl: 'https://api.example/reminders/unsubscribe?token=abc',
    });

    expect(message.to).toBe('learner@example.com');
    expect(message.headers).toEqual({
      'List-Unsubscribe': '<https://api.example/reminders/unsubscribe?token=abc>',
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    });
    expect(JSON.stringify(message)).not.toContain('bản chép lời');
  });
});
