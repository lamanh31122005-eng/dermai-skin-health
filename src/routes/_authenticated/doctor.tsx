import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { BarChart3, MessageSquareText, Send, Stethoscope, TrendingUp } from "lucide-react";
import { toast } from "sonner";
import { DashboardError, DashboardLoading, DashboardShell } from "@/components/DashboardShell";
import { ConsultationView, STATUS_LABELS } from "@/components/ConsultationView";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getDoctorDashboard, replyAsDoctor } from "@/lib/dashboard.functions";
import { buildDoctorAnalytics } from "@/lib/doctor-analytics";
import { RISK_INFO } from "@/lib/dermai";
import { DiseaseTrends } from "@/components/ClinicalHistory";

export const Route = createFileRoute("/_authenticated/doctor")({
  head: () => ({
    meta: [
      { title: "Bảng điều khiển bác sĩ - DermAI" },
      { name: "description", content: "Theo dõi tư vấn theo bệnh, phân tích xu hướng và phản hồi người dùng DermAI." },
      { property: "og:title", content: "Bảng điều khiển bác sĩ - DermAI" },
      { property: "og:description", content: "Khu vực bác sĩ theo dõi, thống kê và phản hồi tư vấn da liễu." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: DoctorDashboard,
});

function DoctorDashboard() {
  const queryClient = useQueryClient();
  const fetchDashboard = useServerFn(getDoctorDashboard);
  const sendReply = useServerFn(replyAsDoctor);
  const { data, error, isLoading } = useQuery({ queryKey: ["doctor-dashboard"], queryFn: fetchDashboard, refetchInterval: 15000 });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [condition, setCondition] = useState("all");
  const [tab, setTab] = useState("conversations");
  const [reply, setReply] = useState("");
  const [sending, setSending] = useState(false);
  const analytics = useMemo(() => buildDoctorAnalytics(data?.consultations ?? []), [data]);

  useEffect(() => {
    if (!selectedId && data?.consultations[0]) setSelectedId(data.consultations[0].id);
  }, [data, selectedId]);

  if (isLoading) return <DashboardLoading />;
  if (error || !data) return <DashboardError message={error?.message ?? ""} />;
  const filtered = condition === "all" ? data.consultations : data.consultations.filter((item) => (item.conditionName || "Chưa xác định") === condition);
  const selected = filtered.find((item) => item.id === selectedId) ?? filtered[0] ?? null;
  const open = data.consultations.filter((item) => item.status === "open").length;
  const doctorReplies = data.consultations.reduce((total, item) => total + item.messages.filter((message) => message.kind === "doctor").length, 0);
  const maxDaily = Math.max(1, ...analytics.trend.map((item) => item.questions));

  async function submitReply(event: React.FormEvent) {
    event.preventDefault();
    if (!selected || reply.trim().length < 2) return;
    setSending(true);
    try {
      await sendReply({ data: { consultationId: selected.id, body: reply } });
      setReply("");
      await queryClient.invalidateQueries({ queryKey: ["doctor-dashboard"] });
      await queryClient.invalidateQueries({ queryKey: ["user-dashboard"] });
      toast.success("Đã gửi phản hồi cho người dùng.");
    } catch (replyError) {
      toast.error(replyError instanceof Error ? replyError.message : "Không thể gửi phản hồi.");
    } finally {
      setSending(false);
    }
  }

  return (
    <DashboardShell title="Bảng điều khiển bác sĩ" subtitle="Theo dõi hỏi AI theo bệnh, phân tích xu hướng và phản hồi trực tiếp." roles={["doctor"]}>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border bg-card p-5 shadow-card"><div className="text-sm text-muted-foreground">Tổng cuộc tư vấn</div><div className="mt-2 text-3xl font-bold">{data.consultations.length}</div></div>
        <div className="rounded-2xl border bg-card p-5 shadow-card"><div className="text-sm text-muted-foreground">Đang chờ theo dõi</div><div className="mt-2 text-3xl font-bold text-warning-foreground">{open}</div></div>
        <div className="rounded-2xl border bg-card p-5 shadow-card"><div className="text-sm text-muted-foreground">Nhóm bệnh được hỏi</div><div className="mt-2 text-3xl font-bold text-primary">{analytics.conditions.length}</div></div>
        <div className="rounded-2xl border bg-card p-5 shadow-card"><div className="text-sm text-muted-foreground">Phản hồi bác sĩ đã gửi</div><div className="mt-2 text-3xl font-bold text-success">{doctorReplies}</div></div>
      </div>

      <Tabs value={tab} onValueChange={setTab} className="mt-6">
        <TabsList><TabsTrigger value="conversations"><MessageSquareText className="h-4 w-4" />Hội thoại</TabsTrigger><TabsTrigger value="analytics"><BarChart3 className="h-4 w-4" />Phân tích & xu hướng</TabsTrigger></TabsList>
        <TabsContent value="conversations">
          <section className="rounded-3xl border bg-card p-5 shadow-card">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center"><h2 className="text-lg font-semibold">Lịch sử hỏi AI theo từng bệnh</h2><Select value={condition} onValueChange={setCondition}><SelectTrigger className="w-full sm:w-64" aria-label="Lọc theo nhóm bệnh"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">Tất cả nhóm bệnh</SelectItem>{analytics.conditions.map((item) => <SelectItem key={item.name} value={item.name}>{item.name} ({item.questions})</SelectItem>)}</SelectContent></Select></div>
            {filtered.length === 0 ? (
              <p className="py-12 text-center text-sm text-muted-foreground">Chưa có cuộc tư vấn nào trong nhóm này.</p>
            ) : (
              <div className="mt-4 grid gap-5 lg:grid-cols-[18rem_1fr]">
                <div className="max-h-[38rem] space-y-2 overflow-y-auto">
                  {filtered.map((item) => (
                    <button key={item.id} type="button" onClick={() => setSelectedId(item.id)} className={`w-full rounded-xl border p-3 text-left transition ${selected?.id === item.id ? "border-primary bg-secondary" : "hover:bg-muted"}`}>
                      <div className="flex items-center justify-between gap-2"><span className="truncate text-sm font-semibold">{item.patientName}</span><span className="shrink-0 text-xs text-primary">{STATUS_LABELS[item.status]}</span></div>
                      <div className="mt-1 text-xs font-medium text-muted-foreground">{item.conditionName || "Chưa xác định"}{item.risk ? ` · ${RISK_INFO[item.risk].label}` : ""}</div>
                      <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{item.messages.at(-1)?.body ?? "Chưa có nội dung"}</p>
                    </button>
                  ))}
                </div>
                <div>
                  {selected ? (
                    <>
                      <div className="mb-4 flex items-center gap-2 border-b pb-3"><Stethoscope className="h-5 w-5 text-primary" /><div><div className="font-semibold">{selected.patientName}</div><div className="text-xs text-muted-foreground">{selected.conditionName || "Chưa xác định"} · Cập nhật {new Intl.DateTimeFormat("vi-VN", { dateStyle: "medium", timeStyle: "short" }).format(new Date(selected.updatedAt))}</div></div></div>
                      <ConsultationView consultation={selected} doctorMode />
                      <form onSubmit={submitReply} className="mt-5 border-t pt-4">
                        <label htmlFor="doctor-reply" className="text-sm font-semibold">Phản hồi trực tiếp</label>
                        <Textarea id="doctor-reply" value={reply} onChange={(event) => setReply(event.target.value)} rows={4} maxLength={4000} className="mt-2 resize-none" placeholder="Nhập hướng dẫn phù hợp, lưu ý theo dõi hoặc khuyến nghị thăm khám..." />
                        <p className="mt-1 text-xs text-muted-foreground">Phản hồi sẽ xuất hiện trong lịch sử tư vấn của người dùng.</p>
                        <Button type="submit" variant="hero" className="mt-3" disabled={sending || reply.trim().length < 2}><Send className="h-4 w-4" />{sending ? "Đang gửi..." : "Gửi phản hồi"}</Button>
                      </form>
                    </>
                  ) : <p className="text-sm text-muted-foreground">Chọn một cuộc tư vấn để xem.</p>}
                </div>
              </div>
            )}
          </section>
        </TabsContent>
        <TabsContent value="analytics">
          <DiseaseTrends consultations={data.consultations} />
          <div className="grid gap-6 xl:grid-cols-[1.2fr_1fr]">
            <section className="rounded-3xl border bg-card p-5 shadow-card">
              <h2 className="flex items-center gap-2 text-lg font-semibold"><TrendingUp className="h-5 w-5 text-primary" />Xu hướng câu hỏi 7 ngày</h2>
              <p className="mt-1 text-sm text-muted-foreground">Số câu hỏi người dùng gửi cho Bác sĩ AI theo ngày.</p>
              <div className="mt-8 flex h-44 items-end justify-between gap-3 border-b pb-1">
                {analytics.trend.map((item) => <div key={item.date} className="flex h-full flex-1 flex-col items-center justify-end gap-2"><span className="text-xs font-semibold">{item.questions}</span><div className="w-full max-w-12 rounded-t-lg bg-primary/80" style={{ height: `${Math.max(item.questions ? 12 : 2, (item.questions / maxDaily) * 120)}px` }} /><span className="text-xs text-muted-foreground">{new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit", timeZone: "UTC" }).format(new Date(`${item.date}T00:00:00Z`))}</span></div>)}
              </div>
            </section>
            <section className="rounded-3xl border bg-card p-5 shadow-card">
              <h2 className="text-lg font-semibold">Chủ đề câu hỏi phổ biến</h2>
              <div className="mt-4 space-y-3">{analytics.topics.length ? analytics.topics.map((item) => <div key={item.topic}><div className="mb-1 flex justify-between gap-3 text-sm"><span>{item.topic}</span><span className="font-semibold">{item.count}</span></div><div className="h-2 rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${(item.count / Math.max(1, analytics.topics[0]?.count ?? 1)) * 100}%` }} /></div></div>) : <p className="py-8 text-center text-sm text-muted-foreground">Chưa có dữ liệu câu hỏi.</p>}</div>
            </section>
            <section className="rounded-3xl border bg-card p-5 shadow-card">
              <h2 className="text-lg font-semibold">Thống kê theo nhóm bệnh</h2>
              <div className="mt-4 space-y-3">{analytics.conditions.length ? analytics.conditions.map((item) => <button type="button" key={item.name} onClick={() => { setCondition(item.name); setTab("conversations"); }} className="w-full rounded-xl border p-3 text-left hover:bg-muted"><div className="flex items-center justify-between gap-3"><span className="font-medium">{item.name}</span><span className="text-sm text-primary">{item.questions} câu hỏi</span></div><div className="mt-1 text-xs text-muted-foreground">{item.consultations} cuộc tư vấn · Xem lịch sử</div></button>) : <p className="py-8 text-center text-sm text-muted-foreground">Chưa có dữ liệu bệnh lý.</p>}</div>
            </section>
            <section className="rounded-3xl border bg-card p-5 shadow-card">
              <h2 className="text-lg font-semibold">Câu hỏi lặp lại nhiều nhất</h2>
              <div className="mt-4 space-y-2">{analytics.popularQuestions.length ? analytics.popularQuestions.map((item) => <div key={item.question.toLocaleLowerCase("vi")} className="flex items-start justify-between gap-3 rounded-xl bg-muted p-3 text-sm"><span>{item.question}</span><span className="shrink-0 rounded-full bg-secondary px-2 py-0.5 text-xs font-semibold text-secondary-foreground">{item.count} lần</span></div>) : <p className="py-8 text-center text-sm text-muted-foreground">Chưa có dữ liệu câu hỏi.</p>}</div>
            </section>
          </div>
        </TabsContent>
      </Tabs>
    </DashboardShell>
  );
}
