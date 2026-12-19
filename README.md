# DermAI — Hỗ trợ sàng lọc và nhận diện bệnh da liễu thông minh

Ứng dụng tiếng Việt cho phép khách tải/chụp ảnh vùng da, mô tả triệu chứng và nhận giải thích sàng lọc cùng hướng dẫn bước tiếp theo bằng AI. Không cần đăng nhập để sàng lọc. Chỉ tính năng hỏi bác sĩ yêu cầu tài khoản, tối đa 15 câu hỏi mỗi tháng.

## Vai trò và bảng điều khiển

- **Người dùng** tại `/dashboard`: cập nhật tên hiển thị, xem hạn mức tháng, lịch sử tư vấn AI và phản hồi bác sĩ.
- **Bác sĩ** tại `/doctor`: theo dõi toàn bộ hội thoại tư vấn AI, xem bối cảnh sàng lọc và gửi phản hồi trực tiếp cho người dùng. Bác sĩ cũng cập nhật được chuyên khoa trong hồ sơ.
- **Quản trị viên** tại `/admin`: xem số liệu hoạt động, danh sách tài khoản, hạn mức và thay đổi vai trò. Quản trị viên không thể tự gỡ quyền quản trị của chính mình.
- Vai trò nằm trong bảng `user_roles`, tách khỏi hồ sơ. Quyền được kiểm tra lại trong từng hàm máy chủ và bằng chính sách bảo vệ dữ liệu; giao diện không phải là ranh giới bảo mật.

## Chạy trong Lovable

Mở dự án trong Lovable và dùng bản xem trước. Lovable Cloud cung cấp xác thực, dữ liệu và môi trường chạy phía máy chủ; không cần khởi động một ứng dụng backend riêng. Các thư viện cần thiết được khai báo trong `package.json`.

Người dùng thông thường đăng ký, xác nhận email rồi đăng nhập. Luồng Google trả về trang đăng nhập công khai để phiên được nạp trước khi mở dashboard theo vai trò.

## Chạy giao diện và máy chủ trên máy cá nhân

Cần Git, Node.js 22+ và Bun. Lấy mã nguồn từ kho Git của dự án, sau đó chạy trong thư mục dự án:

```sh
bun install
cp .dev.vars.example .dev.vars
ollama pull llama3.2-vision:11b
bun run dev --host 0.0.0.0 --port 8080
```

