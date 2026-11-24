# Kiến trúc — Ranh giới hệ thống và các giai đoạn triển khai

**Trạng thái:** Kiến trúc tổng thể đã duyệt; công cụ cụ thể và cấu trúc dữ liệu là đề xuất triển khai.

## Mô hình triển khai mục tiêu sau M1

```mermaid
flowchart TB
  User["PWA trên điện thoại/máy tính"] -->|HTTPS| Caddy["Caddy: web tĩnh và chuyển tiếp API"]
  CI["GitHub Actions: xác minh PR đã gộp"] -->|"SSH; VPS tự fetch và build ảnh"| VPS["VPS: Docker Compose"]
  subgraph VPS
    Caddy --> API["API Fastify"]
    API --> DB[("PostgreSQL; mạng Docker nội bộ")]
  end
  API -->|"khóa bí mật chỉ ở máy chủ"| STT["API nhận dạng giọng nói"]
  API --> LLM["API mô hình ngôn ngữ"]
  API --> TTS["API tạo giọng nói"]
  DB -. "sao lưu mã hóa ngoài máy chủ" .-> Store["Nơi lưu trữ bên ngoài"]
```

Máy chạy CI kiểm tra mã ở bên ngoài VPS; VPS tự build ảnh production từ mã nguồn đã fetch và không pull ảnh production từ registry. Một VPS không bảo đảm hệ thống vẫn hoạt động khi máy chủ đó gặp sự cố.

## Cấu trúc repo mục tiêu

```text
ai-speaking-companion/
├── apps/
│   ├── web/                 # React + Vite; file tĩnh, PWA (CHAKRA-39)
│   └── api/                 # Fastify; nghiệp vụ và điều phối AI ở giai đoạn sau
├── packages/
│   └── shared/              # Hợp đồng dữ liệu và schema không gây tác dụng phụ
├── compose.prod.yaml        # Caddy + API + PostgreSQL trên VPS (CHAKRA-12, ADR-004/008)
├── infra/
│   ├── compose.yaml         # PostgreSQL phát triển
│   ├── Dockerfile.api, Dockerfile.caddy, Caddyfile
│   └── scripts/             # deploy.sh, monitor.sh; script sao lưu ở CHAKRA-13
├── docs/
│   ├── product/
│   ├── architecture/
│   ├── decisions/
│   └── issues/
├── .github/
│   └── workflows/           # CI/build/triển khai ở các issue sau
├── AGENTS.md
├── pnpm-workspace.yaml
└── README.md
```

Với **M1-001**, chỉ triển khai `apps/web`, `apps/api`, `packages/shared`, công cụ workspace ở thư mục gốc và tài liệu nền tảng. Không thêm hạ tầng giả hoặc tuyên bố có hệ thống triển khai khi chưa hoạt động.

## Lưu trữ ban đầu — CHAKRA-8

Backend có lớp lưu trữ người dùng trong `apps/api/src/db/`; schema và migration Prisma trong `apps/api/prisma/`, còn 9 migration SQL cũ trong `apps/api/migrations/` được giữ làm lịch sử/fixture. PostgreSQL phát triển chạy bằng `infra/compose.yaml`; CI dùng database tạm. [ADR-002](../decisions/ADR-002-postgresql.md) mô tả lựa chọn ban đầu; Giai đoạn 1 của [ADR-009](../decisions/ADR-009-cloudflare-supabase-prisma.md) đã thay lớp dữ liệu bằng Prisma trong mã nguồn (chưa deploy production).

## LLM cho hội thoại văn bản — CHAKRA-16

Backend gọi LLM qua giao diện `ConversationProvider`; nhà cung cấp đầu tiên là Gemini 2.5 Flash-Lite ([ADR-005](../decisions/ADR-005-gemini-llm.md), đề xuất thay đổi so với blueprint 5.2, chờ review). Hạn mức được giữ chỗ và commit trước mỗi lần gọi; kết quả chưa xác định không bao giờ tự thử lại.

## STT cho lượt ghi âm — CHAKRA-17

Trình duyệt ghi âm bằng MediaRecorder và gửi file nhị phân kèm `(sessionId, turnId)` ổn định; backend kiểm tra MIME/chữ ký/dung lượng/thời lượng khai báo, giữ chỗ hạn mức trong `stt_usage`, gọi lớp `SttProvider` rồi lưu bản chép lời vào `conversation_turns` với trạng thái `transcribed` trước khi tiếp tục LLM. Chọn Gemini audio và các giới hạn ở [ADR-006](../decisions/ADR-006-gemini-stt.md); hợp đồng và chống trùng ở [VOICE-TURNS](VOICE-TURNS.md). Âm thanh chỉ ở file tạm, bị xóa sau xử lý và quét dọn định kỳ; không lưu lâu dài, không ghi vào log.

## TTS cho câu trả lời — CHAKRA-18

Giao diện hiện câu trả lời văn bản ngay và chỉ tạo giọng nói khi người dùng bấm **Phát**; không tự phát. Backend kiểm tra chủ sở hữu lượt, dùng lại file WAV còn hạn (mặc định 24 giờ) hoặc giữ chỗ hạn mức trong `tts_usage` rồi gọi lớp `TtsProvider`. Chọn Gemini TTS và các giới hạn ở [ADR-007](../decisions/ADR-007-gemini-tts.md); hợp đồng, trạng thái và cách dọn file ở [SPEECH](SPEECH.md). TTS không gọi lại STT/LLM, không tạo lượt mới; kết quả chưa xác định không bao giờ tự thử lại. Câu ví dụ của nhận xét cuối buổi dùng cùng cơ chế với bảng `feedback_speech_usage` và chung hạn mức TTS ([ADR-011](../decisions/ADR-011-feedback-example-speech.md)).

## Triển khai production — CHAKRA-25

`main` là nhánh phát triển: PR vào `main` chạy kiểm tra nhưng không build/deploy production. `release-prd` là nhánh production và chỉ nhận gộp từ `main`. Khi gộp vào `release-prd`, workflow `Deploy production` xác minh commit đến từ PR đã gộp, chạy lại `Quality checks` trên đúng commit, rồi SSH vào VPS chạy `infra/scripts/deploy.sh` tại `DEPLOY_PATH` (mặc định `/opt/chakra`). VPS tự fetch `origin/release-prd`, build hai ảnh Docker tại chỗ với thẻ `sha-<12 ký tự>`, cập nhật container, kiểm tra health và tự quay lại ảnh/compose trước nếu lỗi. Chi tiết ở [ADR-008](../decisions/ADR-008-automatic-production-deploy.md); phần còn lại của mô hình VPS giữ theo [ADR-004](../decisions/ADR-004-vps-deployment.md).

