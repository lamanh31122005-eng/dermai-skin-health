import { createFileRoute, Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/Logo";
import hero from "@/assets/hero-derm.jpg";
import { Camera, ShieldCheck, Cpu, Stethoscope, Lock } from "lucide-react";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "DermAI - Hỗ trợ sàng lọc và nhận diện bệnh da liễu thông minh" },
      { name: "description", content: "Chụp hoặc tải ảnh vùng da, AI phân tích vector đặc trưng d1 và trả về nhóm bệnh, độ tin cậy, mức cảnh báo rủi ro." },
      { property: "og:title", content: "DermAI - Sàng lọc da liễu bằng AI" },
      { property: "og:description", content: "Phân tích ảnh tổn thương da bằng Deep Learning, kèm cảnh báo rủi ro và Bác sĩ AI tư vấn." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

const features = [
  { icon: Camera, title: "Tải lên hoặc chụp trực tiếp", text: "Hỗ trợ JPG/PNG và camera điện thoại, webcam với khung căn chỉnh." },
  { icon: Cpu, title: "Vector đặc trưng d1", text: "Ảnh được chuẩn hóa 512×512, khử nhiễu và trích xuất đặc trưng trước khi phân loại." },
  { icon: ShieldCheck, title: "Cảnh báo 3 mức rủi ro", text: "Xanh – Vàng – Đỏ giúp bạn biết khi nào cần đi khám ngay." },
  { icon: Stethoscope, title: "Hỏi Bác sĩ AI", text: "Đặt câu hỏi về kết quả, tối đa 15 lượt cho mỗi tài khoản." },
];

function Index() {
  return (
    <div className="min-h-screen bg-hero">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
        <Logo />
        <Button asChild variant="outline"><Link to="/auth">Đăng nhập</Link></Button>
      </header>
      <section className="mx-auto grid max-w-6xl items-center gap-10 px-5 pb-16 pt-6 md:grid-cols-2 md:pt-14">
        <div>
          <span className="inline-flex items-center gap-2 rounded-full bg-secondary px-3 py-1 text-xs font-medium text-secondary-foreground">
            <Lock className="h-3.5 w-3.5" /> Bảo mật dữ liệu y tế · Bắt buộc đăng nhập
          </span>
          <h1 className="mt-5 text-4xl font-bold leading-tight md:text-5xl">
            Sàng lọc bệnh da liễu <span className="text-gradient">thông minh</span> chỉ trong vài giây
          </h1>
          <p className="mt-4 max-w-lg text-muted-foreground">
            DermAI dùng mô hình học sâu để nhận diện Viêm da cơ địa, Nấm da, Vảy nến, Mụn trứng cá, Dày sừng tiết bã và các tổn thương nghi ác tính.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button asChild variant="hero" size="lg"><Link to="/app">Bắt đầu phân tích</Link></Button>
            <Button asChild variant="ghost" size="lg"><a href="#tinh-nang">Tìm hiểu thêm</a></Button>
          </div>
        </div>
        <div className="relative">
          <img src={hero} alt="Máy soi da phân tích vùng tổn thương" width={1280} height={960} className="rounded-3xl shadow-elegant" />
        </div>
      </section>
      <section id="tinh-nang" className="mx-auto grid max-w-6xl gap-4 px-5 pb-20 sm:grid-cols-2 lg:grid-cols-4">
        {features.map((f) => (
          <div key={f.title} className="rounded-2xl border bg-card p-5 shadow-card">
            <f.icon className="h-6 w-6 text-primary" />
            <h3 className="mt-3 font-semibold">{f.title}</h3>
            <p className="mt-1 text-sm text-muted-foreground">{f.text}</p>
          </div>
        ))}
      </section>
      <footer className="border-t py-6 text-center text-xs text-muted-foreground">
        Hệ thống chỉ mang tính chất sàng lọc tham khảo, không thay thế cho chẩn đoán lâm sàng của bác sĩ chuyên khoa da liễu.
      </footer>
    </div>
  );
}
