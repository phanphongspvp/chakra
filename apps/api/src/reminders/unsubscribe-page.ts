// Trang HTML tối giản cho link hủy trong email (CHAKRA-134), không cần đăng nhập.
// GET chỉ hiện xác nhận để email scanner không tự hủy; POST mới tắt nhắc.
function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

const STYLE = '<style>body{font-family:system-ui,sans-serif;margin:0;padding:32px;line-height:1.6;color:#25211b}'
  + 'main{max-width:32rem;margin:0 auto}button{font:inherit;padding:12px 20px;border-radius:12px;border:1px solid #25211b;'
  + 'background:#25211b;color:#fff;cursor:pointer}</style>';

function page(title: string, body: string) {
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8">`
    + `<meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(title)}</title>${STYLE}`
    + `</head><body><main><h1>${escapeHtml(title)}</h1>${body}</main></body></html>`;
}

export function confirmUnsubscribePage(token: string) {
  return page('Hủy nhận nhắc học', '<p>Bạn muốn tắt email nhắc học của tài khoản này?</p>'
    + `<form method="post" action="/reminders/unsubscribe?token=${encodeURIComponent(token)}">`
    + '<button type="submit">Hủy nhận email nhắc học</button></form>'
    + '<p>Bạn vẫn có thể bật lại trong mục Hồ sơ của ứng dụng.</p>');
}

export function unsubscribedPage() {
  return page('Đã hủy nhắc học', '<p>Bạn sẽ không nhận email nhắc học nữa.</p>'
    + '<p>Có thể bật lại bất cứ lúc nào trong mục Hồ sơ của ứng dụng.</p>');
}

export function unsubscribeNotFoundPage() {
  return page('Liên kết không hợp lệ', '<p>Liên kết hủy không đúng hoặc đã được dùng.</p>'
    + '<p>Bạn có thể tắt nhắc học trong mục Hồ sơ của ứng dụng.</p>');
}
