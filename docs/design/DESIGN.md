---
name: Warm Natural
colors:
  surface: '#f7f5f0'
  sheet: '#ffffff'
  wash: '#eeebe4'
  on-surface: '#191c1a'
  on-surface-variant: '#4f5450'
  line: '#dfd9ce'
  field-border: '#8a8377'
  primary: '#1f513b'
  primary-hover: '#173f2d'
  primary-soft: '#e6f0ea'
  accent-voice: '#b84a2e'
  accent-voice-soft: '#f9ece8'
  success: '#1e6b43'
  error: '#a82222'
  on-primary: '#ffffff'
  surface-overlay: 'rgba(247, 245, 240, 0.94)'
  surface-overlay-strong: 'rgba(247, 245, 240, 0.97)'
fonts:
  body: Inter
  reading: 'Source Serif 4'
---

# Warm Natural

Warm Natural là hệ thiết kế của AI Speaking Companion từ CHAKRA-153, nâng cấp từ hệ Warm Paper theo hướng **ưu tiên giọng nói (voice-first)**, ấm áp và tinh gọn. Tài liệu này là nguồn sự thật duy nhất cho token màu và font; `apps/web/src/styles/styles.css` triển khai các token trong frontmatter. `pnpm check:design` báo lỗi khi token trong mã lệch tài liệu, khi mã dùng màu/font literal ngoài `:root`, hoặc khi phần prose nhắc mã màu không có trong bộ token. Sửa giá trị ở đây và token tương ứng trong `styles.css` trong cùng một thay đổi.

Bộ mockup trong [`mockup/`](../../mockup/README.md) là nguồn tham chiếu lịch sử về bố cục cơ bản; sản phẩm luôn hiển thị dữ liệu thật từ API.

## Brand & Style

Giao diện giống một góc luyện nói yên tĩnh, ấm áp và thân thiện cho người học A1–A2 tiến tới B1: nền trung tính ấm, chữ than rõ ràng, đường kẻ mảnh, màu xanh lá tự nhiên đậm làm bản sắc chính mời gọi bắt đầu nói, và sắc đất nung ấm dành riêng cho lúc đang ghi âm. Không dùng gradient thừa, không lồng nhiều lớp thẻ, không gamification gây nhiễu.

Nguyên tắc:

- **Tĩnh và rõ:** ưu tiên chữ, khoảng trắng và đường kẻ thay vì đổ bóng nặng hay gradient.
- **Voice-first & điểm nhấn tiết chế:** xanh lá tự nhiên đậm dẫn hướng hành động chính và nút bắt đầu nói; sắc đất nung ấm chỉ dành cho trạng thái đang ghi âm, tách biệt khỏi màu lỗi.
- **Trạng thái bằng chữ:** mọi trạng thái sẵn sàng, đang nghe, đang suy nghĩ, AI đang nói, lỗi, ngoại tuyến đều có nhãn chữ rõ ràng bên cạnh biểu tượng hoặc màu.

## Colors

| Token | Giá trị | Dùng cho |
| --- | --- | --- |
| `--color-surface` | `#f7f5f0` | Nền trang trung tính ấm, vùng lõm nhẹ, trạng thái tải |
| `--color-sheet` | `#ffffff` | Thẻ, panel, bubble AI, ô nhập, thanh nổi |
| `--color-wash` | `#eeebe4` | Hover, chip phụ, bubble người học, nền ghi chú |
| `--color-on-surface` | `#191c1a` | Chữ chính, tiêu đề |
| `--color-on-surface-variant` | `#4f5450` | Chữ phụ, metadata, nhãn không hoạt động |
| `--color-line` | `#dfd9ce` | Divider, viền thẻ, viền chip |
| `--color-field-border` | `#8a8377` | Viền ô nhập, viền hover của nút phụ |
| `--color-primary` | `#1f513b` | Nút chính, nút bắt đầu nói, mục điều hướng đang mở, focus ring, nút phát giọng nói |
| `--color-primary-hover` | `#173f2d` | Trạng thái hover của hành động chính |
| `--color-primary-soft` | `#e6f0ea` | Nền dịu cho trạng thái sẵn sàng nói, nhận xét sẵn sàng, mốc đã đạt |
| `--color-accent-voice` | `#b84a2e` | Điểm nhấn đất nung ấm chỉ dùng cho trạng thái đang ghi âm và nút dừng ghi âm |
| `--color-accent-voice-soft` | `#f9ece8` | Nền dịu cho trạng thái đang nghe / ghi âm |
| `--color-success` | `#1e6b43` | Trạng thái hoàn thành, sẵn sàng |
| `--color-error` | `#a82222` | Lỗi, viền và chữ của cảnh báo |
| `--color-on-primary` | `#ffffff` | Chữ trên nền xanh lá đậm và nền đất nung |
| `--color-surface-overlay` | `rgba(247, 245, 240, 0.94)` | Header dính đầu trang khi cuộn |
| `--color-surface-overlay-strong` | `rgba(247, 245, 240, 0.97)` | Tab bar và lớp phủ cần đục hơn |