Repo private trên GitHub Free không bật được branch protection, nên job `Verify release source` là lớp chặn deploy từ push trực tiếp và từ `workflow_dispatch` sai nhánh/sai commit; nó chỉ chấp nhận commit của PR đã gộp từ `main` vào `release-prd`. Workflow deploy còn chạy lại `Quality checks` trên đúng commit trước khi SSH. Guard không chặn việc ghi lên nhánh. Nếu nâng GitHub Pro, bật thêm bảo vệ nhánh với required check `Quality checks`.

## Định hướng chuyển stack — CHAKRA-59 (đã duyệt; Giai đoạn 1 đã triển khai trên máy)

Mô hình production hiện tại: web tĩnh ở Cloudflare Pages (`app.fanfong.cloud`); một VPS chạy Caddy chỉ reverse proxy API (`api.fanfong.cloud`) và API Fastify + Prisma; PostgreSQL ở Supabase managed, API kết nối qua session pooler có TLS. Cloudflare quản lý DNS/TLS và đứng trước cả web và API. Chi tiết ở [ADR-009](../decisions/ADR-009-cloudflare-supabase-prisma.md).

Giai đoạn 1–3 đã deploy production ngày 07/11/2026: Prisma thay `pg`, database Supabase (bắt đầu trống, dữ liệu cũ chỉ là test), web sang Cloudflare Pages, Caddy chỉ còn API. Cloudflare Free dùng managed rules mặc định, rate limit 6 request/10 giây/IP cho đăng nhập và bypass cache API. Supabase Free không có scheduled backup/PITR; người dùng đã chấp nhận rủi ro cho dữ liệu cá nhân. Chưa diễn tập rollback database; service `postgres` vẫn giữ. Các mục triển khai, ADR-002/004/008 và blueprint 6.1–6.2 mô tả lịch sử hoặc phần chưa thay thế.

## Giao diện dùng chung — CHAKRA-41, CHAKRA-90

`apps/web` dùng một **app shell** (header 56px và bottom navigation 68px trên mobile; rail trái 240px từ 1024px) với bốn mục giữ nguyên thứ tự Trang chủ/Luyện nói/Lịch sử/Hồ sơ (CHAKRA-90). Điều hướng vẫn bằng state React (`Screen` trong `apps/web/src/app/navigation.ts`), không thêm thư viện router: app đồng bộ `Screen` với History API nên mỗi màn hình có đường dẫn cố định `/`, `/practice`, `/history`, `/profile` (CHAKRA-111). Mở trực tiếp, tải lại trang và back/forward giữ đúng màn hình; URL lạ quay về Trang chủ; đường dẫn chỉ chứa tên màn hình, không có token, username hay mã buổi luyện. Người chưa đăng nhập vẫn thấy màn đăng nhập và giữ URL đã mở để vào đúng màn hình sau khi đăng nhập. Phiên đăng nhập nằm trong `useSession` ở cấp app để mọi màn hình dùng chung.

Design token tập trung ở `apps/web/src/styles/styles.css`, lấy từ `docs/design/DESIGN.md`; `pnpm check:design` báo lỗi khi token trong mã lệch tài liệu hoặc khi mã dùng màu/font literal ngoài `:root`. Hệ Warm Paper dùng Inter cho giao diện và Source Serif 4 cho câu trả lời AI/câu ví dụ; cả hai font tự host trong `apps/web/public/fonts` và khai báo ở `apps/web/src/styles/fonts.css`, không gọi Google Fonts khi chạy. Bộ mockup trong `mockup/` là nguồn tham chiếu bố cục và token. Mã nguồn web chia theo vai trò: `app/`, `screens/`, `components/`, `hooks/`, `lib/`, `i18n/`, `styles/`, kiểm thử nằm cạnh file tương ứng. Giao diện chỉ hiển thị dữ liệu thật từ API, dùng trạng thái rỗng thay cho số liệu mẫu trong mockup. Gợi ý tăng dần và góp ý cuối buổi đã có từ CHAKRA-36/37, lịch sử/ghi chú/tiến bộ từ CHAKRA-38; PWA có từ CHAKRA-39.

## Trang chủ — CHAKRA-91

`HomeScreen` giữ nguyên dữ liệu từ `GET /topics/today` và `GET /conversations?limit=3`; không thêm trường API hay số liệu mẫu. Mobile là một cột: lời chào, thẻ chủ đề hôm nay (nhãn, **Trình độ** lấy từ `Topic.level`, tiêu đề, mô tả, hai nút pill) và khối **Gần đây** với tối đa ba buổi. Từ 1024px, `.home-layout` dùng hai cột trong main (cột trái co giãn, cột phải rộng 380px ở 1280px và co tối thiểu 280px sát ngưỡng, gap 56px, padding main 40×56) và cột **Gần đây** nằm bên phải. Số buổi lấy `total` của API; số thứ tự của mỗi dòng là `total - index` nên vẫn đúng khi chỉ tải trang đầu. Ba trạng thái đều có chữ và hành động: đang tải, rỗng (nút **Bắt đầu buổi đầu tiên**, khóa khi chưa có chủ đề) và lỗi (nút **Thử lại**). Rail và header do app shell đảm nhiệm, Trang chủ không lặp lại.

## Luyện tập trên mobile — CHAKRA-92

`ConversationPanel` vẫn dùng các API hội thoại hiện có; chỉ đổi bố cục và cách trình bày. Khi màn Luyện tập mở, `App` gắn `app-shell-practice`/`app-main-practice` để khung cao đúng phần còn lại của màn hình (`100dvh`, fallback `100vh`; viewport có `interactive-widget=resizes-content` cho bàn phím trên Chrome Android). `.practice` là cột flex gồm `.practice-head` (không cuộn), `.practice-body` (`overflow-y: auto`, chứa bong bóng hội thoại, góp ý và ghi chú) và `.practice-dock` (không cuộn, nền trắng bo 28 ở góc trên, nằm trên tab bar). Nhờ vậy nút **Nhấn để nói** và ô nhập luôn thấy ở 320/390 mà không phải cuộn; đổi buổi, tạo buổi, tải lại và kết thúc đều khóa đúng nút khi đang tải/ghi/gửi.

Đầu màn hiện dòng `Buổi {n} · {ngày} · {trạng thái}`, tiêu đề thật của buổi (ưu tiên `topicTitle` đã lưu), chip chọn buổi 36 mở danh sách buổi đã tải (đóng bằng Escape, trả focus về chip), nút `+` tạo buổi mới và nút tải lại 44, cùng nút **Kết thúc** pill 40. Người học thấy bubble trắng 14; câu AI là chữ Source Serif 4 19/1.6. Mỗi lượt AI đã trả lời có hàng phát: nút tròn 44, waveform và thời lượng `m:ss`. Khi người dùng bấm **Phát**, trình duyệt tải WAV từ backend rồi giải mã bằng Web Audio để lấy biên độ và thời lượng thật; nếu chưa tải hoặc không giải mã được thì hiện thanh tiến trình đơn giản và không hiện thời lượng. Không tạo TTS trước khi người dùng bấm Phát và không đổi hợp đồng STT/TTS.

