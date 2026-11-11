# AI Speaking Companion — Mock (Stage 1)

Tách từ file `AI_Speaking_Companion_Stage.html` thành từng màn hình riêng.

```
index.html              # xem tổng quan toàn bộ mock
mobile/
  screens/              # màn hình chính (390×844)
  states/               # các trạng thái: offline, lỗi, loading...
desktop/
  screens/              # màn hình desktop (1280×800)
design-tokens/tokens/   # bảng tổng hợp token
shared/assets/          # font Inter + runtime dùng chung (không sửa tay)
```

Mỗi màn hình là một thư mục chứa `index.html`; mở trực tiếp bằng trình duyệt.

## Mobile · screens
| Thư mục | Màn hình | Kích thước |
|---|---|---|
| `mobile/screens/01_login/` | 1 · Login | 390×844 |
| `mobile/screens/02_home/` | 2 · Home | 390×844 |
| `mobile/screens/03_practice/` | 3 · Practice | 390×844 |
| `mobile/screens/03b_practice_en/` | 3 · Practice (English UI) | 390×844 |
| `mobile/screens/04_history/` | 4 · History | 390×844 |
| `mobile/screens/05_profile/` | 5 · Profile | 390×844 |

## Mobile · states
| Thư mục | Trạng thái | Kích thước |
|---|---|---|
| `mobile/states/01_offline/` | Offline | 390×844 |
| `mobile/states/02_send_failed/` | Send failed | 390×844 |
| `mobile/states/03_uploading/` | Uploading | 390×844 |
| `mobile/states/04_mic_denied/` | Microphone denied | 390×844 |
| `mobile/states/05_feedback_ready/` | Feedback ready | 390×844 |
| `mobile/states/06_feedback_pending_failed_unclear/` | Feedback: pending / failed / unclear | 390×844 |
| `mobile/states/07_update_banner_loading_empty_error/` | Update banner, loading, empty, error | 390×844 |

## Desktop · screens
| Thư mục | Màn hình | Kích thước |
|---|---|---|
| `desktop/screens/01_home/` | Home · 1280 | 1280×800 |
| `desktop/screens/02_practice/` | Practice · 1280 | 1280×800 |
| `desktop/screens/03_history/` | History · 1280 | 1280×800 |

## Design tokens
| Thư mục | Nội dung | Kích thước |
|---|---|---|
| `design-tokens/tokens/` | Token summary | 900×620 |

## Lưu ý
- Runtime `dc-runtime.js` có thể tải thêm Babel từ CDN (jsdelivr), nên cần internet khi mở lần đầu.
- Nếu font không hiển thị khi mở bằng `file://`, chạy `python3 -m http.server` trong thư mục này rồi mở `http://localhost:8000`.
- Chèn thêm màn hình mới: tạo thư mục mới có `index.html`, dùng đường dẫn `../../../shared/assets/...` (mobile/desktop) tương tự các màn có sẵn.
