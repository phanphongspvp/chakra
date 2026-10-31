/**
 * Định dạng ngày giờ dùng chung cho danh sách buổi luyện để Trang chủ,
 * Lịch sử và ô chọn buổi trong Luyện tập hiển thị giống nhau.
 */
export function formatSessionDate(value: string) {
  return new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
}