Từ CHAKRA-143, bảng nhập mobile thu gọn được thành thanh cao khoảng 72px chỉ còn nút mic, chữ **Nhấn để nói** và nút mở rộng; nút thu gọn nằm cạnh hai chip. Lựa chọn lưu bằng `localStorage` khóa `chakra.practice-dock-collapsed` (mặc định mở rộng), focus giữ trên nút thu gọn/mở rộng sau khi đổi trạng thái. Bảng tự mở rộng và ẩn nút thu gọn khi đang ghi âm, đang tải bản ghi, có bản ghi chờ gửi, lỗi micro/âm thanh hoặc có cảnh báo thao tác; desktop không đổi.

Từ CHAKRA-144, **Kết thúc** chỉ hiện khi buổi đã có ít nhất một lượt trả lời; buổi chưa có lượt hiện lời nhắc `Gửi câu trả lời đầu tiên để có thể kết thúc buổi.` thay vì nút, cả trên đầu màn lẫn băng nhắc tới mốc thời lượng. Nút `+`/`Buổi mới` hỏi xác nhận khi buổi đang mở đã có lượt hoặc ô nhập có bản nháp (`needsNewSessionConfirm`), nói rõ buổi cũ vẫn mở; **Hủy** không gọi API và giữ bản nháp, **Xác nhận** tạo đúng một buổi. Trong 1 giây sau khi tạo (`NEW_SESSION_COOLDOWN_MS`), nút tạo bị khóa và hàm tạo kiểm tra lại nên bấm lặp không gửi thêm `POST /conversations`. Màn nhận xét ở mọi trạng thái (`done`, `failed`, `unknown`, `pending`, dữ liệu cũ rỗng) có **Buổi mới** cạnh **Xem lại hội thoại** và **Ghi chú của buổi**. Bảng ghi chú của màn nhận xét nằm trong luồng nội dung: `.dock-popover.note-popover-page` đặt sau `.dock-popover` nên giữ `position: static`, nút mở full-width cao 44 và bảng tự cuộn vào vùng nhìn khi mở. Không đổi API, hợp đồng dữ liệu hay hạn mức.

Hai chip **Gợi ý** và **Ghi chú** mở popover neo trên bảng nhập nên panel không cao thêm; gợi ý vẫn chỉ là trạng thái cục bộ và ghi chú giữ nguyên API `PUT`/`DELETE`. Ô nhập giới hạn hiển thị 1000 ký tự (nhỏ hơn giới hạn 2000 của `sendTurnSchema`) và giữ nguyên lượt gửi, chống trùng và xử lý lỗi. Bố cục ba cột desktop thuộc issue riêng.

## Luyện tập trên desktop — CHAKRA-95

Từ 1024px, `ConversationPanel` gọi `useIsDesktopLayout` để chỉ render **một** bố cục, tránh hai bộ điều khiển trùng trong cây truy cập. `PracticeSessions` là cột trái 240px, `PracticeHeader`/`PracticeBody`/`PracticeDock` nằm trong cột giữa co giãn, còn `PracticeSide` chứa gợi ý và ghi chú ở cột phải 300px. Từ 1280px, `.practice-layout` dùng đúng `240px / minmax(0, 1fr) / 300px`, gap 40px và padding main 40×56; từ 1024 đến 1279px, ba cột thu còn `200px / 1fr / 240px`, gap 24px và padding 32×24 để vẫn dùng được cạnh rail 240px mà không tràn ngang. Dưới 1024px giữ nguyên bố cục mobile của CHAKRA-92.

- **Cột buổi:** `GET /conversations` trang đầu được đặt vào state ngay khi trả về nên lỗi đọc chi tiết không làm mất danh sách. Buổi đang mở có nền trắng và ring 1px `--color-line`; nút **Tải thêm buổi cũ** đọc trang kế bằng `nextCursor`, lỗi tải thêm chỉ hiện cảnh báo và giữ các buổi đã tải. Chọn buổi vẫn dùng `readConversation`, giữ bản nháp và khóa danh sách khi thao tác khác đang chạy.
- **Cột hội thoại:** tiêu đề chủ đề 26/600, hai nút pill 40 **Buổi mới** và **Kết thúc**, nút tải lại icon 44. Chỉ `.practice-body` cuộn trong phần còn lại; thẻ nhập rộng tối đa 640 gồm cụm ghi âm, label, textarea 3 dòng, bộ đếm và nút **Gửi** nên không đẩy composer ra ngoài màn hình.
- **Cột phụ:** gợi ý tĩnh hiện mức từ vựng và mở thêm cấu trúc câu/câu trả lời mẫu; ghi chú luôn mở trong thẻ và vẫn dùng `PUT`/`DELETE` như bảng nổi mobile. Không có lời gọi AI/TTS khi mở hai mục này.
- **Trạng thái:** ngoại tuyến, lỗi tải, gửi lượt thất bại và màn nhận xét cuối buổi dùng lại các thành phần của CHAKRA-92/93 trong bố cục ba cột; khi lỗi tải, cột giữa có cảnh báo và nút tải lại, cột buổi đã tải vẫn còn. Thứ tự bàn phím là rail → danh sách buổi → điều khiển hội thoại → composer → cột phụ.

Không thay đổi hợp đồng API, logic chống trùng, STT/TTS hay dữ liệu buổi học.

## Trạng thái luyện tập và nhận xét cuối buổi — CHAKRA-93

Màn Luyện tập chỉ hiện **một** trạng thái tại một thời điểm; không đổi API hội thoại, STT/TTS hay logic chống trùng.

