# Hướng dẫn cho trợ lý lập trình AI — AI Speaking Companion

Đọc `docs/product/PROJECT-BLUEPRINT.md`, `docs/architecture/ARCHITECTURE.md`, issue GitHub đang được chọn và đặc tả liên quan nếu có **trước khi sửa mã nguồn**.

## Bắt đầu và giữ phạm vi công việc

- Chọn issue GitHub theo yêu cầu người dùng và [hướng dẫn](docs/issues/README.md); xác định quyền triển khai, phụ thuộc và điểm dừng. Giữ issue hiện tại qua các lần tiếp tục; không tự chọn việc tiếp theo.
- Triển khai issue: dùng [chakra-deliver-issue](.agents/skills/chakra-deliver-issue/SKILL.md). Yêu cầu còn mơ hồ về mục tiêu/phạm vi: chốt trước bằng [chakra-shape-issue](.agents/skills/chakra-shape-issue/SKILL.md). Sửa lỗi: dùng [chakra-fix-bug](.agents/skills/chakra-fix-bug/SKILL.md); lỗi chưa rõ nguyên nhân thì dùng [chakra-systematic-debug](.agents/skills/chakra-systematic-debug/SKILL.md). Hai luồng dùng chung [chakra-verify-change](.agents/skills/chakra-verify-change/SKILL.md) và [chakra-github-delivery](.agents/skills/chakra-github-delivery/SKILL.md). Sửa chính quy trình skill: dùng [chakra-writing-skills](.agents/skills/chakra-writing-skills/SKILL.md).
- Mặc định một agent thực hiện. Review bằng công cụ đã có trong phiên; không thêm hệ thống review hoặc bắt buộc agent phụ.
- GitHub issue là nơi lưu yêu cầu, trạng thái và kết quả công việc. Không tạo bản issue, báo cáo tiến độ hoặc bản nháp PR bằng Markdown cục bộ. Tài liệu sản phẩm/kiến trúc và hướng dẫn dùng lại vẫn được quản lý trong repo.
- Trong quá trình làm, chỉ cập nhật issue/PR khi người dùng yêu cầu; giữ ghi chú kiểm chứng trong ngữ cảnh phiên và trao đổi tiến độ qua chat.
- **Bước cuối bắt buộc:** cập nhật issue GitHub với kết quả hoặc trở ngại, liên kết tiêu chí nghiệm thu → file → bằng chứng kiểm chứng, phạm vi review, giới hạn và commit/PR nếu có. Giữ nguyên yêu cầu gốc; dùng lại mục/bình luận bàn giao phù hợp thay vì tạo trùng. Sau đó xác nhận cập nhật thành công rồi mới bàn giao qua chat. Không tự đóng issue hay coi review của AI là phê duyệt. Nếu GitHub lỗi, báo rõ bước này chưa thực hiện được; không ghi bàn giao hoàn tất. Chế độ chạy thử không ghi bên ngoài chỉ nêu nội dung dự kiến, không gửi cập nhật.
- **Góp ý cho skill sau bàn giao:** nếu phiên có bằng chứng skill/quy tắc gây vướng (người dùng phải sửa hướng, agent phải quay lại, tình huống skill chưa nói tới), đề xuất tối đa 3 cải tiến qua chat, mỗi mục kèm bằng chứng. Soi theo: mất nhiều bước mới tìm ra file/thông tin; lỗi mà kiểm tra tự động bắt được (lỗi có khuôn cố định thì đề xuất thêm kiểm tra máy trước khi thêm quy tắc chữ); lệnh gọi công cụ tốn kém; câu hướng dẫn không làm đổi hành vi agent. Chỉ tạo issue GitHub cho mục người dùng đồng ý rõ, sau khi tìm issue trùng. Không có vướng mắc thì bỏ qua; không tự sửa skill để áp dụng góp ý.
- Yêu cầu rõ “đến PR nháp” cho phép commit, push nhánh và tạo/cập nhật PR nháp trong phạm vi đó; giữ quyền đã cho trong phiên. Với yêu cầu chỉ triển khai, chuẩn bị và kiểm chứng trên máy trước khi hỏi quyền bàn giao GitHub. Các thao tác được bảo vệ vẫn theo mục Thẩm quyền và phạm vi.

