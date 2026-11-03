---
name: chakra-systematic-debug
description: Tìm nguyên nhân gốc trước khi sửa lỗi, kiểm thử thất bại hoặc hành vi bất thường trong AI Speaking Companion; dùng khi chưa rõ nguyên nhân hoặc đã thử sửa mà lỗi vẫn còn.
argument-hint: "[lỗi hoặc lệnh thất bại]"
---

# Gỡ lỗi có hệ thống

**Luật sắt:** không sửa mã trước khi có bằng chứng về nguyên nhân gốc. Sửa triệu chứng không được coi là đã sửa lỗi.

**Đầu vào:** lỗi quan sát được, lệnh và đầu vào tái hiện, môi trường; issue hiện tại theo [AGENTS.md](../../../AGENTS.md). Không đọc hoặc in giá trị bí mật.

1. **Tái hiện tối thiểu.** Dùng lệnh hoặc thao tác nhỏ nhất tái hiện lỗi; ghi lệnh, đầu vào đã loại dữ liệu nhạy cảm, kết quả mong đợi và thực tế. Chưa tái hiện được thì thu thập thêm bằng chứng, không đoán nguyên nhân.
2. **Khoanh vùng.** Đọc luồng liên quan từ điểm vào đến điểm lỗi. Xác định phần chạy đúng và phần sai bằng bằng chứng (log, kiểm thử nhỏ, `git bisect` khi cần). Phân biệt lỗi mã với lỗi môi trường, dữ liệu hoặc cấu hình; chỉ thêm log tạm khi cần và xóa trước khi bàn giao.
3. **Nêu giả thuyết kiểm chứng được.** Viết một câu: “Nguyên nhân là X vì bằng chứng Y”. Dự đoán điều gì sẽ xảy ra nếu giả thuyết đúng, rồi kiểm tra bằng thí nghiệm nhỏ nhất. Giả thuyết sai thì cập nhật bằng chứng, không đổi mã theo cảm giác.
4. **Sửa nhỏ nhất và khóa hồi quy.** Sửa đúng nguyên nhân, không refactor ngoài phạm vi. Với kiểm thử tự động, xác nhận kiểm thử thất bại trước sửa và đạt sau sửa; nếu chỉ kiểm tra thủ công, ghi bước tái hiện trước/sau.
5. **Dừng đúng lúc.** Sau ba giả thuyết không đạt, dừng thử-sửa, tổng hợp bằng chứng đã có, nêu phần chưa biết và hỏi người dùng. Không che lỗi bằng cách nới kiểm thử, bắt lỗi rộng hơn hoặc bỏ qua lệnh.
6. **Bàn giao.** Chuyển sang [chakra-fix-bug](../chakra-fix-bug/SKILL.md) nếu lỗi thuộc issue, hoặc [chakra-verify-change](../chakra-verify-change/SKILL.md) rồi [chakra-deliver-issue](../chakra-deliver-issue/SKILL.md). Thực hiện bước cập nhật issue cuối theo AGENTS.md.

**Đầu ra:** chuỗi bằng chứng tái hiện → khoanh vùng → giả thuyết → thí nghiệm → nguyên nhân; bản sửa, kiểm thử hồi quy và kết quả kiểm chứng.

**Khi lỗi:** không tái hiện được thì báo rõ và nêu dữ liệu cần thêm; không coi “hết lỗi sau khi sửa nhiều chỗ” là bằng chứng. Không sửa kiểm thử để che lỗi. Nếu lỗi do môi trường, ghi cách khắc phục và phần chưa kiểm chứng.