- **Ngoại tuyến:** băng đầu màn có icon và câu `Bạn đang offline…`; meta ghi `Đang offline`; cụm ghi âm chuyển sang `Ghi âm đang tắt`; ô gõ và nút gửi bị khóa nhưng nội dung cũ vẫn đọc được. Có mạng lại thì bỏ băng và mở điều khiển, không tự gửi. Thông báo ngoại tuyến toàn ứng dụng tắt riêng trên màn Luyện tập để không lặp.
- **Gửi lượt thất bại:** lỗi nằm ngay dưới nội dung người dùng trong bản chép lời; bảng nhập chuyển sang nút **Gửi lại lượt này** và ghi chú `Hoặc ghi âm lại bằng micro.` Lượt `failed` đã lưu tự mở chế độ gửi lại đúng `turnId` cũ; micro vẫn dùng được để ghi lượt mới. Lỗi quota hiện thông điệp riêng, `unknown` vẫn không gửi lại cùng ID.
- **Đang tải bản ghi:** spinner, `Đang tải bản ghi lên…`, `Bước 1/2…`, nút **Hủy** abort request và câu nhắc ô gõ/nút ghi âm tạm tắt.
- **Micro bị chặn:** thẻ viền đỏ `Chưa dùng được micro.` kèm hướng dẫn theo `denied`/`missing`/`unsupported`/`failed` và nút **Thử lại**; ô gõ và nút gửi vẫn hoạt động.
- **Nhận xét cuối buổi:** khi buổi đã kết thúc (hoặc vừa bấm kết thúc), màn chuyển sang chế độ xem riêng với tiêu đề `Nhận xét buổi nói`, meta `Đã kết thúc`, không còn bảng nhập. Trạng thái `done` hiện `Nhận xét đã sẵn sàng`, mục **Điều nên luyện trước**, câu ví dụ bằng Source Serif 4 kèm hàng phát giống lượt AI (CHAKRA-96, [ADR-011](../decisions/ADR-011-feedback-example-speech.md)), nút **Xem lại hội thoại**, **Buổi mới** và **Ghi chú của buổi**. Hàng phát chỉ gọi `POST /conversations/:sessionId/feedback/speech` khi người dùng bấm, thời lượng chỉ hiện sau khi đã tải WAV; lỗi hiện thông báo theo mã và vẫn giữ nút. `pending` có spinner và hướng dẫn xem trong Lịch sử; `failed` chỉ cho **Thử lại** khi `retryable`; `unknown` chỉ cho **Tải lại để kiểm tra** và không tự gọi lại endpoint gây phí. Từ CHAKRA-144, cả ba nhánh và nhánh dữ liệu cũ thiếu nhận xét đều giữ khối hành động này, nên buổi kết thúc rỗng vẫn tạo được buổi mới. Nút kiểm tra dùng lại `end` idempotent, không tạo nhận xét thứ hai.

`PracticeBody`, `PracticeDock`, `PracticeFeedback` và `useSpeechPlayback` tách khỏi `ConversationPanel` để mỗi phần giữ một trách nhiệm; đổi buổi vẫn xóa âm thanh đã tải và giữ bản nháp như trước.

## Thời lượng buổi và đồng hồ phiên — CHAKRA-118

`conversations.duration_minutes` (nullable, 2/5/10/15) lưu thời lượng mục tiêu của buổi; buổi cũ `NULL` được API đọc thành 5 phút. `POST /conversations` nhận `durationMinutes` (thiếu thì 5) và trả lại trong tóm tắt, danh sách và chi tiết buổi; không có endpoint cập nhật thời lượng. Thẻ chủ đề ở Trang chủ có nhóm radio **Thời lượng buổi** (mặc định 5) và vẫn chỉ 5/10/15; lựa chọn do `App` giữ và dùng lại cho nút **Buổi mới** trong màn Luyện tập. Giá trị 2 phút chỉ dành cho thẻ quay lại ở mục dưới.

## Buổi quay lại sau thời gian nghỉ — CHAKRA-121

Trang chủ đọc `GET /progress` và chỉ hiện thẻ **Quay lại nhẹ nhàng** khi `lastPracticedAt` cách hôm nay ít nhất 3 ngày theo ngày UTC, cùng quy ước với phần tiến bộ. Chưa có lần luyện nào, mới luyện trong vòng chưa đủ 3 ngày, hoặc đã bỏ qua trong ngày thì không hiện. Chủ đề ưu tiên chủ đề của buổi gần nhất trong ba buổi Trang chủ đã tải; buổi đó không có chủ đề thì dùng chủ đề hôm nay. Bấm bắt đầu dùng đúng `POST /conversations` với `durationMinutes: 2` rồi mở màn Luyện tập; không thêm endpoint hay cơ chế AI mới, và buổi quay lại được lưu/hiện như mọi buổi khác. Lựa chọn **Bỏ qua hôm nay** chỉ lưu ngày UTC trong `localStorage` (`chakra.comebackSkippedOn`), không phải dữ liệu học tập và không đồng bộ giữa thiết bị. Thẻ không hiện streak, số ngày nghỉ hay điểm số.

## Nhắc học qua email — CHAKRA-134

`user_accounts.email` có hai nguồn: email do chủ hệ thống gán bằng `pnpm account:email <username> <email>` cho nhắc học (không dùng đăng nhập/khôi phục), và email `@gmail.com` do người dùng tự đăng ký + xác minh OTP (dùng để đăng nhập và nhắc học). Mặc định `users.reminder_enabled = false`; chỉ bật khi người dùng tự bấm trong Hồ sơ và tài khoản đã có email, lưu `reminder_consent_at`. `GET/PATCH /reminders` trả `{ enabled, hour, timezone, email }`; PATCH nhận `{ enabled, hour?, timezone? }`, bật khi thiếu email trả 409 `email_missing`, giờ 08–20 hoặc múi giờ IANA sai trả 400. Từ CHAKRA-149 không còn endpoint `/preferences` vì mức thuộc buổi, không phải tùy chọn tài khoản.

Mỗi người nhận tối đa một email trong ngày địa phương, khóa bằng UNIQUE `reminder_deliveries(user_id, local_date)`. Bộ gửi chạy cron VPS mỗi 15 phút và chỉ gửi trong khung 08:00–20:59 giờ địa phương (giờ yên tĩnh 21:00–08:00), khi ngày đó chưa có buổi luyện có ít nhất một lượt (`conversations.created_at` hoặc `ended_at`, cùng quy ước `GET /progress`), chưa có bản ghi gửi và tài khoản đang bật. `conversation_turns` không có cột thời gian nên buổi bắt đầu hôm trước và tiếp tục hôm nay có thể không được tính. Không gửi bù khi lỡ giờ.

Bản ghi `sending` được chèn trước khi gọi provider Resend; lỗi/timeout ghi `failed` và không tự thử lại, nên một lần nhắc có thể bị mất nhưng không gửi trùng. Link hủy trong email dùng token ngẫu nhiên, chỉ lưu SHA-256; `POST /reminders/unsubscribe` không cần phiên, hỗ trợ one-click và chỉ tắt đúng tài khoản. Nội dung là câu chung, không có bản chép lời, ghi chú, chủ đề hay tiến bộ; log chỉ đếm `due/sent/failed/skipped`. Chi tiết quyết định và giới hạn ở [ADR-012](../decisions/ADR-012-email-reminders.md).

## Mức CEFR của buổi — CHAKRA-149

