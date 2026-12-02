# Chuyển DermAI sang Cloudflare Workers AI

## Phạm vi
- Thay các lệnh gọi AI Gateway bằng Cloudflare Workers AI cho sàng lọc ảnh và hỏi Bác sĩ AI.
- Giữ nguyên xử lý ảnh trong trình duyệt, sàng lọc khách không lưu ảnh/kết quả, xác thực, hạn mức 15 câu hỏi/tháng và cảnh báo y tế.
- Chuẩn bị chạy cục bộ từ VS Code và đóng gói để triển khai Worker trên Cloudflare; không giả định AI chạy ngoại tuyến.

## Cách thực hiện
- Gọi REST API phía máy chủ bằng mô hình đa phương thức `@cf/meta/llama-4-scout-17b-16e-instruct`; kiểm tra phản hồi và xử lý lỗi hết hạn mức, xác thực và lỗi dịch vụ.
- Thêm cấu hình mẫu an toàn cho thông tin tài khoản/token, lệnh chạy cục bộ và Wrangler; không đưa token vào mã trình duyệt hoặc Git.
- Cập nhật README, roadmap và quy tắc kiến trúc; thêm kiểm thử cho đọc/phân tích phản hồi AI.

## Kiểm tra
- Chạy kiểm thử liên quan và xác nhận bản dựng không lỗi.
- Kiểm thử gọi mô hình thật nếu có thông tin truy cập Cloudflare; nếu chưa có, báo rõ bước cấu hình còn thiếu.

## Chi tiết kỹ thuật
- Mô hình được chọn hỗ trợ ảnh và hội thoại. Hạn mức miễn phí Cloudflare hiện là 10.000 Neurons/ngày, dùng chung theo tài khoản; vượt hạn mức miễn phí có thể cần gói trả phí.
- Ứng dụng tiếp tục dùng Lovable Cloud cho xác thực/dữ liệu; triển khai toàn bộ nghiệp vụ quản trị trên Cloudflare còn phụ thuộc các thông tin backend mà dự án hiện không thể lấy từ Lovable Cloud.
