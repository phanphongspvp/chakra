---
name: chakra-code-review
description: Review thay đổi Git trong Chakra bằng CLI ocr của alibaba/open-code-review; dùng khi review mã, PR, commit, thay đổi staged/unstaged hoặc so sánh nhánh, và sửa phát hiện khi người dùng yêu cầu.
argument-hint: "[PR, commit hoặc nhánh cần review]"
license: Apache-2.0
metadata:
  author: alibaba
  homepage: https://github.com/alibaba/open-code-review
  version: "1.0.0"
---

# Chakra Code Review

Bản điều chỉnh từ [open-code-review của Alibaba](https://github.com/alibaba/open-code-review/blob/375f64cd6f67a48a135da83cfcf59c52669a09cb/skills/open-code-review/SKILL.md), tại commit `375f64cd6f67a48a135da83cfcf59c52669a09cb`. Thay đổi: đổi tên thành `chakra-code-review`, chuyển hướng dẫn sang tiếng Việt và áp dụng phạm vi/quyền của repo. Giữ giấy phép [Apache-2.0](LICENSE).

Điều kiện sử dụng: CLI `ocr` và nhà cung cấp LLM đã cấu hình (Anthropic, OpenAI Chat Completions, OpenAI Responses hoặc AWS Bedrock).

Skill dùng `ocr` để đọc diff Git và tạo phát hiện có vị trí dòng. Tuân thủ [AGENTS.md](../../../AGENTS.md); yêu cầu review không tự cho phép sửa mã, cài công cụ, đổi cấu hình nhà cung cấp, commit/push hoặc đăng nhận xét lên GitHub. Giữ quyền người dùng đã cấp trong phiên. Nếu luồng triển khai yêu cầu review không gọi mô hình bên ngoài, dùng công cụ delegate có sẵn hoặc tự review theo luồng đó; không tự chuyển sang gọi LLM qua OCR.

## 1. Thu thập ngữ cảnh

Xác định mục tiêu: thay đổi đang có, commit hay hai mốc Git; với PR, đọc nhánh gốc và nhánh nguồn thực tế, không mặc định là `main`. Đọc yêu cầu người dùng, issue đang chọn nếu có, quy tắc repo và phần thiết kế liên quan. Tóm tắt mục đích nghiệp vụ, tiêu chí nghiệm thu và ràng buộc để truyền qua `--background` khi có ngữ cảnh. Không truyền bí mật hoặc dữ liệu riêng tư vào câu lệnh/ngữ cảnh review.

## 2. Chạy review

Không cần dò `ocr --version` hay `command -v ocr` trước mỗi lần chạy. Chạy trực tiếp tại gốc repo (hoặc dùng `--repo <path>`):

```bash
ocr review --audience agent --background "Ngữ cảnh nghiệp vụ" --output /tmp/chakra-review.txt
```

Luôn dùng `--audience agent` để bỏ giao diện tiến độ. Chọn phạm vi theo yêu cầu:

| Mục tiêu | Tham số bổ sung |
| --- | --- |
| Thay đổi trong workspace | Không thêm; gồm staged, unstaged và untracked |
| Một commit | `--commit <sha>` hoặc `-c <sha>` |
| So sánh nhánh/PR | `--from <base-ref> --to <head-ref>` |
| Xem trước phạm vi, không gọi LLM | `--preview` hoặc `-p` |

Đọc toàn bộ file kết quả bằng `bat`; không dùng `head`/`tail` làm mất phát hiện. Với nhiều lượt chạy đồng thời, chọn file tạm riêng. Không tạo báo cáo Markdown cục bộ trong repo. Các tùy chọn thường dùng:

- `--background <text>` hoặc `-b <text>`: ngữ cảnh nghiệp vụ. `--background-file <path>` đọc file có sẵn và ưu tiên hơn `--background`.
- `--exclude '<patterns>'`: danh sách mẫu kiểu gitignore, phân cách dấu phẩy, kết hợp với cấu hình loại trừ trong `rule.json`.
- `--format text|json|sarif`: định dạng kết quả; dùng `jq` để đọc JSON.
- `--timeout <minutes>`: thời gian cho mỗi vòng trong nhóm review. Mặc định `15`, nhân với số vòng của effort; `low`/`medium`/`high` lần lượt 1/2/3 vòng.
- `--concurrency <n>`: mặc định 8 file worker; giảm khi gặp giới hạn tần suất.
- `--provider <name>` / `--model <name>`: dùng lựa chọn người dùng yêu cầu; xem nhà cung cấp bằng `ocr llm providers`.
- `--max-tokens <n>`: giới hạn prompt mỗi nhóm, mặc định từ cấu hình hoặc template (`200000`).
- `--max-tokens-budget <n>`: giới hạn tổng token đầu vào/đầu ra. Khi chạm giới hạn, nhóm hiện tại được thêm một vòng để trả phát hiện; các file chưa xử lý có trạng thái `failed(budget)`. Báo rõ phạm vi chưa review.
- `--no-filter`: giữ toàn bộ nhận xét, bỏ lời gọi LLM lọc kết quả.

Xem `ocr review --help` cho tùy chọn của phiên bản đang dùng. Khi lệnh trả mã khác 0, đọc lỗi trước khi quyết định chạy lại; không tự thử lại mù quáng.

## 3. Đối chiếu và báo cáo

Xác nhận mã thoát `0`, có nhận xét hoặc thông báo `No comments generated`, và đọc cảnh báo trên stderr. Không kết luận review đầy đủ nếu file bị lỗi, bị bỏ qua hoặc hết ngân sách.

Đối chiếu từng phát hiện với mã và yêu cầu trước khi báo cáo. OCR trả các trường:

- `path`, `start_line`, `end_line`: file và vị trí. Khi cả hai dòng là `0`, tự đọc file để tìm đoạn liên quan; không bịa số dòng.
- `content`, `category`, `severity`: mô tả, loại và mức độ.
- `suggestion_code`, `existing_code`: bản sửa gợi ý và mã hiện tại, nếu có.
- `thinking`: dữ liệu suy luận của công cụ; báo cáo kết luận cùng bằng chứng cần thiết.

Nhóm phát hiện theo `critical`, `high`, `medium`, `low`; bỏ mục `low` nếu chỉ là sở thích hoặc nhận xét sai. Loại phát hiện gồm `bug`, `security`, `performance`, `maintainability`, `test`, `style`, `documentation`, `other`. Mỗi mục có `file:dòng`, tác động thực tế và gợi ý sửa/kiểm chứng. Viết tiếng Việt theo dạng:

```text
Đã review: N file; phạm vi: <workspace/commit/base..head>.
Phát hiện: X critical, Y high, Z medium.

High
- path/to/file.ts:42 [bug] — Điều kiện gây lỗi và tác động.
  Đề xuất: Cách sửa và kiểm chứng.

Giới hạn: File bị bỏ qua, kiểm tra chưa chạy hoặc không có.
```

Nếu không còn phát hiện critical/high/medium đã xác minh, ghi rõ điều đó cùng số file thực sự review và giới hạn. Review của AI không thay thế phê duyệt của người dùng.

## 4. Sửa khi đã được yêu cầu

Nếu người dùng yêu cầu review và sửa, thực hiện các sửa đổi rõ ràng trong phạm vi đã cấp; ưu tiên critical/high/medium. Nếu chỉ yêu cầu review, báo cáo và xin quyền trước khi sửa. Với thay đổi có nhiều cách hiểu hoặc ảnh hưởng quyết định sản phẩm, trình bày điểm cần người dùng quyết định.

Kiểm chứng bản sửa theo [chakra-verify-change](../chakra-verify-change/SKILL.md); commit/push/PR theo [chakra-github-delivery](../chakra-github-delivery/SKILL.md) khi đã được phép. Không tự coi đề xuất của OCR là bằng chứng bản sửa đúng.

## Quy tắc review riêng

OCR chọn quy tắc theo thứ tự:

1. `--rule <path>`.
2. `<repo>/.opencodereview/rule.json`.
3. `~/.opencodereview/rule.json`.
4. Quy tắc hệ thống mặc định.

Quy tắc người dùng khớp đầu tiên thay quy tắc hệ thống; đặt `merge_system_rule: true` để kết hợp cả hai. Chỉ tạo/sửa cấu hình khi thuộc yêu cầu:

```json
{
  "rules": [
    {
      "path": "**/*.ts",
      "rule": "Kiểm tra dữ liệu tại ranh giới hệ thống; không đưa bí mật vào log",
      "merge_system_rule": true
    }
  ]
}
```

Xem quy tắc áp dụng cho một file:

```bash
ocr rules check apps/api/src/app.ts
```

## Giới hạn và xử lý lỗi

- **`ocr: command not found`**: báo thiếu CLI; đề xuất `npm install -g @alibaba-group/open-code-review`. Chỉ cài khi đã có quyền; không tự thêm phụ thuộc vào repo.
- **`unknown flag: --output`**: upstream xác định CLI trước v1.10.0 chưa có cờ này. Đề xuất `npm i -g @alibaba-group/open-code-review@latest`; nếu chưa có quyền nâng cấp, hỏi và chờ. Sau khi nâng cấp thành công, chạy lại với `--output`; không bỏ cờ để tiếp tục bằng stdout.
- **Lỗi kết nối LLM hoặc thiếu cấu hình**: hướng dẫn người dùng chạy `ocr config provider` và kiểm tra bằng `ocr llm test`. Không hỏi người dùng gửi khóa bí mật trong chat, không in/ghi khóa vào repo. Không tự đổi nhà cung cấp.
- **Ngôn ngữ nhận xét**: cấu hình `language` mặc định là `English`, hỗ trợ tên ngôn ngữ như `Vietnamese`. Kết quả báo cáo cho repo vẫn viết tiếng Việt; không tự sửa cấu hình cá nhân.
- **Diff lớn**: `MAX_TOKENS` giới hạn prompt (`200000` cho review; `58888` cho scan); `MAX_COMPLETION_TOKENS` giới hạn đầu ra (`16384`). File có diff vượt khoảng 80% giới hạn prompt sẽ bị bỏ qua trước khi gọi LLM. Báo file bị bỏ qua.
- **Pha phân tích rủi ro**: thêm khi file lớn nhất trong nhóm đạt `PLAN_MODE_LINE_THRESHOLD` (mặc định `50` dòng thay đổi), hoặc nhóm có ít nhất 2 file với tổng số dòng thay đổi đạt `PLAN_MODE_GROUP_LINE_THRESHOLD` (mặc định `100`). Pha này làm tăng thời gian review.
- **Tiếp tục phiên bị gián đoạn**: với commit/range, dùng `ocr review --resume <id>` kèm cùng `--commit` hoặc `--from`/`--to` và `--audience agent`, `--output`. ID xuất hiện trong lỗi `retry with: --resume <id>` hoặc `ocr session list`. Workspace không hỗ trợ resume; chỉ chạy lại khi đã hiểu nguyên nhân và quyền sử dụng còn phù hợp.

Tài liệu và phiên bản CLI: [GitHub](https://github.com/alibaba/open-code-review), [npm](https://www.npmjs.com/package/@alibaba-group/open-code-review), [issue upstream](https://github.com/alibaba/open-code-review/issues).