Trước đó, cài [Ollama](https://ollama.com/download) và chạy lệnh tải mô hình ở trên. Mở `http://localhost:8080`. Một tiến trình TanStack Start phục vụ cả giao diện React và hàm máy chủ; ảnh được phân tích trực tiếp trên máy qua Ollama khi phát triển cục bộ. Camera yêu cầu HTTPS hoặc localhost và quyền truy cập camera của trình duyệt. Nếu từ chối quyền, người dùng có thể thử lại hoặc chuyển sang tải ảnh.

### Cấu hình dịch vụ phía máy chủ

- Trong Lovable, giữ nguyên cấu hình Cloud tự sinh; không sửa các tệp tích hợp hay đưa khóa bí mật vào mã nguồn.
- Bản chạy độc lập cần các biến công khai `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` và các biến máy chủ `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` tương ứng với backend được phép truy cập.
- Khi chạy cục bộ, `.dev.vars` chọn Ollama tại `http://127.0.0.1:11434`; giữ nguyên cấu hình này để ảnh không rời khỏi máy vì mục đích suy luận.
- Bản preview và phát hành trên Lovable dùng Cloudflare Workers AI qua kết nối Cloudflare của dự án. Mô hình đa phương thức `@cf/meta/llama-4-scout-17b-16e-instruct` cần `CLOUDFLARE_ACCOUNT_ID` và kết nối Cloudflare đã liên kết; không chép token vào `.dev.vars` hoặc mã nguồn.
- Hạn mức miễn phí Workers AI hiện là 10.000 Neurons/ngày cho mỗi tài khoản; vượt mức này trên gói trả phí có thể phát sinh phí. Xem [giá Workers AI](https://developers.cloudflare.com/workers-ai/platform/pricing/).
- Bản production Cloudflare Workers cần các binding `SUPABASE_URL` và `SUPABASE_PUBLISHABLE_KEY` (có thể dùng URL/key `VITE_` được đóng gói lúc build cho các binding công khai) cùng secret `SUPABASE_SERVICE_ROLE_KEY` cho thao tác quản trị và kho ảnh few-shot. Thêm chúng trong Worker → Settings → Variables and Secrets; không đặt service-role key ở biến `VITE_`.
- Server functions đọc cấu hình Worker từ request runtime của Nitro/Cloudflare, đồng thời hỗ trợ biến môi trường khi chạy cục bộ.
- Các thao tác quản trị tài khoản cần khóa máy chủ do Cloud cung cấp. Khóa này không được gửi tới trình duyệt. Muốn tự triển khai cần backend độc lập và cấu hình máy chủ tương ứng.
- Cấu trúc dữ liệu nằm trong `drizzle/migrations`. Cloud quản lý việc áp dụng thay đổi; không chạy lại các tệp trên môi trường đã có bảng. Một backend độc lập cần áp dụng cấu trúc và chính sách bảo vệ tương đương.
- Cấu hình địa chỉ trả về xác thực cho đúng tên miền triển khai và localhost khi phát triển. Các tài khoản mẫu được tạo riêng ở trạng thái đã xác nhận; quy trình đăng ký thông thường vẫn giữ xác nhận email.

### Kiểm thử

```sh
bun run test
```

Kiểm thử bao gồm giới hạn 15 câu hỏi, chuẩn hóa ảnh, quyền vào dashboard và địa chỉ trang. Luồng kiểm tra đầy đủ: mở sàng lọc không đăng nhập → tải/chụp ảnh → nhập triệu chứng → phân tích → đăng nhập người dùng → hỏi AI → kiểm tra lịch sử → đăng nhập bác sĩ → phản hồi → kiểm tra phản hồi ở tài khoản người dùng → đăng nhập quản trị viên → đổi vai trò.

Không dùng ảnh có khuôn mặt, tên hoặc thông tin nhận dạng để thử hệ thống.

## Phạm vi AI và lưu ý y tế

Ảnh được cắt vùng trung tâm, làm mượt nhẹ và chuyển thành JPEG 512×512 trong trình duyệt. Mô hình đa phương thức Llama 4 Scout qua Workers AI phân tích ảnh kết hợp triệu chứng; khi chạy VS Code, mô hình Llama 3.2 Vision chạy qua Ollama trên máy. Ứng dụng chưa có mô hình da liễu chuyên biệt đã được huấn luyện hoặc kiểm định; phần trăm phù hợp do AI trả về chưa được hiệu chuẩn lâm sàng.

Kho few-shot dùng bucket Supabase riêng tư `few-shot-private`; metadata gồm nhãn, nguồn, giấy phép, người tải lên và trạng thái duyệt. Bác sĩ tải JPG/PNG lên ở trạng thái chờ duyệt; quản trị viên cấp quyền reviewer riêng cho bác sĩ được phép duyệt. Chỉ ảnh đã duyệt mới được backend lấy (tối đa 3 ảnh mỗi lần phân tích) và gửi tới dịch vụ AI đang cấu hình. Client không nhận public URL, ảnh chờ/từ chối không được đưa vào inference. Thay đổi này thay backend lưu trữ/duyệt few-shot, không thay thế AI gateway Lovable đang có. Áp dụng migration `supabase/migrations/20261218090000_few_shot_reference_review.sql` lên Supabase trước khi dùng (`supabase db push` với project đã được liên kết). Ảnh mẫu cần được phép sử dụng, có nguồn/giấy phép rõ ràng và được bác sĩ xác minh; few-shot không chứng minh độ chính xác hay thay thế kiểm định lâm sàng.

Ảnh bệnh nhân được gửi tới dịch vụ AI để xử lý nhưng không được lưu. Người dùng đã đăng nhập có thể chủ động lưu kết quả sàng lọc và ghi chú văn bản vào lịch sử cá nhân; ảnh gốc và ảnh đã xử lý không được lưu. Ảnh tham chiếu few-shot là kho riêng tách biệt, chỉ nhận ảnh có nguồn/giấy phép và qua bước duyệt; không lấy ảnh bệnh nhân từ luồng sàng lọc tự động. Hội thoại hỏi bác sĩ được lưu riêng, gồm bối cảnh sàng lọc dạng văn bản, câu hỏi, câu trả lời AI và phản hồi bác sĩ. Người dùng chỉ đọc được hội thoại và kết quả sàng lọc của mình; bác sĩ có quyền theo dõi hội thoại và phản hồi; quản trị viên có quyền giám sát theo chính sách dữ liệu.

Điều này không đồng nghĩa với chứng nhận tuân thủ quy định bảo mật y tế. Cần đánh giá chuyên môn, đồng thuận xử lý dữ liệu và kiểm định trước khi dùng trong quy trình chăm sóc thực tế.

**Hệ thống chỉ mang tính chất sàng lọc tham khảo, không thay thế cho chẩn đoán lâm sàng của bác sĩ chuyên khoa da liễu.**

## Công nghệ

- TanStack Start
- TypeScript
- React
- Tailwind CSS
