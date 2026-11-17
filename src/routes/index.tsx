import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Camera, ShieldCheck, ScanFace, Stethoscope, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/Logo";
import { supabase } from "@/integrations/supabase/client";
import { dashboardPath, type AppRole } from "@/lib/account";
import hero from "@/assets/hero-derm.jpg";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "DermAI - Hỗ trợ sàng lọc và nhận diện bệnh da liễu thông minh" },
      { name: "description", content: "Chụp hoặc tải ảnh vùng da, mô tả triệu chứng và nhận giải thích sàng lọc cùng hướng dẫn bước tiếp theo bằng AI." },
      { property: "og:title", content: "DermAI - Sàng lọc da liễu bằng AI" },
      { property: "og:description", content: "Sàng lọc da liễu không cần đăng nhập, kèm mức ưu tiên và tư vấn bác sĩ khi cần." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

const features = [
  { icon: Camera, title: "Tải lên hoặc chụp trực tiếp", text: "Hỗ trợ JPG/PNG, camera điện thoại và webcam với khung căn chỉnh vùng da." },
  { icon: ScanFace, title: "AI phân tích ảnh và triệu chứng", text: "Ảnh được chuẩn hóa 512×512 trước khi AI kết hợp mô tả để tạo giải thích sàng lọc." },
  { icon: ShieldCheck, title: "Cảnh báo 3 mức rủi ro", text: "Xanh – Vàng – Đỏ giúp bạn biết khi nào cần đi khám ngay." },
  { icon: Stethoscope, title: "Hỏi bác sĩ khi cần", text: "Đăng nhập để hỏi Bác sĩ AI tối đa 15 câu mỗi tháng và nhận phản hồi bác sĩ." },
];

function AccountLink() {
  const [destination, setDestination] = useState<string | null>(null);
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(async ({ data }) => {
      if (!active) return;
      if (!data.session) {
        setDestination("/auth");
        return;
      }
      setSignedIn(true);
      const { data: roles } = await supabase.from("user_roles").select("role");
      if (!active) return;
      setDestination(dashboardPath((roles?.map((row) => row.role) ?? []) as AppRole[]));
    });
    return () => { active = false; };
  }, []);

  return <Button asChild variant="outline"><Link to={destination ?? "/auth"}>{signedIn ? "Bảng điều khiển" : "Đăng nhập"}</Link></Button>;
}

function Index() {
  return (
    <div className="min-h-screen bg-hero">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
        <Logo />
        <AccountLink />
      </header>
      <section className="mx-auto grid max-w-6xl items-center gap-10 px-5 pb-16 pt-6 md:grid-cols-2 md:pt-14">
        <div>
          <span className="inline-flex items-center gap-2 rounded-full bg-secondary px-3 py-1 text-xs font-medium text-secondary-foreground">
            <Lock className="h-3.5 w-3.5" /> Không cần đăng nhập để sàng lọc
          </span>
          <h1 className="mt-5 text-4xl font-bold leading-tight md:text-5xl">
            Sàng lọc bệnh da liễu <span className="text-gradient">thông minh</span> chỉ trong vài giây
          </h1>
          <p className="mt-4 max-w-lg text-muted-foreground">
            Chụp hoặc tải ảnh, mô tả triệu chứng để AI tạo giải thích dễ hiểu, mức ưu tiên và hướng dẫn bước tiếp theo phù hợp.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button asChild variant="hero" size="lg"><Link to="/app">Bắt đầu sàng lọc miễn phí</Link></Button>
            <Button asChild variant="ghost" size="lg"><a href="#tinh-nang">Tìm hiểu thêm</a></Button>
          </div>
        </div>
        <div className="relative">
          <img src={hero} alt="Máy soi da phân tích vùng tổn thương" width={1280} height={960} className="rounded-3xl shadow-elegant" />
        </div>
      </section>
      <section id="tinh-nang" className="mx-auto grid max-w-6xl gap-4 px-5 pb-20 sm:grid-cols-2 lg:grid-cols-4">
        {features.map((feature) => (
          <div key={feature.title} className="rounded-2xl border bg-card p-5 shadow-card">
            <feature.icon className="h-6 w-6 text-primary" />
            <h3 className="mt-3 font-semibold">{feature.title}</h3>
            <p className="mt-1 text-sm text-muted-foreground">{feature.text}</p>
          </div>
        ))}
      </section>
      <footer className="border-t py-6 text-center text-xs text-muted-foreground">
        Hệ thống chỉ mang tính chất sàng lọc tham khảo, không thay thế cho chẩn đoán lâm sàng của bác sĩ chuyên khoa da liễu.
      </footer>
    </div>
  );
}
