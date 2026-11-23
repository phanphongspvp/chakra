import type { EmailMessage } from '../email/provider.js';

// Nội dung email nhắc học (CHAKRA-134): câu chung, không chứa bản chép lời,
// ghi chú, chủ đề hay bất kỳ dữ liệu học tập nào của người dùng.
// Header huỷ một-chạm thuộc riêng thư nhắc học, không thuộc lớp email dùng chung.
export type ReminderMessage = EmailMessage & { unsubscribeUrl: string };

const SUBJECT = 'Một buổi luyện tiếng Anh hôm nay?';

function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function buildReminderMessage({ to, appUrl, unsubscribeUrl }: { to: string; appUrl: string; unsubscribeUrl: string }): ReminderMessage {
  const text = [
    'Chào bạn,',
    '',
    'Một buổi luyện 5 phút hôm nay sẽ giúp bạn giữ nhịp tiếng Anh.',
    `Mở ứng dụng: ${appUrl}`,
    '',
    'Bạn nhận email này vì đã bật nhắc học trong Hồ sơ.',
    `Hủy nhận: ${unsubscribeUrl}`,
  ].join('\n');
  const html = [
    '<!doctype html><html lang="vi"><body>',
    '<p>Chào bạn,</p>',
    '<p>Một buổi luyện 5 phút hôm nay sẽ giúp bạn giữ nhịp tiếng Anh.</p>',
    `<p><a href="${escapeHtml(appUrl)}">Mở ứng dụng</a></p>`,
    '<p style="font-size:13px;color:#555">Bạn nhận email này vì đã bật nhắc học trong Hồ sơ.<br>',
    `<a href="${escapeHtml(unsubscribeUrl)}">Hủy nhận email nhắc học</a></p>`,
    '</body></html>',
  ].join('');
  return {
    to,
    subject: SUBJECT,
    text,
    html,
    unsubscribeUrl,
    headers: {
      'List-Unsubscribe': `<${unsubscribeUrl}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
  };
}
