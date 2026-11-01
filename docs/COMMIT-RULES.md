# Quy tắc commit và mã ticket

Đây là nguồn hướng dẫn chính về mã ticket và thông điệp commit của repo, áp dụng cho cả dev và agent. Quyền tạo ticket, commit, push và PR vẫn theo [AGENTS.md](../AGENTS.md) và [hướng dẫn issue](issues/README.md).

<a id="ma-ticket"></a>

## Mã ticket

Ticket mới có tiêu đề dạng `[CHAKRA-X] <mô tả tiếng Việt>`, trong đó `X` là số GitHub issue. Ví dụ, issue #12 có tiêu đề `[CHAKRA-12] Thêm bài luyện nói`.

Không bắt buộc đổi tên ticket đã tồn tại. Commit cho ticket cũ vẫn dùng mã từ số GitHub issue: issue #3 có tiêu đề `DEV-002 — Chuẩn hóa quy tắc commit` thì commit dùng `[CHAKRA-3]`.

## Định dạng tiêu đề commit

| Thay đổi | Tiêu đề cho cả agent và dev |
| --- | --- |
| Thuộc ticket | `[CHAKRA-X] <short description>` |
| Ngoài ticket | `<type>: <short description>` |

Đây chỉ là định dạng tiêu đề. Commit có agent tham gia còn cần trailer `AI-Model: <model>` ở cuối nội dung theo phần bên dưới.

Commit thuộc ticket bắt đầu bằng đúng mã ticket; không bắt buộc thêm tiền tố loại thay đổi. Ngoài ticket, dùng các tiền tố hiện có:

| Tiền tố | Dùng khi | Ví dụ tiêu đề |
| --- | --- | --- |
| `feat` | Thêm chức năng | `feat: add lesson preview` |
| `fix` | Sửa lỗi | `fix: correct health check` |
| `docs` | Thay đổi tài liệu | `docs: clarify setup steps` |
| `chore` | Bảo trì hoặc cấu hình công cụ | `chore: update lint config` |

Ngoài ticket có thể thêm scope (phạm vi) theo dạng `<type>(<scope>): <short description>`, ví dụ `chore(web): update lint config`.

## Kiểm tra trước khi commit

Chạy `pnpm setup:hooks` một lần cho mỗi bản clone để bật hook `pre-commit` dùng chung trong `scripts/git-hooks`. Hook chạy ESLint trên các file `.ts`, `.tsx`, `.js`, `.mjs` đang staged và dừng commit khi còn lỗi lint, gồm hai giới hạn dưới đây cho mã nguồn trong `apps/*/src` và `packages/*/src`:

| Giới hạn | Ngưỡng | Quy tắc ESLint |
| --- | --- | --- |
| Số dòng mỗi file | 500 | `max-lines`, không tính dòng trống và dòng chú thích |
| Độ phức tạp mỗi hàm | 15 | `complexity` |

File kiểm thử (`*.test.ts`, `*.test.tsx`) và thư mục `src/test` không bị hai giới hạn này. Không thêm `eslint-disable` chỉ để lách ngưỡng; hãy tách hàm hoặc tách file. `git commit --no-verify` bỏ qua hook, nhưng CI vẫn chạy `pnpm lint` khi PR sẵn sàng review.

## Nội dung và người thực hiện

- Tiêu đề và phần mô tả commit, nếu có, dùng tiếng Anh. Giữ nguyên tên kỹ thuật, đường dẫn và định danh.
- Tiêu đề ngắn gọn, cụ thể về thay đổi; ưu tiên một dòng. Không cần mô tả dài, nhưng commit có agent tham gia vẫn phải có trailer.
- Không thêm hậu tố `by <agent name>` vào tiêu đề commit. Nếu agent viết mã hoặc thực hiện thay đổi, ghi nhận bằng trailer `AI-Model: <model>` ở cuối nội dung, cả khi thuộc ticket và ngoài ticket. Ghi đúng model thực sự thực hiện.
- Dev tự thực hiện thay đổi và tự commit thì không thêm `by` và không cần trailer agent. Nếu dev chỉ commit thay đổi do agent thực hiện, vẫn cần trailer ghi nhận model. Quy tắc dựa trên ai thực hiện thay đổi, không chỉ ai chạy lệnh commit.
- Mỗi commit có một mục đích rõ ràng. Chỉ stage file thuộc phạm vi đã kiểm tra; không commit bí mật hoặc dữ liệu riêng tư.
- Không sửa lịch sử commit cũ chỉ để áp dụng quy tắc mới.

## Trailer ghi nhận model

Giữ nguyên Author của dev theo cấu hình Git hiện có. Ghi nhận model bằng trailer, không dùng `--author` hoặc đổi `user.name`/`user.email` để thay Author thành agent.