Quy tắc tương phản:

- Chữ thường đạt tối thiểu 4.5:1 trên `surface`, `sheet`, `wash` và `primary-soft`; chữ lớn đạt tối thiểu 3:1.
- `--color-accent-voice` không dùng làm nền lớn hoặc màu chữ phụ; chỉ trạng thái và điều khiển đang ghi âm.
- Viền ô nhập dùng `--color-field-border` để đạt tối thiểu 3:1 với nền; viền trang trí dùng `--color-line`.
- Không truyền trạng thái chỉ bằng màu: luôn kèm chữ hoặc biểu tượng có nhãn.

## Typography

- **Inter (`--font-body`)** cho toàn bộ giao diện: tiêu đề, nhãn, nút, biểu mẫu, số liệu, lịch sử và hồ sơ. Dùng các độ đậm 400, 500 và 600.
- **Source Serif 4 (`--font-reading`)** cho câu trả lời AI, câu ví dụ, gợi ý mẫu và nội dung đọc dài. Chỉ dùng độ đậm 400 để giữ nhịp đọc.
- **Tiêu đề** dùng Inter, không dùng serif.

Type scale:

| Token | Cỡ | Dùng cho |
| --- | --- | --- |
| `--text-caption` | 13px | Metadata, nhãn phụ, chân trang |
| `--text-label`, `--text-body-sm` | 14px | Nhãn biểu mẫu, nhãn nút, nội dung phụ |
| `--text-body` | 16px | Nội dung giao diện |
| `--text-reading` | 19px / 1.6 | Câu trả lời AI, câu ví dụ, nội dung đọc |
| `--text-headline-sm` | 19px | Tiêu đề mục nhỏ |
| `--text-headline` | 26px | Tiêu đề màn hình |
| `--text-display` | 34px | Tiêu đề lớn trên desktop và màn đăng nhập |
| `--text-metric` | 40px | Số liệu tiến bộ |

Quy tắc chữ:

- Nhãn dùng sentence case. Không viết hoa toàn bộ và không giãn chữ quá 0.02em.
- Không dùng chữ nhỏ hơn 13px cho nội dung chức năng.
- Nội dung tiếng Anh của bài học giữ nguyên ngôn ngữ gốc và được đánh dấu `lang="en"`.

## Layout & Spacing

Spacing theo bước 4, 8, 12, 16, 24, 36 và 56px (`--space-1` … `--space-7`).

- **Mobile (< 1024px):** gutter và lề trang 24px; nội dung một cột; tab bar cao 68px; header cao 56px.
- **Desktop (>= 1024px):** gutter và lề trang 56px; rail trái rộng 240px (`--rail-width`); nội dung tối đa `--content-width` (68rem), vùng đọc tối đa `--reading-width` (47.5rem).
- Kích thước điều khiển: nút primary 44px, nút compact 40px, chip 36px, nút icon 44px, nút micro 48px.
- Không đặt nội dung chính dưới tab bar hoặc rail; giữ vùng chạm tối thiểu 44px.

## Shapes

- Ô nhập và vùng chọn: bo 10px (`--radius-input`).
- Chip và ô icon nhỏ: bo 12px (`--radius-chip`).
- Bubble hội thoại: bo 14px (`--radius-bubble`).
- Panel nhỏ: bo 16px (`--radius-panel-sm`); thẻ và panel lớn: bo 20px (`--radius-panel`).
- Nút pill và nhãn tròn: bo 22px (`--radius-pill`).
- Sheet ghi âm và panel trượt từ đáy: bo 28px (`--radius-sheet`).

## Elevation & Depth

- Thẻ, panel và sheet dùng nền `--color-sheet` với viền 1px `--color-line`; không đổ bóng nặng.
- Chỉ lớp nổi thật sự (bảng gợi ý, hộp xác nhận, cụm dính đáy) mới dùng `--shadow-panel` hoặc `--shadow-dock` để tách khỏi nền.
- Focus ring dùng 2px `--color-on-surface`, offset 2px. Trên nền mực (băng thông báo, skip link) đổi sang `--color-on-primary` để vẫn rõ.
- Vùng tối dùng `color-mix` từ token; không viết mã màu mới ngoài `:root`.

