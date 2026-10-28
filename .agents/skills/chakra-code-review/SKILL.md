---
name: chakra-code-review
description: Chế độ ủy quyền (delegation) của open-code-review (OCR). Thay vì để OCR gọi endpoint LLM, skill này hướng dẫn agent đang chạy tự review mã, chỉ dùng OCR cho phần xử lý có tính xác định: chọn file và xác định quy tắc. Dùng khi agent cần tự điều khiển việc review bằng năng lực LLM của chính mình.
license: Apache-2.0
compatibility: >
  Cần cài CLI `ocr` (qua `npm install -g
  @alibaba-group/open-code-review` hoặc file binary trên GitHub release).
  KHÔNG cần cấu hình endpoint LLM — chế độ ủy quyền không gọi LLM ở phía
  OCR.
metadata:
  author: alibaba
  homepage: https://github.com/alibaba/open-code-review
  version: "1.0.0"
---

# Open Code Review — Chế độ ủy quyền

Skill dùng để review mã bằng AI. OCR làm phần xử lý có tính xác định (lọc file, xác định quy tắc); agent đang chạy tự thực hiện việc review bằng khả năng phân tích và công cụ của mình.

## Quy trình

### Bước 1: Xem trước — Xác định phạm vi review

```bash
ocr delegate preview --format json [--from <ref> --to <ref>] [--commit <hash>] [--exclude <patterns>]
```

Kết quả gồm:
- **mode** (workspace / range / commit)
- **from / to / commit / merge_base** — thông tin ref để tạo lệnh git
- **Danh sách file cần review** — đường dẫn, trạng thái, số dòng thêm/xóa
- **File bị loại trừ** — kèm lý do loại trừ

**Cách gọi thường dùng:**

| Trường hợp | Lệnh |
|----------|---------|
| Thay đổi trong workspace | `ocr delegate preview` |
| So sánh nhánh | `ocr delegate preview --from main --to feature` |
| Một commit | `ocr delegate preview -c abc123` |

### Bước 2: Lấy quy tắc cho từng file

```bash
ocr delegate rule --format json <path1> <path2> ...
```

Truyền các đường dẫn file cần review từ Bước 1. Kết quả được nhóm theo nội dung quy tắc — các file dùng chung một quy tắc nằm trong cùng một nhóm, tránh lặp lại.

### Bước 3: Lấy diff

Dùng git trực tiếp, dựa trên mode/ref từ Bước 1:

**Chế độ range** (có `merge_base` trong kết quả preview):
```bash
git diff <merge_base>..<to> -- <path>
```

**Chế độ commit**:
```bash
git show <commit> -- <path>
```

**Chế độ workspace**:
```bash
# File đã được Git theo dõi
git diff HEAD -- <path>
# File mới chưa được theo dõi — đọc trực tiếp (toàn bộ file là mã mới)
cat <path>
```

### Bước 4: Review từng file

Tạo danh sách kiểm tra (checklist) gồm mọi mục trong `reviewable_files`. Với mỗi file cần review:

Dùng cặp `(path, status)` làm định danh trong checklist. Chế độ workspace có thể trả cùng một đường dẫn hai lần, khi một file bị xóa đã staged rồi được tạo lại dưới dạng chưa theo dõi.

1. Lấy diff của file (Bước 3)
2. Đối chiếu nhóm quy tắc của file (từ Bước 2) để có danh sách điểm cần kiểm tra
3. Review kỹ, dùng công cụ đọc ngữ cảnh phù hợp khi cần
4. Đánh dấu file là `reviewed`, hoặc `skipped` kèm lý do cụ thể

Với thay đổi lớn, review theo từng đợt có giới hạn, nhóm theo quy tắc dùng chung và kích thước diff. Không dừng lại sau khi tìm thấy lỗi mức cao đầu tiên.

### Bước 5: Định dạng kết quả

Mỗi nhận xét phải theo cấu trúc sau:

| Trường | Kiểu | Bắt buộc | Mô tả |
|-------|------|----------|-------------|
| path | string | có | Đường dẫn tương đối của file |
| content | string | có | Nhận xét mô tả vấn đề |
| start_line | integer | không | Dòng bắt đầu trong file mới |
| end_line | integer | không | Dòng kết thúc trong file mới |
| category | enum | không | bug, security, performance, maintainability, test, style, documentation, other |
| severity | enum | không | critical, high, medium, low |
| evidence | string | có | Bằng chứng tái hiện dạng `lệnh → kết quả một dòng` hoặc `file:dòng` đã đọc |

Liệt kê mọi nghi vấn trước, rồi mới gắn bằng chứng cho từng mục. Nhận xét không có `evidence` tái hiện được thì bỏ; bỏ sau khi đã liệt kê, không dùng việc thiếu bằng chứng để bỏ qua bước liệt kê.

### Bước 6: Phân loại và báo cáo

Trước khi báo cáo, xác nhận mọi file trong preview đều đã được xử lý. Ghi `total_files`, `reviewed_files`, `skipped_files` và `coverage_rate` trong phần tóm tắt. File bị bỏ qua phải kèm lý do. Kết thúc bằng dòng `Coverage: đã review <K> file / <L> nhóm quy tắc → <R> phát hiện`, kể cả khi không có phát hiện; kết luận "không có lỗi" mà thiếu dòng này thì chưa được chấp nhận.

Nhóm phát hiện theo mức độ:

