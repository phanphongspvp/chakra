// Cấu hình origin công khai của API cho link hủy trong email (CHAKRA-134).
// Production đứng sau Caddy: Caddy chỉ chuyển tiếp `/api/*` rồi bỏ tiền tố,
// nên link phải giữ `/api`. Máy phát triển gọi thẳng API ở cổng 3000.
export function publicApiUrl(value: string | undefined, production = process.env.NODE_ENV === 'production') {
  const raw = (value ?? 'http://127.0.0.1:3000').replace(/\/+$/, '');
  try {
    const url = new URL(raw);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
        url.search || url.hash || !['/', '/api'].includes(url.pathname) ||
        (production && url.protocol !== 'https:')) {
      throw new Error();
    }
    return `${url.origin}${url.pathname === '/' ? '' : url.pathname}`;
  } catch {
    throw new Error('PUBLIC_API_URL phải là origin HTTP(S) của API, có thể kèm /api; không có query hoặc hash.');
  }
}