## Ngôn ngữ làm việc

- **Tiếng Việt là ngôn ngữ mặc định của repo.** Chủ dự án đang học tiếng Anh ở mức A1–B1; viết rõ ràng, dùng câu ngắn và giải thích thuật ngữ cần thiết.
- Viết bằng tiếng Việt đối với: trao đổi với người dùng, quy tắc cho agent, tài liệu, yêu cầu, tiêu chí nghiệm thu, tiêu đề/nội dung issue, PR, báo cáo kiểm tra và chú thích giải thích trong mã nguồn.
- **Thông điệp commit dùng tiếng Anh**, ngắn gọn theo [quy tắc commit](docs/COMMIT-RULES.md): thuộc ticket dùng `[CHAKRA-X]`, ngoài ticket dùng tiền tố hiện có. Không thêm hậu tố `by <agent name>` vào tiêu đề. Agent thực hiện thì thêm trailer `AI-Model: <model>` đúng model đã dùng, không cần email của agent; giữ Author của dev. Dev tự làm không thêm `by` và không cần `AI-Model`. Không sửa lại lịch sử commit chỉ để áp dụng quy tắc mới.
- **Cấu hình CI dùng tiếng Anh**, gồm tên workflow, job, step, chú thích và thông báo tự viết trong workflow. Tài liệu hướng dẫn CI, issue, PR và trao đổi vẫn dùng tiếng Việt; giữ nguyên log do công cụ sinh ra.
- Giữ nguyên tên sản phẩm/thư viện, định danh trong mã, tên biến, khóa dữ liệu, tên file/đường dẫn, mã issue, tên skill, lệnh và cú pháp mà công cụ yêu cầu. Ví dụ: `GET /health`, `status`, `pnpm test`, `SKILL.md`, `chakra-deliver-issue`.
- Với lỗi hoặc kết quả từ công cụ, giữ nguyên phần trích dẫn cần đối chiếu và giải thích ý nghĩa bằng tiếng Việt. Khi dẫn tài liệu tiếng Anh, tóm tắt thông tin cần dùng bằng tiếng Việt.
- Nội dung luyện tiếng Anh trong sản phẩm tuân theo thiết kế bài học; không tự dịch phần hội thoại/bài tập tiếng Anh chỉ vì quy tắc ngôn ngữ của repo.
- Không coi việc dịch tài liệu là thay đổi quyết định sản phẩm, kiến trúc, phạm vi hay trạng thái phê duyệt.

Các thuật ngữ thường dùng: **agent** là trợ lý AI; **skill** là hướng dẫn tái sử dụng cho một loại việc; **issue** là phiếu công việc; **branch** là nhánh Git; **commit** là bản ghi thay đổi; **PR** là đề xuất gộp thay đổi; **review** là kiểm tra, đánh giá trước khi chấp nhận.

## Thẩm quyền và phạm vi

1. Các quyết định đã duyệt trong blueprint (bản thiết kế tổng thể) là ràng buộc bắt buộc.
2. Chỉ triển khai **công việc đang được chọn**.
3. Khi thiếu chi tiết nhỏ, chọn cách đơn giản, dễ bảo trì nhất và ghi lại. Chỉ đề xuất ADR (bản ghi quyết định kiến trúc) khi quyết định đủ cả ba: khó đảo ngược, người đọc sau sẽ thắc mắc nếu thiếu bối cảnh, và có đánh đổi thật giữa các phương án; không tự sửa quyết định đã duyệt.
4. Không gộp PR, triển khai hệ thống, thay đổi thanh toán, thay khóa bí mật hoặc thực hiện thao tác cơ sở dữ liệu có thể phá hủy dữ liệu khi chưa được người dùng cho phép rõ ràng.

## Quy ước kiến trúc