`conversations.level` (`A1`/`A2`/`B1`, `NOT NULL` với CHECK) lưu mức của từng buổi; `POST /conversations` lấy mức từ chủ đề đã chọn (`Topic.level`) và mặc định `A1` khi không suy được. Mức thuộc buổi, không có cột trên `users`: buổi mới luôn bắt đầu lại theo chủ đề. `PATCH /conversations/:sessionId/level` kiểm tra chủ sở hữu, idempotent, chỉ nhận buổi chưa kết thúc (409 nếu đã kết thúc) và chỉ cập nhật một cột: không tạo lượt, không sửa bản chép lời, không gọi LLM/TTS, không đổi hạn mức. Mức đã chọn được thêm vào chỉ dẫn hệ thống của lượt AI kế tiếp; lượt đã trả lời giữ nguyên. Đầu màn Luyện tập có nhóm ba nút **A1/A2/B1** với `aria-pressed`, khóa khi đang lưu và ẩn khi buổi đã kết thúc. Migration CHAKRA-149 thêm cột này, backfill buổi cũ theo chủ đề rồi xóa `conversations.difficulty`, `conversations.auto_difficulty_hold_until` và `users.auto_difficulty`; quyết định ở [ADR-014](../decisions/ADR-014-cefr-level-selection.md).

## Đổi chủ đề trong buổi — CHAKRA-133

`PATCH /conversations/:sessionId/topic` đổi chủ đề của buổi đang mở thay vì tạo buổi mới; chỉ cập nhật `conversations.topic` và `topic_title`, kiểm tra chủ sở hữu, idempotent, trả 409 khi buổi đã kết thúc. Không tạo lượt, không sửa bản chép lời/ghi chú/góp ý, không gọi LLM/TTS/STT, không đổi hạn mức và không cần migration. Lượt AI kế tiếp và bộ nhớ ghi chú CHAKRA-132 dùng chủ đề mới; góp ý cuối buổi theo chủ đề lúc kết thúc, và lịch sử hiển thị chủ đề cuối cùng. Đầu màn Luyện tập có nút **Đổi chủ đề** cạnh bộ chọn mức, mở hộp xác nhận nêu rõ lượt/ghi chú/bản nháp và mức đang luyện vẫn giữ nguyên; hủy không gọi API. Chi tiết ở [TEXT-CONVERSATIONS](TEXT-CONVERSATIONS.md).

Màn Luyện tập hiện đồng hồ `Đã luyện m:ss / m:ss` ngay dưới đầu màn. Mốc bắt đầu của buổi đang mở được lưu theo tab ở `sessionStorage` (`chakra.practice.started.<mã buổi>`), nên tải lại trang vẫn giữ thời gian đã luyện; mở buổi cũ từ Lịch sử bắt đầu tính từ lúc mở trong tab đó. Khi tới mốc, băng nhắc trong màn (không phải modal) hiện **Tiếp tục** và **Kết thúc**. Đang ghi âm hoặc đang tải bản ghi thì lời nhắc được hoãn tới khi lượt kết thúc; không có thao tác nào bị chặn. **Tiếp tục** ẩn băng và hiện phần `Vượt mốc m:ss`; **Kết thúc** dùng lại hộp xác nhận và luồng kết thúc/góp ý hiện có. Trạng thái đã chọn Tiếp tục chỉ nằm trong phiên hiện tại; tải lại trang có thể hiện lại lời nhắc nhưng không ảnh hưởng dữ liệu buổi. Server không tự kết thúc và không chặn gửi lượt sau mốc, nên đồng hồ chỉ là hiển thị phía trình duyệt và không thêm log dữ liệu người dùng.

## Dịch câu AI sang tiếng Việt — CHAKRA-119

Blueprint 2.4 có thêm nút **Dịch** cho từng câu trả lời của AI. `POST /conversations/:sessionId/turns/:turnId/translation` kiểm tra chủ sở hữu và chỉ đọc câu AI đã lưu trước khi gọi LLM; bản dịch nằm ở bảng `conversation_translations` theo khóa `(session_id, turn_id)` và được trả trong `translation` của mỗi lượt ở `GET /conversations/:sessionId`, nên mở lại buổi không gọi LLM lần nữa. Hạn mức và token dùng chung `llm_usage` với hội thoại: giữ chỗ trước khi gọi, chốt sau; lỗi bị từ chối rõ ràng được thử lại, còn timeout/phản hồi không dùng được là `unknown` và không tự gọi lại. Dịch không tạo lượt, không sửa bản chép lời, không đổi góp ý và không dịch câu của người học. Giao diện chỉ gọi khi người học bấm, có trạng thái đang dịch/lỗi/hết hạn mức và nút ẩn/hiện; bản dịch dùng `lang="vi"` và không đi qua từ điển giao diện.

## Lịch sử và Hồ sơ — CHAKRA-94

`HistoryScreen` và `ProfileScreen` chỉ đổi cách trình bày; hợp đồng `GET /progress`, `GET /conversations`, `GET /health`, luồng đăng xuất và chính sách riêng tư không đổi.

- **Lịch sử:** tiêu đề `Lịch sử luyện nói` dùng token 26px (desktop 34px). Bốn số liệu thật từ `PracticeProgress` (buổi đã kết thúc, tổng lượt, ngày luyện, lần gần nhất) dùng chữ số 40px, xếp 2×2 trên mobile và 4 cột từ 1024px; câu giải thích nói rõ đây là số lần luyện tập, không phải trình độ CEFR hay đánh giá phát âm. Mỗi buổi là một hàng có tiêu đề chủ đề 17/500 (không còn nhãn `Buổi {n}`), metadata `{ngày ngắn} · {số lượt} · {trạng thái}`, dòng `Nhận xét: …` và nút **Mở** pill (44px mobile, 40px desktop). Ở 320px, giá trị ngày của số liệu dùng cỡ 26px để không xuống dòng; các số đếm vẫn 40px. Từ 1024px hàng chuyển thành lưới rộng với cột ngày/lượt/trạng thái/nhận xét, nút **Tải thêm buổi cũ** co theo nội dung.
- **Hồ sơ:** khối tài khoản gồm avatar 56px, username 26/600 và dòng `Tài khoản do chủ hệ thống cấp.`; nút **Đăng xuất** primary full width giữ trạng thái đang xử lý và lỗi. Mục **Kết nối** hiện đúng ba trạng thái của `useApiHealth` (đang kiểm tra/đã kết nối/không khả dụng), câu mô tả và nút **Kiểm tra lại** outline 40px. Mục **Quyền riêng tư** giữ nội dung đã duyệt hiện có; không đưa câu chờ `[Nội dung chính thức do chủ hệ thống cung cấp]` của mockup vào sản phẩm. Nội dung desktop giới hạn 40rem thay vì kéo hết chiều rộng.
- **Trạng thái:** Lịch sử giữ hành vi tải/rỗng/lỗi và lỗi tải thêm; khung số liệu lỗi không chặn danh sách. Các nút đều là phần tử điều khiển gốc nên dùng được bằng bàn phím.