Trailer có dạng `AI-Model: <model>`, nằm cuối nội dung commit và cách tiêu đề hoặc phần mô tả bằng một dòng trống. Chỉ ghi tên hoặc ID model thực sự đã dùng; không thêm email hoặc lặp lại tên công cụ trong giá trị trailer.

Lấy model từ metadata/trạng thái của phiên hoặc xác nhận của người dùng. Với Codex, có thể xem model đang hoạt động bằng `/status`; không coi model mặc định trong `config.toml` là bằng chứng nếu phiên có thể ghi đè. Nếu chưa xác định được model, hỏi trước bước commit, không đoán hoặc chép model từ ví dụ. Xem [hướng dẫn trạng thái phiên Codex](https://learn.chatgpt.com/docs/developer-commands?surface=cli).

Ví dụ khi Codex thực sự dùng `gpt-6.1-sol`:

```text
[CHAKRA-12] Add speaking lesson

AI-Model: gpt-6.1-sol
```

Ngoài ticket cũng dùng đầy đủ hai phần. Ví dụ với model Claude do người dùng cung cấp, chỉ áp dụng khi đúng model thực hiện:

```text
docs: clarify setup steps

AI-Model: Claude Opus 5.5
```

Các nền tảng khác dùng cùng định dạng với model thực tế của phiên; không cần bảng email riêng cho từng nhà cung cấp. Trailer ghi model thực sự thực hiện thay đổi; tiêu đề chỉ mô tả thay đổi.

`AI-Model` là metadata riêng của repo, không phải mục đồng tác giả trên GitHub. Repo không yêu cầu thêm `Co-Authored-By` cho agent vì [định dạng đồng tác giả của GitHub](https://docs.github.com/en/pull-requests/how-tos/commit-changes/creating-a-commit-with-multiple-authors) cần tên/email.

Dev tự làm có thể dùng `[CHAKRA-12] Add speaking lesson` hoặc `chore: update lint config`, không thêm `by` hoặc trailer agent.

Sau khi tạo commit trong phạm vi được cho phép, xác nhận trailer đã lưu và Author vẫn là dev:

```bash
git log -1 --format=%B | git interpret-trailers --parse
git log -1 --format="%an <%ae>"
```

Đối chiếu `AI-Model` với model đã xác định; lệnh parse trailer không tự xác minh model là thật.

## Ví dụ tiêu đề sai và cách sửa

Các ví dụ sửa tiêu đề dưới đây vẫn cần trailer tương ứng nếu agent thực hiện.

| Bối cảnh | Thông điệp sai | Cách sửa |
| --- | --- | --- |
| Codex làm ticket #12, thiếu mã | `feat: add speaking lesson` | `[CHAKRA-12] Add speaking lesson` |
| Codex làm ticket #12, sai mã | `[CHAKRA-13] Add speaking lesson` | `[CHAKRA-12] Add speaking lesson` |
| Codex sửa tài liệu ngoài ticket, thiếu tiền tố | `Clarify setup steps` | `docs: clarify setup steps` |
| Codex sửa lỗi ngoài ticket, mô tả rỗng | `fix:` | `fix: correct health check` |
| Codex làm ticket #12, mô tả chung chung | `[CHAKRA-12] Update` | `[CHAKRA-12] Add speaking lesson` |
| Codex sửa tài liệu ngoài ticket, mô tả tiếng Việt | `docs: làm rõ cài đặt` | `docs: clarify setup steps` |

## Ví dụ ghi nhận agent sai và cách sửa

| Bối cảnh | Sai | Cách sửa |
| --- | --- | --- |
| Agent thực hiện | Thiếu trailer `AI-Model` | Thêm `AI-Model` đúng model của phiên, cách tiêu đề bằng dòng trống. |
| Agent thực hiện | Tiêu đề có hậu tố `by Codex` | Bỏ hậu tố; ghi nhận model chỉ bằng trailer `AI-Model`. |
| Agent thực hiện | `AI-Model:` không có giá trị | Bổ sung tên/ID model đã xác định. |
| Codex dùng `gpt-6.1-sol` | `AI-Model: Claude Opus 5.5` | Ghi `AI-Model: gpt-6.1-sol`, không sao chép model khác từ ví dụ. |
| Agent thực hiện | Thêm email vào `AI-Model` | Chỉ giữ tên/ID model, không thêm email. |
| Dev tự làm, không có agent | Thêm `AI-Model` | Bỏ trailer agent. |

Đây là quy tắc áp dụng khi soạn và review commit. Repo chưa bổ sung hook, thư viện kiểm tra commit hoặc CI để cưỡng chế tự động.
