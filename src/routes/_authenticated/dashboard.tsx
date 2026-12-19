import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { MessageCircle, Plus, UserRound } from "lucide-react";
import { toast } from "sonner";
import { DashboardError, DashboardLoading, DashboardShell } from "@/components/DashboardShell";
import { ConsultationView, STATUS_LABELS } from "@/components/ConsultationView";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { getUserDashboard } from "@/lib/dashboard.functions";
import { updateMyProfile } from "@/lib/account.functions";
import { clampConfidence, remainingQuota, RISK_INFO } from "@/lib/dermai";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({
    meta: [
      { title: "Bảng điều khiển của tôi - DermAI" },
      { name: "description", content: "Quản lý hồ sơ, hạn mức hỏi bác sĩ và lịch sử tư vấn trên DermAI." },
      { property: "og:title", content: "Bảng điều khiển của tôi - DermAI" },
      { property: "og:description", content: "Theo dõi hạn mức và phản hồi bác sĩ dành cho bạn." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: UserDashboard,
});

function UserDashboard() {
  const queryClient = useQueryClient();
  const fetchDashboard = useServerFn(getUserDashboard);
  const saveProfile = useServerFn(updateMyProfile);
  const { data, error, isLoading } = useQuery({ queryKey: ["user-dashboard"], queryFn: fetchDashboard, refetchInterval: 15000 });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [specialty, setSpecialty] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!data) return;
    setDisplayName(data.profile.displayName);
    setSpecialty(data.profile.specialty ?? "");
    if (!selectedId && data.consultations[0]) setSelectedId(data.consultations[0].id);
  }, [data, selectedId]);

  if (isLoading) return <DashboardLoading />;
  if (error || !data) return <DashboardError message={error?.message ?? ""} />;
  const selected = data.consultations.find((item) => item.id === selectedId) ?? null;
  const left = remainingQuota(data.quota.used, data.quota.max);

  async function submitProfile(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    try {
      await saveProfile({ data: { displayName, specialty } });
      await queryClient.invalidateQueries({ queryKey: ["user-dashboard"] });
      toast.success("Đã cập nhật hồ sơ.");
    } catch (saveError) {
      toast.error(saveError instanceof Error ? saveError.message : "Không thể lưu hồ sơ.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <DashboardShell title={`Xin chào, ${data.profile.displayName}`} subtitle="Theo dõi hạn mức, hồ sơ và các phản hồi dành cho bạn." roles={data.roles}>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border bg-card p-5 shadow-card"><div className="text-sm text-muted-foreground">Lượt hỏi còn lại tháng này</div><div className="mt-2 text-3xl font-bold text-primary">{left}/{data.quota.max}</div><Progress value={data.quota.max === 0 ? 0 : (left / data.quota.max) * 100} className="mt-3" /></div>
        <div className="rounded-2xl border bg-card p-5 shadow-card"><div className="text-sm text-muted-foreground">Cuộc tư vấn</div><div className="mt-2 text-3xl font-bold">{data.consultations.length}</div></div>
        <div className="rounded-2xl border bg-card p-5 shadow-card"><div className="text-sm text-muted-foreground">Đã có phản hồi</div><div className="mt-2 text-3xl font-bold text-success">{data.consultations.filter((item) => item.status === "answered").length}</div></div>
        <div className="rounded-2xl border bg-card p-5 shadow-card"><div className="text-sm text-muted-foreground">Kết quả sàng lọc đã lưu</div><div className="mt-2 text-3xl font-bold">{data.analysisHistory.length}</div></div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[20rem_1fr]">
        <div className="space-y-6">
          <section className="rounded-3xl border bg-card p-5 shadow-card">
            <h2 className="flex items-center gap-2 font-semibold"><UserRound className="h-5 w-5 text-primary" />Hồ sơ của tôi</h2>
            <form onSubmit={submitProfile} className="mt-4 space-y-3">
              <div className="space-y-1.5"><Label htmlFor="display-name">Tên hiển thị</Label><Input id="display-name" value={displayName} onChange={(event) => setDisplayName(event.target.value)} minLength={2} maxLength={80} required /></div>
              {data.roles.includes("doctor") && <div className="space-y-1.5"><Label htmlFor="specialty">Chuyên khoa</Label><Input id="specialty" value={specialty} onChange={(event) => setSpecialty(event.target.value)} maxLength={120} placeholder="Ví dụ: Da liễu" /></div>}
              <Button type="submit" className="w-full" disabled={saving}>{saving ? "Đang lưu..." : "Lưu hồ sơ"}</Button>
            </form>
          </section>
          <Button asChild variant="hero" className="w-full"><Link to="/app"><Plus className="h-4 w-4" />Sàng lọc và đặt câu hỏi mới</Link></Button>
        </div>

        <section className="rounded-3xl border bg-card p-5 shadow-card">
          <h2 className="flex items-center gap-2 text-lg font-semibold"><MessageCircle className="h-5 w-5 text-primary" />Lịch sử tư vấn</h2>
          {data.consultations.length === 0 ? (
            <div className="py-12 text-center text-sm text-muted-foreground">Bạn chưa có cuộc tư vấn nào. Hãy sàng lọc ảnh và đặt câu hỏi đầu tiên.</div>
          ) : (
            <div className="mt-4 grid gap-4 xl:grid-cols-[15rem_1fr]">
              <div className="max-h-[32rem] space-y-2 overflow-y-auto">
                {data.consultations.map((item) => (
                  <button key={item.id} type="button" onClick={() => setSelectedId(item.id)} className={`w-full rounded-xl border p-3 text-left text-sm transition ${selectedId === item.id ? "border-primary bg-secondary" : "hover:bg-muted"}`}>
                    <div className="font-medium">{STATUS_LABELS[item.status]}</div>
                    <div className="mt-1 text-xs text-muted-foreground">{new Intl.DateTimeFormat("vi-VN", { dateStyle: "medium", timeStyle: "short" }).format(new Date(item.updatedAt))}</div>
                  </button>
                ))}
              </div>
              <div>{selected ? <ConsultationView consultation={selected} /> : <p className="text-sm text-muted-foreground">Chọn một cuộc tư vấn để xem.</p>}</div>
            </div>
          )}
        </section>
      </div>

      <section className="mt-6 rounded-3xl border bg-card p-5 shadow-card">
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-lg font-semibold">Lịch sử sàng lọc của tôi</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Chỉ bạn mới xem được kết quả và ghi chú đã lưu. Ảnh không được lưu.
            </p>
          </div>
          <Button asChild variant="outline"><Link to="/app">Tạo lần sàng lọc mới</Link></Button>
        </div>
        {data.analysisHistory.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">
            Chưa có kết quả sàng lọc đã lưu.
          </p>
        ) : (
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {data.analysisHistory.map((entry) => (
              <article key={entry.id} className="rounded-2xl border p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="font-semibold">{entry.result.top.name}</div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      {new Intl.DateTimeFormat("vi-VN", {
                        dateStyle: "medium",
                        timeStyle: "short",
                      }).format(new Date(entry.createdAt))}
                    </div>
                  </div>
                  <div className="rounded-full bg-secondary px-3 py-1 text-xs font-medium text-secondary-foreground">
                    Ưu tiên {RISK_INFO[entry.result.risk].label}
                  </div>
                </div>
                <div className="mt-3 text-sm text-muted-foreground">
                  Mức phù hợp ước tính: {clampConfidence(entry.result.top.confidence)}% · chưa
                  hiệu chuẩn lâm sàng
                </div>
                <p className="mt-2 text-sm">{entry.result.description}</p>
                {entry.notes && (
                  <div className="mt-3 rounded-xl bg-muted p-3 text-sm">
                    <span className="font-medium">Ghi chú của bạn: </span>
                    {entry.notes}
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
    </DashboardShell>
  );
}