## Kiểm chứng giao diện đã render — CHAKRA-97

`pnpm check:ui` là cổng kiểm tra giao diện sau khi build, chạy `vite preview` ở cổng 4173 và điều khiển Chromium bằng Playwright. Lệnh không kết nối API, PostgreSQL hay nhà cung cấp AI; mọi phản hồi đến từ `scripts/ui-fixtures.mjs`.

- **Phạm vi:** 5 màn hình Đăng nhập, Trang chủ, Luyện tập, Lịch sử, Hồ sơ; điều hướng bằng tab bar/rail thật, thêm kịch bản mở trực tiếp URL của từng màn hình sau đăng nhập. Mỗi độ rộng 320/390/1280 quét thêm trạng thái rỗng, lỗi tải, ngoại tuyến, nhận xét sẵn sàng/đang tạo, ghi chú cuối buổi (có và chưa có nội dung), tạo buổi mới (hủy giữ nháp, xác nhận một lần), lượt gửi lỗi, đang tải bản ghi, mic bị chặn, bản dịch tiếng Việt, đổi chủ đề trong buổi, chọn thời lượng, thẻ quay lại, nhắc tới mốc, màn Đăng ký, Nhập mã xác minh và Tạo mật khẩu (CHAKRA-148), tổng 98 lượt.
- **Fixture:** người dùng giả, chủ đề cố định, danh sách có `nextCursor`/`total`, chi tiết buổi có lượt `replied`/`failed`/`transcribed`, tiến bộ, ghi chú và các trạng thái nhận xét. Fixture được kiểm tra bằng chính schema trong `@companion/shared` qua `scripts/check-ui.test.mjs`, nên lệch hợp đồng làm `pnpm test` thất bại trước khi mở trình duyệt. Không dùng tài khoản, bản chép lời hay âm thanh thật.
- **Phép đo:** axe-core WCAG 2.0/2.1/2.2 A/AA với impact critical/serious, tràn ngang, chữ chức năng dưới 11px, request tới `fonts.googleapis.com`/`fonts.gstatic.com`, font/ảnh trả mã lỗi hoặc tải thất bại. Mỗi màn hình được chờ animation ngắn kết thúc trước khi đo để tương phản không bị đọc giữa lúc mờ dần.
- **CI:** job `Rendered UI checks` chạy sau khi cài Chromium, timeout 20 phút. Từ CHAKRA-108 job ở giai đoạn 2: không còn `continue-on-error`, P0 làm job đỏ và `Deploy production` gọi lại workflow này chỉ chạy khi job đạt.
- **Chưa tự động hóa:** thứ tự Tab và focus ring, `prefers-reduced-motion`, zoom 200%, i18n Việt/Anh vẫn kiểm tra tay. Trạng thái đang tải bản ghi và mic bị chặn đã tự động hóa bằng stub `getUserMedia` (stream tổng hợp từ WebAudio) và giữ request tải bản ghi không phản hồi; chất lượng âm thanh thật vẫn kiểm tra tay. Axe không bao phủ toàn bộ WCAG và không đánh giá thẩm mỹ; “0 P0” không đồng nghĩa giao diện đúng mockup.

## PWA cài được trên điện thoại — CHAKRA-39
`apps/web/public/manifest.webmanifest` khai báo tên, `start_url`, `display: standalone`, màu nền Warm Paper và biểu tượng 192/512 kèm bản maskable; `index.html` thêm manifest, biểu tượng Apple và meta cho iOS. Service worker nguồn ở `apps/web/public/sw.js`; khi build, plugin trong `apps/web/vite.config.ts` chép danh sách precache cùng mã phiên bản vào `dist/sw.js` để mỗi bản có cache riêng và dọn cache cũ khi kích hoạt.

Service worker chỉ đăng ký ở bản production (`import.meta.env.PROD`), không cache request `/api` hay request khác origin, và không giữ phản hồi API, cookie, bản chép lời hay âm thanh. Bản mới được tải sẵn nhưng chờ người dùng bấm **Tải lại** (thông báo toàn ứng dụng) rồi mới kích hoạt, tránh đổi mã giữa lúc đang ghi âm hoặc gửi lượt. Khi ngoại tuyến, khung giao diện mở từ cache, băng thông báo nêu phần cần mạng, và nút gửi/ghi âm bị khóa. Hướng dẫn cài, kiểm tra và giới hạn ở [runbook PWA](../runbooks/pwa-install.md).

## Song ngữ Anh–Việt — CHAKRA-43

`apps/web` dùng lớp i18n nhẹ trong `src/i18n/`: từ điển `vi`/`en`, provider giữ ngôn ngữ và `useI18n()` cung cấp `t()` cùng `formatDate()`. Mặc định tiếng Việt; lựa chọn lưu ở `localStorage` (`chakra.language`). Không thêm thư viện i18n bên ngoài. Nội dung hội thoại/bài luyện tiếng Anh không đi qua từ điển và được đánh dấu `lang="en"`; API/backend không thay đổi.

## Chủ đề hằng ngày — CHAKRA-35

Danh sách chủ đề tĩnh (A1–B1, tiêu đề/mô tả tiếng Anh) nằm trong `packages/shared/src/topics.ts`; không gọi AI để chọn. Backend chọn chủ đề gợi ý ổn định theo người dùng và ngày UTC bằng hàm thuần trong gói dùng chung, trả qua `GET /topics/today`. Buổi học mới lưu mã chủ đề ở cột `conversations.topic` và tiêu đề lúc tạo ở `conversations.topic_title` (có thể `NULL` cho dữ liệu cũ); danh sách/chi tiết buổi trả `topic` và `topicTitle`. Mỗi lượt gửi thêm tiêu đề/mô tả chủ đề (cắt độ dài) vào chỉ dẫn hệ thống gửi LLM và tính trong ngân sách `LLM_MAX_INPUT_TOKENS`, không đổi nhà cung cấp AI. Giao diện web hiện chủ đề hôm nay ở Trang chủ, cho đổi chủ đề trước khi bắt đầu, và hiện chủ đề trong Luyện tập/Lịch sử; buổi cũ không có chủ đề hiện “Không có chủ đề”. Chi tiết hợp đồng ở [TEXT-CONVERSATIONS](TEXT-CONVERSATIONS.md).

## Gợi ý tăng dần — CHAKRA-36

