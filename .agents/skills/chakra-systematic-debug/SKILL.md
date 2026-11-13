---
name: chakra-systematic-debug
description: Dùng khi lỗi, kiểm thử thất bại hoặc hành vi bất thường trong AI Speaking Companion chưa rõ nguyên nhân, hoặc đã thử sửa mà lỗi vẫn còn; không sửa mã trước khi có bằng chứng về nguyên nhân gốc.
argument-hint: "[lỗi hoặc lệnh thất bại]"
---

# Gỡ lỗi có hệ thống

**Luật sắt:** không sửa mã trước khi có bằng chứng về nguyên nhân gốc. Sửa triệu chứng không được coi là đã sửa lỗi.

**Đầu vào:** lỗi quan sát được, lệnh và đầu vào tái hiện, môi trường; issue hiện tại theo [AGENTS.md](../../../AGENTS.md). Không đọc hoặc in giá trị bí mật.

1. **Tái hiện bằng một lệnh đỏ.** Bước này xong khi có **một lệnh đã chạy** (kiểm thử, `inject`, bước Playwright…) đỏ đúng triệu chứng được báo, không phải một lỗi gần giống, cho cùng kết quả mỗi lần và chạy trong vài giây. Lỗi lúc có lúc không: mục tiêu là tỷ lệ tái hiện cao và cố định (lặp lệnh 100 lần, chạy song song, thêm tải hoặc độ trễ), không cần tái hiện sạch. Lỗi hiệu năng: lệnh đỏ là phép đo có mốc ban đầu (thời gian, profiler, kế hoạch truy vấn); đo trước, sửa sau, dùng phép đo thay cho log. Ghi lệnh, đầu vào đã loại dữ liệu nhạy cảm, kết quả mong đợi và thực tế. Sau đó bỏ bớt từng dữ liệu, bước hoặc điều kiện khi lệnh vẫn đỏ. Chưa có lệnh đỏ thì không sang bước 3; nêu những gì đã thử và dữ liệu/môi trường còn thiếu, không đoán nguyên nhân.
2. **Khoanh vùng.** Đọc luồng liên quan từ điểm vào đến điểm lỗi. Xác định phần chạy đúng và phần sai bằng bằng chứng (log, kiểm thử nhỏ, `git bisect` khi cần). Phân biệt lỗi mã với lỗi môi trường, dữ liệu hoặc cấu hình. Chỉ thêm log tạm khi cần; gắn tiền tố `[DEBUG-<4 ký tự hex>]` để trước khi bàn giao `rg '\[DEBUG-'` không còn kết quả.
3. **Xếp hạng giả thuyết.** Liệt kê 3–5 giả thuyết theo khả năng, mỗi cái dạng “Nguyên nhân là X vì bằng chứng Y; nếu đúng thì đổi Z sẽ làm lệnh ở bước 1 chuyển xanh”. Giả thuyết không có dự đoán thì bỏ. Cho người dùng xem danh sách trước khi thử. Thử từng giả thuyết, mỗi lần chỉ đổi một yếu tố. Giả thuyết sai thì cập nhật bằng chứng, không đổi mã theo cảm giác.
4. **Sửa nhỏ nhất và khóa hồi quy.** Sửa đúng nguyên nhân, không refactor ngoài phạm vi. Viết kiểm thử hồi quy tại điểm kiểm thử tái hiện đúng chuỗi gây lỗi như ở nơi gọi thật; nếu chỉ có điểm quá nông (ví dụ lỗi cần nhiều nơi gọi nhưng kiểm thử chỉ dựng một), ghi đó là phát hiện về kiến trúc thay vì viết kiểm thử tạo cảm giác an toàn. Với kiểm thử tự động, xác nhận kiểm thử thất bại trước sửa và đạt sau sửa; nếu tạo trạng thái đỏ bằng cách sửa tạm mã hoặc dữ liệu mẫu, `diff` với bản gốc để chứng minh thay đổi đã áp dụng. Nếu chỉ kiểm tra thủ công, ghi bước tái hiện trước/sau. Trước khi bàn giao, chạy lại lệnh ở bước 1 trên kịch bản gốc (chưa rút gọn) và thấy xanh. Ghi giả thuyết đúng vào commit/PR để người gỡ lỗi sau học được.
5. **Dừng đúng lúc.** Sau ba giả thuyết không đạt, dừng thử-sửa, tổng hợp bằng chứng đã có, nêu phần chưa biết và hỏi người dùng. Không che lỗi bằng cách nới kiểm thử, bắt lỗi rộng hơn hoặc bỏ qua lệnh.
6. **Bàn giao.** Chuyển sang [chakra-fix-bug](../chakra-fix-bug/SKILL.md) nếu lỗi thuộc issue, hoặc [chakra-verify-change](../chakra-verify-change/SKILL.md) rồi [chakra-deliver-issue](../chakra-deliver-issue/SKILL.md). Thực hiện bước cập nhật issue cuối theo AGENTS.md.

**Đầu ra:** chuỗi bằng chứng tái hiện → khoanh vùng → giả thuyết → thí nghiệm → nguyên nhân; bản sửa, kiểm thử hồi quy và kết quả kiểm chứng.

**Khi lỗi:** không tái hiện được thì báo rõ và nêu dữ liệu cần thêm; không coi “hết lỗi sau khi sửa nhiều chỗ” là bằng chứng. Không sửa kiểm thử để che lỗi. Nếu lỗi do môi trường, ghi cách khắc phục và phần chưa kiểm chứng.
