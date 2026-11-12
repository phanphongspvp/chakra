# ADR-010 — Kiểm tra giao diện đã render trong CI

**Trạng thái:** Đã chấp nhận và triển khai ở [CHAKRA-86](https://github.com/phanphongspvp/chakra/issues/86); mở rộng phạm vi sau đăng nhập ở [CHAKRA-97](https://github.com/phanphongspvp/chakra/issues/97); chuyển sang giai đoạn 2 (bỏ `continue-on-error`, chặn PR) ở [CHAKRA-108](https://github.com/phanphongspvp/chakra/issues/108). Không thay bốn lệnh gốc `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`.

## Bối cảnh

Các kiểm tra hiện có chỉ đọc mã nguồn:

- `pnpm lint` gồm `pnpm check:design`; lệnh này đối chiếu token trong `apps/web/src/styles/styles.css` với `docs/design/DESIGN.md`, không mở trang.
- `pnpm test` chạy kiểm thử đơn vị và `jsdom`; không có bố cục thật, không đo tương phản, cỡ chữ hay tràn ngang.
- `chakra-verify-change` yêu cầu kiểm tra tay ở 320/390/1280, nhưng phụ thuộc người chạy và không chặn PR.

Vì vậy lỗi chỉ xuất hiện sau khi trình duyệt dàn trang vẫn có thể lọt qua. Issue #77 ghi nhận `npx impeccable detect apps/web/src --json` trả `[]`; chạy lại ngày 10/11/2026 với `impeccable` 4.8.2 thì lệnh trả **1 warning** (`side-tab` tại `apps/web/src/styles/styles.css:1157`). Kết luận không đổi: chế độ đọc mã nguồn chỉ chạy nhóm luật mẫu, không thấy lỗi cần bố cục đã render.

## Phương án so sánh

Đo trên máy ngày 10/11/2026: Node 24.20.0, Chrome 155.0.8059.84, web build từ HEAD `c2a15c8`, trang công khai `/` (màn hình đăng nhập). Không cài công cụ vào repo; các lần chạy thử nằm trong `/tmp`.

| Tiêu chí | `impeccable detect` | `sloplint` của Hallmark | `axe-core` + Playwright |
| --- | --- | --- | --- |
| Bản ghim đề xuất | npm `impeccable` 4.8.2 (engine 0.1.21) | commit `Nutlope/hallmark` `407fa689f4a276f2fd389208d271d0fef08f5058`, chép script vào repo | `@axe-core/playwright` 4.14.0 + `playwright` 1.65.0 (axe-core 4.14.0) |
| Quét trang đã render | Có, qua URL; dùng Chrome/Edge đã cài | Có, `--url ... --render`; cần `puppeteer-core` + Chrome | Có, Playwright điều khiển Chromium/Chrome |
| Số độ rộng mỗi lần chạy | 1 (`--viewport WxH`, mặc định 1280x800); muốn 3 độ rộng phải chạy 3 lần | 8 (320, 375, 414, 768, 1024, 1280, 1440, 1920) trong một lần | Tự chọn; đề xuất 3 (320, 390, 1280) trong một lần |
| Tương phản | Có (`low-contrast`, WCAG AA) | Có, gồm cả viền trường nhập (`40`) | Có (`color-contrast`, WCAG AA) |
| Cỡ chữ | Có (`undersized-ui-text`, dưới 11px) | Có (`75`) | Không có luật sẵn; phải viết kiểm tra `getComputedStyle` |
| Tràn ngang | Có (`text-overflow`, `body-text-viewport-edge`) nhưng theo một viewport | Có (`34`, quét 320–1920) | Không có luật sẵn; phải so `scrollWidth` với `innerWidth` |
| A11y theo chuẩn | Một phần (heading, nhãn, aria) | Một phần (svg, focus, reduced motion) | Nhiều nhất trong ba: WCAG 2.0/2.1/2.2 A/AA và ARIA; không kiểm tra luồng bàn phím thật |
| Tín hiệu trên trang đăng nhập hiện tại | 1 warning `nested-cards` ở cả 3 độ rộng; thêm 1 advisory `straggler` ở 390 | 1 FAIL `58` (hero có 3 khối chữ trước nút), 1 WARN `77`; thoát mã 1 | 1 serious `label-content-name-mismatch` ở cả 3 độ rộng; không tràn ngang, không chữ dưới 11px |
| Nhiễu với Quiet Fluency | Trung bình: luật “slop” có thể đánh dấu lựa chọn có chủ đích (`side-tab`, `nested-cards`) | Cao: 12 FAIL + 20 REFLEX khi quét mã nguồn; 10 FAIL `33` báo svg thiếu `aria-hidden` dù mã đã đặt qua spread `{...base}`, 19 REFLEX `7b` phạt màu trắng `#ffffff` đang dùng, 1 FAIL `20` đòi “Hallmark stamp”, 1 FAIL `24a` theo quy ước spacing của Hallmark | Thấp: chỉ báo lỗi chuẩn, không phán thiết kế |
| Phụ thuộc và dung lượng | 1 package + engine tải sẵn 22 MB; dùng Chrome có sẵn | Script ~5.700 dòng + `puppeteer-core` 7,9 MB + Chrome; không có bản npm | 2 devDependency (~14 MB) + Chromium tải riêng (~650 MB cả headless shell); hoặc dùng Chrome có sẵn |
| Thời gian đo | Quét nguồn 1,67 giây; quét URL 3,4–4,0 giây/lần | Quét URL có render 3,97 giây; quét nguồn 0,17 giây | 3 viewport + khởi động trình duyệt: 4,68 giây tổng; 0,5–0,7 giây/viewport |
| Bảo trì | Package có phiên bản, nhưng luật và engine đổi thường xuyên | Không có bản phát hành npm; phải tự cập nhật bản chép, luật “house rule” gắn với Hallmark | API ổn định, có phiên bản; phải tự viết và bảo trì script kiểm tra bổ sung |
| Giấy phép | Apache-2.0 | MIT (repo), nhưng `sloplint` npm đã bị unpublish ngày 02/06/2026 | MPL-2.0 (axe-core) + Apache-2.0 (Playwright) |

### Kết quả chạy thử chi tiết

| Lệnh | Kết quả |
| --- | --- |
| `npx impeccable@4.8.2 detect apps/web/src --json` | 1 warning `side-tab` tại `styles.css:1157`; thoát mã 2 |
| `npx impeccable@4.8.2 detect http://127.0.0.1:4173/ --viewport {1280x800,390x844,320x800} --json` | Mỗi lần 1 warning `nested-cards`; 390 còn advisory `straggler`; thoát mã 2 |
| `node skills/hallmark/scripts/sloplint.mjs --url http://127.0.0.1:4173/ --render --json` | 1 FAIL `58`, 1 WARN `77`; 5 ảnh chụp; thoát mã 1 |
| `node skills/hallmark/scripts/sloplint.mjs apps/web/src --json` | 12 FAIL, 20 REFLEX, 6 WARN; thoát mã 1 |
| `@axe-core/playwright` 4.14.0 + `playwright-core` 1.65.0, 3 viewport | 1 serious `label-content-name-mismatch` (1 node) ở cả 3; không tràn ngang; không chữ dưới 11px |

Ảnh chụp và JSON chỉ nằm trong `/tmp`, không đưa vào repo.

## Quyết định

**Chọn `axe-core` + Playwright** làm kiểm tra giao diện đã render trong CI. Lý do:

1. Đúng phạm vi issue: chạy trên trang đã render ở đúng 320/390/1280, bắt được tương phản; hai lỗi còn lại (tràn ngang, cỡ chữ) chỉ cần thêm hai phép đo ngắn, không phải thêm công cụ.
2. Tín hiệu ít nhiễu và có chuẩn đối chiếu (WCAG), phù hợp để chặn PR; không phạt các lựa chọn thiết kế có chủ đích như `sloplint` hay `impeccable`.
3. Có phiên bản rõ ràng, không phải chép mã từ repo khác; bộ kiểm tra còn dùng lại được cho kiểm thử giao diện sau này.

Ghim phiên bản:

- `@axe-core/playwright` `4.14.0` (kéo `axe-core` `~4.14.0`).
- `playwright` `1.65.0`; chạy `pnpm exec playwright install chromium` để lấy đúng bản Chromium 1254 (Chrome for Testing 158.0.8127.18). Không dùng `@latest`.
- Node theo `.node-version` của repo (24.x).

Phạm vi và mức chặn:

- Viewport: 320x800, 390x844, 1280x800; device scale factor 1.
- Luật axe chặn: WCAG 2.0/2.1/2.2 mức A/AA (`wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa`) có impact `critical` hoặc `serious`.
- Kiểm tra bổ sung chặn: `document.documentElement.scrollWidth > window.innerWidth + 1`; chữ chức năng hiển thị có `font-size` dưới 11px.
- Không chặn: impact `moderate`/`minor`, luật best-practice, cảnh báo thẩm mỹ. Trang không tải được hoặc trình duyệt lỗi là P0, không được coi là đạt.
- Giai đoạn 1: job đặt `continue-on-error: true`, ghi baseline và sửa lỗi thật (trước mắt là `label-content-name-mismatch`). Giai đoạn 2: bỏ `continue-on-error`, chặn khi còn P0 — đã bật ở CHAKRA-108. Vì repo chưa bật được branch protection, “chặn” thực tế là job đỏ và workflow deploy production dùng lại `ci.yml` sẽ không chạy.

## Job CI và `pnpm check:ui`

Đề xuất thêm job `ui-check` vào `.github/workflows/ci.yml`, chạy song song job `quality`, chỉ khi PR không phải nháp (cùng điều kiện hiện có):

```yaml
ui-check:
  name: Rendered UI checks
  if: ${{ github.event_name != 'pull_request' || github.event.pull_request.draft == false }}
  runs-on: ubuntu-24.04
  timeout-minutes: 10
  continue-on-error: true   # giai đoạn 1; đã bỏ ở giai đoạn 2 (CHAKRA-108)
  steps:
    - checkout, setup-node, setup-pnpm như job quality
    - pnpm install --frozen-lockfile
    - pnpm exec playwright install --with-deps chromium
    - pnpm build
    - pnpm check:ui
```

- `pnpm check:ui` chạy `node scripts/check-ui.mjs`: dựng web đã build bằng `vite preview` ở cổng riêng, chờ HTTP 200, mở 3 viewport, chạy axe và hai phép đo, in bảng lỗi rồi thoát mã 1 nếu có P0.
- Dữ liệu giả lập: `page.route('**/api/**')` trả fixture cố định cho `/api/auth/me` và các API màn hình; không kết nối PostgreSQL, không gọi Gemini/STT/TTS, không dùng tài khoản hay bản chép lời thật. Giai đoạn đầu chỉ quét màn hình công khai (đăng nhập/đăng ký); màn hình sau đăng nhập cần fixture phiên giả và thuộc issue triển khai.
- Thời gian: đo trên máy 4,68 giây cho 3 viewport sau khi đã có trình duyệt; cộng build và cài Chromium. Ước tính 15–25 giây khi cache trình duyệt, 60–120 giây khi tải Chromium lần đầu. Cache `~/.cache/ms-playwright` theo khóa `playwright-1.65.0` để giữ job trong giới hạn 10 phút.
- Thay đổi tài liệu khi triển khai: thêm `pnpm check:ui` vào `README`/`AGENTS.md` nếu lệnh được chấp nhận; giữ nguyên bốn lệnh gốc.

Phạm vi fixture, timeout và phép đo hiện tại đã khác bản đề xuất; xem mục “Cập nhật sau triển khai — CHAKRA-86, CHAKRA-97 và CHAKRA-108”.

## Phương án không chọn

- **`impeccable`:** mạnh về luật thiết kế và biết `DESIGN.md`, nhưng mỗi lần chỉ quét một viewport, luật “slop” đánh dấu các lựa chọn có chủ đích của Quiet Fluency, và không thay thế kiểm tra a11y chuẩn. Có thể giữ làm công cụ chạy tay, không làm cổng CI.
- **`sloplint`:** quét 8 độ rộng trong một lần và có luật kiểm tra cả viền trường nhập (`40`), nhưng luật “house rule” của Hallmark xung đột với thiết kế hiện tại (màu trắng `#ffffff`, stamp bắt buộc, ngân sách hero), đọc JSX không theo prop spread nên báo nhầm 10 svg đã có `aria-hidden`, không có bản npm để ghim, và phải chép ~5.700 dòng mã. Chi phí xử lý nhiễu lớn hơn giá trị nhận được.

## Phần chưa kiểm chứng

- Chưa quét màn hình sau đăng nhập (Luyện tập, Lịch sử, ghi âm) vì cần tài khoản/fixture phiên giả; các màn hình này có thể có lỗi tương phản, tràn ngang hoặc cỡ chữ mà trang đăng nhập không có. **Đã bổ sung ở CHAKRA-97** — xem mục “Cập nhật sau triển khai”.
- Chưa chạy thử trên GitHub Actions: thời gian cài Chromium, cache và độ ổn định của runner chưa được đo; con số trên là ước tính từ máy cá nhân. **Đã chạy sau CHAKRA-86**; job từng chạm timeout 10 phút vì mirror apt chậm và đã nâng lên 20 phút ở CHAKRA-97.
- Hai phép đo tràn ngang và cỡ chữ chưa được viết thành mã; mới kiểm tra bằng script tạm. **Đã có trong `scripts/check-ui.mjs` từ CHAKRA-86.**
- `axe-core` không bao phủ hết WCAG và không đánh giá thẩm mỹ; kết quả “0 lỗi” không có nghĩa giao diện đẹp hoặc đúng thiết kế.
- Chưa kiểm tra khác biệt giữa Chrome 155 trên máy và Chromium 1254 (Chrome for Testing 158) do Playwright 1.65.0 tải; lần chạy thử dùng `playwright-core` 1.65.0 với Chrome có sẵn, không dùng trình duyệt đã ghim.
- Chưa theo dõi PR thật nào sau khi bỏ `continue-on-error` ở CHAKRA-108; độ ổn định của runner và apt mirror chỉ lộ ra ở các PR tiếp theo, nên cần ghi lại kết quả ít nhất một PR trước khi coi giai đoạn 2 là hoàn tất.
- `impeccable`/`sloplint` có thể đổi luật theo phiên bản; kết quả chạy thử chỉ đúng với phiên bản/commit ghi ở trên.

## Hệ quả

- Thêm 2 devDependency và một bước tải trình duyệt vào CI; đổi lại có cổng chặn cho ba lỗi đã nêu.
- Cần một issue triển khai riêng để thêm script, fixture, job và cập nhật tài liệu; ADR này không tự cho phép sửa mã.
- Kiểm tra tay trong `chakra-verify-change` vẫn giữ cho các trạng thái khó tự động hóa (lỗi mạng, phục hồi, focus, nội dung động).

## Cập nhật sau triển khai — CHAKRA-86, CHAKRA-97 và CHAKRA-108

Phương án đã được triển khai; mục này ghi phần thay đổi so với bản đề xuất, không thay đổi quyết định chọn `axe-core` + Playwright.

- **CHAKRA-86:** thêm `scripts/check-ui.mjs`, `pnpm check:ui`, job `Rendered UI checks` và fixture `/api/health` + `/api/auth/me` 401. Giai đoạn đầu chỉ quét màn đăng nhập.
- **CHAKRA-97 — phạm vi:** mở rộng quét 5 màn hình Đăng nhập, Trang chủ, Luyện tập, Lịch sử, Hồ sơ ở 320/390/1280 bằng điều hướng tab bar/rail thật. Thêm trạng thái rỗng, lỗi tải, ngoại tuyến, nhận xét sẵn sàng/đang tạo và lượt gửi lỗi; tổng 39 lượt mỗi lần chạy.
- **Fixture:** chuyển dữ liệu cố định sang `scripts/ui-fixtures.mjs`; có người dùng giả, chủ đề, danh sách phân trang, chi tiết buổi với lượt `replied`/`failed`/`transcribed`, tiến bộ và ghi chú. `scripts/check-ui.test.mjs` đối chiếu fixture với schema `@companion/shared`; không dùng tài khoản, bản chép lời, âm thanh hay PostgreSQL thật.
- **Phép đo thêm:** request tới `fonts.googleapis.com`/`fonts.gstatic.com` và font/ảnh trả mã lỗi hoặc tải thất bại. Trước khi chạy axe, script chờ animation ngắn kết thúc để tránh đọc tương phản giữa lúc phần tử đang mờ dần.
- **CI:** ở thời điểm CHAKRA-97 job còn ở giai đoạn 1 với `continue-on-error` nên chưa chặn PR; timeout là 20 phút sau sự cố mirror apt ở PR #105. Quyết định bỏ cờ giai đoạn 1 được chốt ở CHAKRA-108.
- **CHAKRA-108 — giai đoạn 2:** bỏ `continue-on-error` khỏi job `Rendered UI checks` sau khi `pnpm check:ui` đạt 39 lượt, 0 lỗi chặn trên `main` `e2d2580`. P0 giờ làm job đỏ, và vì `deploy-production.yml` gọi lại `ci.yml` rồi chỉ chạy `deploy` khi job này thành công nên deploy production cũng dừng. Chưa bật branch protection, nên “chặn” vẫn là job đỏ chứ chưa phải nút merge bị khóa. `scripts/check-ci-gate.test.mjs` giữ cả hai ràng buộc này khi chạy `pnpm test`.
- **Chưa tự động hóa:** thứ tự Tab/focus ring, `prefers-reduced-motion`, zoom 200%, i18n Việt/Anh, mic bị chặn và đang tải bản ghi. Axe không bao phủ toàn bộ WCAG và không đánh giá thẩm mỹ.

## Tham khảo

- [Issue CHAKRA-77](https://github.com/phanphongspvp/chakra/issues/77)
- [Impeccable — detector](https://impeccable.style/docs/detector)
- [Hallmark — gates](https://github.com/Nutlope/hallmark/blob/main/skills/hallmark/references/gates.md)
- [axe-core + Playwright](https://github.com/dequelabs/axe-core-npm/tree/develop/packages/playwright)
- [Playwright — browsers](https://playwright.dev/docs/browsers)