- Bật chế độ kiểm tra chặt (`strict`) của TypeScript. Giữ hướng phụ thuộc giữa các tầng và gói trong workspace theo một chiều.
- Web chỉ dùng hợp đồng dữ liệu chung, không nhập mã backend. API chỉ dùng hợp đồng chung, không nhập mã giao diện. Gói dùng chung phải hoạt động độc lập với nền tảng và không gây tác dụng phụ khi được nạp.
- Ưu tiên khai báo rõ cấu trúc yêu cầu/phản hồi và kiểm tra dữ liệu tại ranh giới hệ thống; Zod là lựa chọn mặc định được đề xuất.
- Đặt nghiệp vụ ngoài hàm xử lý HTTP. Việc gọi SDK của nhà cung cấp phải nằm sau lớp chuyển đổi riêng.
- Ưu tiên ít thư viện phụ thuộc và lỗi có thể quan sát được thay vì thêm khung trừu tượng phức tạp.
- Không thêm hàng đợi, Redis, Kubernetes, cơ sở dữ liệu vector hoặc hệ thống nhiều agent chạy phối hợp trong sản phẩm khi chưa có quyết định riêng được duyệt.

## Bảo mật và quyền riêng tư

- Không đưa thông tin đăng nhập, file `.env` thật, cookie, token truy cập hoặc âm thanh/bản chép lời của người dùng vào dữ liệu kiểm thử hay nhật ký; không commit các dữ liệu này.
- Mọi thao tác đọc/ghi sau khi có đăng nhập phải kiểm tra tài nguyên thuộc đúng người dùng.
- Không xem bản chép lời là bằng chứng chính xác về phát âm; công cụ nhận dạng giọng nói có thể nghe sai.
- Không tự động thử lại thao tác có thể tạo kết quả trùng hoặc phát sinh phí nếu chưa có cơ chế chống xử lý trùng ổn định.
- Không gọi trực tiếp API của nhà cung cấp từ mã PWA chạy trên trình duyệt.

## Kiểm thử và bàn giao

- CI kiểm tra chất lượng PR chỉ chạy khi PR sẵn sàng review, gồm lúc chuyển sang `Ready for review` và các lần cập nhật commit sau đó; bỏ qua PR nháp.
- Mỗi thay đổi cần được kiểm tra phù hợp với mức rủi ro.
- Kiểm thử không tự lặp lại: giá trị mong đợi là giá trị cụ thể, ví dụ tính tay hoặc giá trị trong đặc tả, không tính lại theo cách mã tính. Kiểm thử qua giao diện công khai của đối tượng; không mock thành phần nội bộ hay đọc thẳng cơ sở dữ liệu khi đã có API để gọi.
- `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build` phải chạy được từ thư mục gốc và cho kết quả đạt.
- Với thay đổi giao diện, chạy thêm `pnpm check:ui` (axe-core + Playwright ở 320/390/1280) bên cạnh kiểm tra tay. Từ CHAKRA-108 job CI `Rendered UI checks` không còn `continue-on-error`, nên lỗi P0 làm job đỏ và chặn deploy production; lệnh quét màn hình công khai và sau đăng nhập bằng fixture, nhưng không thay thế kiểm tra focus, reduced motion, zoom 200%, i18n hoặc trạng thái cần micro/âm thanh thật.
- Không gọi AI thật có tính phí trong kiểm tra CI thông thường; dùng phản hồi giả lập để kiểm thử có kết quả ổn định.
- Cập nhật tài liệu khi giao diện lập trình hoặc lệnh thay đổi; báo cáo chính xác lệnh đã chạy và phần chưa kiểm chứng.
- Giữ PR nhỏ. Viết tóm tắt, bằng chứng kiểm tra và giới hạn đã biết bằng tiếng Việt; thêm ảnh chụp khi giao diện thay đổi đáng kể.

## Điều kiện hoàn tất công việc

Đáp ứng tiêu chí nghiệm thu; không lộ bí mật; các kiểm tra liên quan đạt; tài liệu được cập nhật; đã yêu cầu người dùng review. Không ghi kiểm thử đạt khi chưa thực sự chạy.