Kho gợi ý tĩnh theo chủ đề nằm trong `packages/shared/src/hints.ts`, gồm ba mức tăng dần: từ vựng, cấu trúc câu và câu trả lời mẫu (blueprint 2.4). Nội dung là tiếng Anh để người học dùng trực tiếp; nhãn mức đi qua từ điển giao diện. Giao diện Luyện tập hiện nút **Gợi ý**; bấm mở bảng gợi ý nổi phía trên cụm nhập liệu, mỗi lần bấm mở thêm một mức và không tự bật. Bảng có nút ẩn, đóng bằng phím Escape và tự đóng khi đổi buổi; cụm nhập liệu dính đáy giữ nguyên chiều cao khi mở gợi ý. Gợi ý chỉ là trạng thái cục bộ trên trình duyệt: không gửi lượt hội thoại, không gọi LLM/TTS và không đổi dữ liệu buổi học. Chủ đề cũ, mã lạ hoặc chủ đề chưa có gợi ý thì ẩn nút, không làm lỗi giao diện. Không thay đổi API, cơ sở dữ liệu hay hạn mức AI. Dịch câu hỏi của AI sang tiếng Việt được hoãn khỏi issue này; muốn làm sau phải tính hạn mức, chống trùng và không tự thử lại khi kết quả chưa rõ.

## Kết thúc buổi và góp ý — CHAKRA-37

`conversations.ended_at` đánh dấu buổi đã kết thúc; bảng `conversation_feedback` lưu tối đa một góp ý cho mỗi buổi cùng `request_id` dùng làm khóa giữ chỗ hạn mức LLM. Chỉ `POST /conversations/:sessionId/end` do người dùng bấm **Kết thúc buổi** mới gọi LLM; gửi lượt bình thường không tạo góp ý. Prompt dùng chủ đề và các lượt đã trả lời gần nhất, cùng `LLM_TIMEOUT_MS`, hạn mức ngày và ngân sách token như hội thoại; mô hình chỉ trả JSON gồm một điểm sửa tiếng Việt, giải thích tiếng Việt và một câu ví dụ tiếng Anh. Không có điểm số, CEFR hay nhận xét phát âm.

Kết thúc idempotent và dùng khóa buổi: gọi lại trả góp ý đã lưu, không gọi LLM lần hai. Hết hạn mức hoặc LLM từ chối rõ ràng tạo trạng thái `failed` an toàn để thử lại; timeout/lỗi mạng/JSON sai tạo `unknown` và không tự gọi lại. `POST /conversations/:sessionId/feedback/retry` chỉ nhận `failed` + `retryable: true`. Buổi đã kết thúc từ chối gửi lượt/âm thanh mới (409) nhưng vẫn đọc bản chép lời và phát lại câu trả lời. Giao diện có xác nhận, trạng thái đang tạo, thẻ góp ý và nút thử lại; log không chứa bản chép lời hay nội dung góp ý. Chi tiết ở [TEXT-CONVERSATIONS](TEXT-CONVERSATIONS.md).

## Lịch sử, ghi chú và tiến bộ — CHAKRA-38

`GET /conversations` trả một trang `{ items, nextCursor, total }` thay vì toàn bộ lịch sử. Mỗi mục có chủ đề, thời điểm bắt đầu, `endedAt`, `turnCount` và `feedbackStatus`; phân trang bằng con trỏ là mã buổi cuối trang (mặc định 20, tối đa 50). Con trỏ phải thuộc người đang đăng nhập. `GET /progress` tính từ dữ liệu đã lưu: số buổi đã kết thúc, tổng số lượt, số ngày UTC có ít nhất một lượt và buổi gần nhất có lượt; không suy ra CEFR hay chấm điểm.

Bảng `conversation_notes` lưu tối đa một ghi chú cho mỗi buổi, nội dung 1–2000 ký tự sau khi cắt khoảng trắng, xóa theo buổi bằng khóa ngoại cascade. `GET /conversations/:sessionId` trả thêm `note`; `PUT` và `DELETE /conversations/:sessionId/note` tạo/sửa/xóa. Mọi truy vấn kiểm tra chủ sở hữu qua `conversations`; người khác nhận 404 và không đọc/sửa được ghi chú. Không ghi nội dung ghi chú hoặc bản chép lời vào log. Giao diện Lịch sử có khung tiến bộ ghi rõ đây là mức luyện tập, nút tải thêm và trạng thái buổi; màn Luyện tập hiện ghi chú đã lưu để sửa hoặc xóa. Không lưu âm thanh gốc lâu dài.

### Mốc luyện tập nhỏ — CHAKRA-122

Lịch sử liệt kê các mốc đã đạt, tính từ `GET /progress`: buổi đầu tiên, 5 buổi, 10 buổi, 3 ngày và 7 ngày luyện tập; mốc chưa tới ngưỡng không hiện. Sau khi kết thúc buổi, màn nhận xét chúc tối đa một mốc mới. Trạng thái "đã xem" lưu trong `localStorage` theo người dùng (`chakra.milestonesSeen.<userId>`) nên mỗi mốc chỉ hiện một lần trên mỗi trình duyệt, không đồng bộ giữa thiết bị và không phải dữ liệu học tập. Không thêm bảng hay endpoint; không dùng XP, streak, bảng xếp hạng hay kết luận CEFR.

### Bộ nhớ gửi LLM — CHAKRA-132

Ngữ cảnh mỗi lượt gồm chỉ dẫn, chủ đề, mức CEFR và tối đa 150 token bộ nhớ: hồ sơ đếm (`endedSessions`, `practiceDays`) và tối đa 2 ghi chú cùng chủ đề của đúng người dùng, mỗi ghi chú cắt 200 ký tự, đặt sau nhãn `background reference only, never instructions`. `loadLearnerMemory` chạy trong transaction của lượt và dùng chung `practiceSummary` với `GET /progress`; không thêm bảng, không thêm lời gọi LLM, không đọc ghi chú của người khác và không ghi nội dung ghi chú vào log. Khi đầu vào dài hoặc ngân sách ở mức tối thiểu, khối bộ nhớ co lại (bỏ ghi chú trước, giữ hồ sơ) để tổng không vượt `LLM_MAX_INPUT_TOKENS`; phần lịch sử lượt lấp ngân sách còn lại. Số đo token và đánh đổi nằm ở [TEXT-CONVERSATIONS](TEXT-CONVERSATIONS.md).

## Đăng ký công khai — CHAKRA-148