## Motion

- Chuyển động ngắn (160–240ms) và chỉ để giải thích thay đổi trạng thái.
- Pulse, spinner và sweep phải dừng dưới `prefers-reduced-motion: reduce`; quy tắc chung trong `styles.css` đặt `animation-duration` và `transition-duration` gần 0.
- Trạng thái không bao giờ chỉ dựa vào màu hoặc chuyển động; luôn có chữ.

## Components

- **Nút:** primary nền `--color-primary` (hover `--color-primary-hover`), chữ `--color-on-primary`, pill 22px, cao tối thiểu 44px; secondary viền 1px `--color-line`, nền `--color-sheet`, hover `--color-wash`; compact cao 40px; ghost không viền, hover dùng `--color-wash`. Nhãn sentence case 14px.
- **Nút ghi âm:** sẵn sàng dùng nền `--color-primary` với vòng dịu `--color-primary-soft`; khi đang ghi âm dùng nền `--color-accent-voice`, chữ `--color-on-primary` kèm nền dịu `--color-accent-voice-soft`.
- **Ô nhập và textarea:** nền `--color-sheet`, viền 1px `--color-field-border`, bo 10px; focus đổi viền sang `--color-primary` kèm outline 1.5px; lỗi dùng viền và chữ `--color-error` kèm thông báo chữ.
- **Thẻ và panel:** nền `--color-sheet`, bo 20px (panel nhỏ 16px), viền 1px `--color-line`; divider 1px; không đổ bóng nặng.
- **Chip:** cao 36px, bo 12px, nền `--color-sheet`, viền 1px `--color-line`, chữ 13px; chip phụ dùng nền `--color-wash`.
- **Bubble:** người học dùng `--color-wash`, AI dùng `--color-sheet`; cả hai viền 1px `--color-line`, bo 14px, chữ Source Serif 4 19px.
- **Khung ứng dụng:** mobile dùng header 56px và tab bar 68px, desktop từ 1024px thay bằng rail trái 240px; mục đang mở dùng nền `--color-primary` với chữ `--color-on-primary`, mục thường dùng chữ `--color-on-surface` và icon `--color-on-surface-variant`. Logo Chakra là ô vuông bo 9px màu `--color-primary` với nét chữ C màu `--color-on-primary`.
- **Focus:** ring rõ `--color-primary` trên nền sáng và `--color-on-primary` trên nền đậm; không bỏ outline khi thay bằng viền.
- **PWA:** `theme-color` và `background_color` dùng `--color-surface`; icon giữ bộ hiện có cho tới khi có asset mới.

## Kiểm chứng giao diện

- `pnpm check:ui` quét 5 màn hình Đăng nhập, Trang chủ, Luyện tập, Lịch sử, Hồ sơ ở 320/390/1280, kèm trạng thái rỗng, lỗi tải, ngoại tuyến, lượt gửi lỗi, nhận xét sẵn sàng/đang tạo, đang tải bản ghi và mic bị chặn. Lệnh điều hướng bằng tab bar/rail thật, có thêm lượt mở trực tiếp URL từng màn hình sau đăng nhập, và dùng fixture cố định, không kết nối API hay AI thật; hai trạng thái ghi âm dùng stub trong trình duyệt nên không cần micro thật.
- Cổng chặn gồm axe WCAG A/AA impact critical/serious, tràn ngang, chữ chức năng dưới 11px, request tới Google Fonts và font/ảnh 404. Kết quả P0 làm lệnh trả mã 1; từ CHAKRA-108 job CI ở giai đoạn 2 nên P0 làm job đỏ và chặn deploy production.
- Kiểm tra tay bắt buộc bổ sung: thứ tự Tab và focus ring, `prefers-reduced-motion`, zoom 200%, nhãn cho trình đọc màn hình, i18n Việt/Anh và chất lượng âm thanh thật.
- Cổng tự động không đánh giá thẩm mỹ hay độ khớp tuyệt đối với mockup; bảng đối chiếu màn hình → file → bằng chứng nằm trong `README.md`.

## Quy ước cập nhật

- Thêm token màu/font mới: khai báo trong frontmatter và `:root`, sau đó chạy `pnpm check:design`.
- Không dùng mã màu hoặc `font-family` literal ngoài `:root`.
- Bố cục từng màn hình thuộc các issue giao diện riêng; tài liệu này chỉ chốt nền tảng dùng chung.