- **Critical/High**: Lỗi, vấn đề bảo mật, nguy cơ mất dữ liệu — luôn báo cáo
- **Medium**: Vấn đề hiệu năng, thiếu xử lý lỗi, vấn đề bảo trì — báo cáo kèm ngữ cảnh
- **Low**: Góp ý nhỏ về style, đề xuất nhỏ — chỉ báo cáo nếu thật sự có giá trị

Âm thầm bỏ các phát hiện có khả năng là báo sai.

### Bước 7: Sửa (tùy chọn)

Nếu người dùng yêu cầu "review và sửa":
- Áp dụng trực tiếp bản sửa cho mục High/Critical
- Mô tả bản sửa cho mục Medium cần can thiệp thủ công
- Bỏ qua mục Low trừ khi sửa rất đơn giản

## Tham chiếu lệnh con

| Lệnh | Mục đích |
|---------|---------|
| `ocr delegate preview` | File cần review + thông tin mode/ref |
| `ocr delegate rule <path...>` | Quy tắc review, nhóm theo nội dung |

## Tham số dùng chung

| Tham số | Mô tả |
|------|-------------|
| `--from <ref>` | Ref nguồn cho chế độ range |
| `--to <ref>` | Ref đích cho chế độ range |
| `-c, --commit <hash>` | Chế độ một commit |
| `--repo <path>` | Thư mục gốc của repo (mặc định: thư mục hiện tại) |
| `--rule <path>` | Đường dẫn `rule.json` tùy chỉnh |
| `--exclude <patterns>` | Danh sách mẫu loại trừ, phân cách bằng dấu phẩy |
| `-b, --background <text>` | Ngữ cảnh nghiệp vụ |
| `-B, --background-file <path>` | Ngữ cảnh nghiệp vụ từ file Markdown (ưu tiên hơn `-b`) |
| `-f, --format <text\|json>` | Định dạng kết quả; dùng `json` khi tích hợp với agent |

## Lưu ý

- **Không cần LLM ở phía OCR** — chế độ ủy quyền không bao giờ gọi LLM. Toàn bộ phần phân tích do agent đang chạy thực hiện.
- **Quy tắc được nhóm** — Các file dùng chung quy tắc nằm cùng một nhóm trong kết quả. Có thể truyền bao nhiêu đường dẫn tùy ý trong mỗi lần gọi; với thay đổi lớn, lấy quy tắc theo từng đợt khi review.
- **Thư mục làm việc quan trọng** — `ocr delegate` làm việc trên repo Git tại thư mục hiện tại. Dùng `--repo /path` để chỉ định repo khác.
- **File chưa theo dõi trong chế độ workspace** — `preview` có cả file chưa được Git theo dõi. Với các file này, đọc trực tiếp file thay vì dùng `git diff`.
- **Ngữ cảnh nghiệp vụ** — truyền `--background` cho `preview` khi có ngữ cảnh yêu cầu; nội dung này xuất hiện trong kết quả để tham khảo khi review.
- **Bắt buộc bao phủ đủ** — mọi mục trong `reviewable_files` phải kết thúc ở trạng thái reviewed hoặc skipped rõ ràng; không âm thầm bỏ sót file.

### Xử lý ngữ cảnh nghiệp vụ quá lớn

`--background-file` có hai giới hạn độc lập. File gốc không được vượt quá
1 MiB, và nội dung sau khi làm sạch không được vượt quá 8000 ký tự. Vi phạm
một trong hai điều kiện sẽ làm lệnh dừng. Khi lệnh báo vượt giới hạn:

1. Không âm thầm cắt bớt file nguồn.
2. Tóm tắt tài liệu gốc, giữ lại yêu cầu, ràng buộc, tiêu chí nghiệm thu và
   các chi tiết quan trọng khác cho việc review.
3. Chạy lại lệnh bị ảnh hưởng, truyền bản tóm tắt dưới dạng một tham số an
   toàn với shell (ví dụ dùng tham số đã được shell đặt trong dấu nháy/thoát
   ký tự, hoặc ghi vào một file mới có kích thước giới hạn rồi truyền file
   đó). Không đặt nội dung tóm tắt không đáng tin trực tiếp vào mẫu lệnh dùng
   dấu nháy kép; `$()`, dấu backtick, dấu nháy và tham chiếu biến vẫn có thể
   bị thực thi. Bỏ `--background-file` gốc để CLI không nạp lại file quá lớn
   đó và lỗi lần nữa.
4. Nếu không thể tóm tắt trung thực, bỏ hoàn toàn ngữ cảnh nghiệp vụ của OCR
   và đọc trực tiếp tài liệu gốc trong khi review.

### Xử lý tương thích phiên bản CLI

Tham số `--format` có từ `ocr` v1.9.0 trở lên. Skill và CLI đã cài có thể
được cập nhật độc lập. Nếu lệnh `preview` hoặc `rule` với `--format json` lỗi
đúng thông báo `unknown flag: --format`, chạy lại không có tham số này và dùng
kết quả dạng văn bản cho phần còn lại của lượt review. Giữ nguyên thông tin
mode, ref, file và quy tắc từ kết quả đó; không parse kết quả văn bản như JSON
hoặc tự bịa trường dữ liệu bị thiếu. Với mọi lỗi khác, không chạy lại khi bỏ
tham số; báo lỗi và dừng quy trình bị ảnh hưởng.

Skill cho agent có thể dùng kết quả dạng văn bản tương đương để hoàn tất
checklist review. Các tích hợp lập trình cần `schema_version` hoặc trường JSON
khác phải dùng CLI hỗ trợ JSON: kiểm tra bằng `ocr --version` và nâng cấp khi
cần:

```bash
npm install -g @alibaba-group/open-code-review
```