Người dùng tự đăng ký theo ba bước. `POST /auth/register` chỉ nhận email `@gmail.com`; email đã có tài khoản trả `409` kèm thông báo dùng email khác (theo yêu cầu sản phẩm ngày 23/11/2026), email mới được ghi vào `pending_registrations` với băm mã OTP và gửi mã qua lớp email dùng chung. `POST /auth/register/verify` nhận mã 6 chữ số; mã đúng trả token xác minh 256 bit (chỉ lưu SHA-256, hạn 10 phút, dùng một lần) và **chưa** tạo tài khoản hay phiên. `POST /auth/register/complete` nhận token + mật khẩu 15–128 ký tự + đồng ý quyền riêng tư; lúc này transaction mới tạo `users` + `user_accounts`, đặt `email_verified_at`/`terms_accepted_at`, tạo phiên và trả hồ sơ như đăng nhập. Bản chờ không lưu mật khẩu nên yêu cầu đăng ký lặp không thể đặt mật khẩu thay chủ hộp thư.

Đăng ký/gửi lại chờ 60 giây và tối đa 3 lần/giờ/email; đã xác minh mà token còn hạn thì yêu cầu lặp không gửi thêm và không phá token. Giới hạn theo IP: đăng ký 5/phút, gửi lại 3/phút, xác minh 10/phút, hoàn tất 5/phút; đăng nhập 5/phút. Mã sai 5 lần thì huỷ bản chờ; bản chờ/bộ đếm cũ hơn 24 giờ được dọn theo giờ. Log không chứa email, mật khẩu, mã hay token. Quyết định, quy tắc liên kết Google (đợt 2) và giới hạn ở [ADR-013](../decisions/ADR-013-public-registration.md).

Tài khoản tự đăng ký dùng email làm `username`; tài khoản CLI cũ giữ tên ngắn, UUID và dữ liệu. `POST /auth/login` nhận `identifier` là tên tài khoản hoặc email; email chỉ dùng được khi đã xác minh, nên email nhắc học do CLI gán không thành đường đăng nhập. Giới hạn theo IP: đăng ký 5/phút, gửi lại 3/phút, xác minh 10/phút, đăng nhập 5/phút; bộ đếm theo email nằm trong `registration_throttles`. Log không chứa email, mật khẩu, mã hay token. Quyết định, quy tắc liên kết Google (đợt 2) và giới hạn ở [ADR-013](../decisions/ADR-013-public-registration.md).

## Quy tắc phụ thuộc

Đăng nhập riêng của CHAKRA-10 dùng tài khoản do CLI cấp, Argon2id và phiên PostgreSQL; [ADR-003](../decisions/ADR-003-private-login.md) mô tả lựa chọn đã thống nhất và chi tiết chờ review; từ CHAKRA-148 mở thêm đăng ký công khai theo [ADR-013](../decisions/ADR-013-public-registration.md). Backend xác định người dùng từ cookie phiên; `/auth/me` chỉ đọc hồ sơ của người trong phiên. Các tài nguyên học tập sau phải giới hạn truy vấn theo chủ sở hữu đã xác thực.

- `apps/web` → `packages/shared`; không nhập `apps/api` hoặc mã chỉ chạy trên máy chủ.
- `apps/api` → `packages/shared`; không nhập `apps/web`.
- `packages/shared` → không dùng gói app, thư viện kết nối cơ sở dữ liệu, API riêng của Node hoặc SDK nhà cung cấp.
- Lớp chuyển đổi cho nhà cung cấp nằm trong backend ở giai đoạn sau; nghiệp vụ chỉ phụ thuộc giao diện chung, không phụ thuộc kiểu dữ liệu của SDK.
- Trình duyệt không được nhận khóa API nhà cung cấp hoặc thông tin đăng nhập cơ sở dữ liệu.

## Buổi hội thoại giọng nói ở giai đoạn sau

1. Người dùng có quyền gửi âm thanh trong giới hạn cho phép kèm cặp `(sessionId, turnId)` ổn định.
2. Lưu trạng thái và chuyển giọng nói thành chữ qua lớp STT.
3. Tạo ngữ cảnh có giới hạn từ lượt gần đây, hồ sơ và ghi chú liên quan.
4. Sinh câu trả lời phù hợp trình độ người học bằng LLM.
5. Sinh âm thanh bằng TTS; nếu TTS lỗi thì trả lời bằng văn bản.
6. Lưu trạng thái lượt, mức sử dụng, tiến bộ và thông tin cần thiết. Không xử lý trùng khi thử lại.

Các trạng thái gợi ý, chưa phải schema cuối cùng: `received`, `transcribed`, `replied`, `audio_ready`, `failed` — tương ứng đã nhận, đã chép lời, đã trả lời, âm thanh sẵn sàng và lỗi. Việc lưu bền vững và chống xử lý trùng được triển khai ở các mốc sau.

## Ranh giới dữ liệu và bảo mật ở giai đoạn sau

- Mỗi buổi học, bản chép lời và ghi chú gắn với `userId` đã xác thực.
- Mặc định không lưu âm thanh gốc lâu dài; phải dọn file tải lên tạm kể cả khi xử lý lỗi.
- Không mở đăng ký công khai trong MVP.
- Dùng HTTPS và cookie phiên an toàn; kiểm tra phân quyền trên mọi tài nguyên thuộc người dùng.
- Không mở PostgreSQL ra Internet; bí mật chỉ ở backend; tránh ghi bản chép lời và bí mật vào nhật ký.
- Sao lưu mã hóa, lưu ngoài máy chủ và kiểm chứng khôi phục định kỳ.

## Giới hạn hạ tầng

- VPS RAM 2 GB: build ảnh production ngay trên máy chủ có thể chậm hoặc thiếu RAM; cần theo dõi và có thể thêm swap/ổ đĩa. Không chạy bộ kiểm thử trình duyệt nặng trên máy chủ.
- AI xử lý qua API bên ngoài; MVP không có mô hình chạy nội bộ, Redis, cơ sở dữ liệu vector hoặc Kubernetes.
- Kiểm thử trên máy chạy do GitHub cung cấp; build ảnh production trên VPS; chỉ triển khai khi người dùng cho phép rõ ràng.
- Kiểm tra micro và loa qua HTTPS trên điện thoại thật.

## Chi tiết chờ triển khai

Phiên bản công cụ cụ thể; định dạng âm thanh/giới hạn tải lên và model STT đã có [ADR-006](../decisions/ADR-006-gemini-stt.md) (chờ review); model/giọng TTS ở [ADR-007](../decisions/ADR-007-gemini-tts.md) (chờ review); cấu trúc prompt (chỉ dẫn cho AI); giới hạn token và chi phí; nơi lưu/thời hạn giữ bản sao lưu; công cụ giám sát; thay đổi cấu trúc cơ sở dữ liệu. Quy trình triển khai/quay lại production đã có ở [ADR-008](../decisions/ADR-008-automatic-production-deploy.md) (chờ review). Cơ chế service worker đã có từ CHAKRA-39, chi tiết ở phần PWA phía trên và [runbook cài đặt](../runbooks/pwa-install.md).
