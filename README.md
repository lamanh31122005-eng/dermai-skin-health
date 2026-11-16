# DermAI — Hỗ trợ sàng lọc và nhận diện bệnh da liễu thông minh

Ứng dụng tiếng Việt để tải/chụp ảnh da và nhận thông tin sàng lọc tham khảo, kèm tư vấn AI. Mỗi tài khoản có 15 lượt chung cho phân tích ảnh và câu hỏi.

## Chạy trong Lovable

Mở dự án trong Lovable và dùng bản xem trước. Lovable Cloud cung cấp xác thực, dữ liệu và môi trường chạy phía máy chủ; không cần chạy một máy chủ riêng. Các thư viện cần thiết được khai báo trong `package.json`.

Đăng ký tài khoản, xác nhận email rồi đăng nhập. Google trả về trang đăng nhập công khai trước khi mở trang phân tích. Việc gửi email xác nhận và đăng nhập Google cần được kiểm tra thực tế với một tài khoản; việc trang đăng nhập hiển thị không chứng minh các dịch vụ này đã hoạt động.

## Chạy giao diện và máy chủ trên máy cá nhân

Cần Git, Node.js 22+ và Bun. Lấy mã nguồn từ kho Git của dự án, sau đó chạy trong thư mục dự án:

```sh
bun install
bun run dev --host 0.0.0.0 --port 8080
```

Mở `http://localhost:8080`. Một tiến trình TanStack Start phục vụ cả giao diện React và hàm máy chủ; không có ứng dụng backend riêng cần khởi động. Camera yêu cầu HTTPS hoặc localhost và quyền truy cập camera của trình duyệt.

### Cấu hình dịch vụ phía máy chủ

- Trong Lovable, giữ nguyên cấu hình Cloud tự sinh; không sửa các tệp tích hợp hay đưa khóa bí mật vào mã nguồn.
- Bản chạy độc lập cần các biến công khai `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` và các biến máy chủ `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` tương ứng với môi trường backend được phép truy cập.
- AI Gateway cần `LOVABLE_API_KEY` ở môi trường máy chủ. Dùng khóa riêng có quyền Gateway của bạn cho môi trường độc lập; không thêm tiền tố `VITE_`, không commit khóa và không chia sẻ khóa với trình duyệt.
- Việc lưu kết quả hiện sử dụng khách máy chủ có quyền đặc biệt do Cloud cung cấp. Khóa quyền đặc biệt của Cloud không thể lấy để chạy ở máy cá nhân; mã nguồn tải về không tự tạo được môi trường Cloud hoàn chỉnh. Muốn tự triển khai cần một backend độc lập do bạn quản lý và cấu hình phía máy chủ tương ứng.
- Cấu trúc dữ liệu và hàm giới hạn lượt dùng có trong `drizzle/migrations/0000_dermai_quota_and_history.sql`. Cloud quản lý việc áp dụng thay đổi dữ liệu; không chạy lại tệp này trên môi trường đã có bảng. Một backend độc lập cần áp dụng cấu trúc và chính sách bảo vệ tương đương.
- Cấu hình địa chỉ trả về xác thực cho đúng tên miền triển khai và localhost khi phát triển. Không tắt xác nhận email để bỏ qua bước thử nghiệm.

### Kiểm thử

```sh
bun run test
```

Kiểm thử kiểm tra giới hạn 15 lượt, chuẩn hóa ảnh và các địa chỉ trang. Kiểm tra đầy đủ: đăng nhập → tải JPG/PNG → phân tích → đọc kết quả → hỏi tiếp → kiểm tra số lượt giảm. Không dùng ảnh có khuôn mặt, tên hoặc thông tin nhận dạng để thử hệ thống.

## Phạm vi AI và lưu ý y tế

Ảnh được cắt vùng trung tâm, làm mượt nhẹ và chuyển thành JPEG 512×512 trong trình duyệt. Mô hình đa phương thức `openai/gpt-6-astra` trên Lovable AI Gateway phân tích ảnh; ứng dụng **chưa có mô hình da liễu chuyên biệt đã huấn luyện/kiểm định, chưa xuất vector d1 thực và chưa chạy ResNet/EfficientNet**. Các nhãn d1 trên giao diện là mô tả định hướng, không phải bằng chứng trích xuất vector. Phần trăm do AI trả về chưa được hiệu chuẩn lâm sàng.

Ảnh được gửi tới dịch vụ AI để xử lý; bảng `analyses` lưu kết quả, không lưu tệp ảnh gốc. Chỉ người sở hữu được đọc kết quả theo chính sách dữ liệu. Điều này không đồng nghĩa với chứng nhận tuân thủ quy định bảo mật y tế. Cần đánh giá chuyên môn, đồng thuận xử lý dữ liệu và kiểm định trước khi dùng trong quy trình chăm sóc thực tế.

**Hệ thống chỉ mang tính chất sàng lọc tham khảo, không thay thế cho chẩn đoán lâm sàng của bác sĩ chuyên khoa da liễu.**

## Công nghệ

- TanStack Start
- TypeScript
- React
- Tailwind CSS
