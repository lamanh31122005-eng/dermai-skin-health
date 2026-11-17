import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { MessageSquareText, Send, Stethoscope } from "lucide-react";
import { toast } from "sonner";
import { DashboardError, DashboardLoading, DashboardShell } from "@/components/DashboardShell";
import { ConsultationView, STATUS_LABELS } from "@/components/ConsultationView";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { getDoctorDashboard, replyAsDoctor } from "@/lib/dashboard.functions";

export const Route = createFileRoute("/_authenticated/doctor")({
  head: () => ({
    meta: [
      { title: "Bảng điều khiển bác sĩ - DermAI" },
      { name: "description", content: "Theo dõi tư vấn AI và gửi phản hồi trực tiếp cho người dùng DermAI." },
      { property: "og:title", content: "Bảng điều khiển bác sĩ - DermAI" },
      { property: "og:description", content: "Khu vực bác sĩ theo dõi và phản hồi tư vấn da liễu." },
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
  const { data, error, isLoading } = useQuery({ queryKey: ["doctor-dashboard"], queryFn: fetchDashboard });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [reply, setReply] = useState("");
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!selectedId && data?.consultations[0]) setSelectedId(data.consultations[0].id);
  }, [data, selectedId]);

  if (isLoading) return <DashboardLoading />;
  if (error || !data) return <DashboardError message={error?.message ?? ""} />;
  const selected = data.consultations.find((item) => item.id === selectedId) ?? null;
  const open = data.consultations.filter((item) => item.status === "open").length;
  const doctorReplies = data.consultations.reduce((total, item) => total + item.messages.filter((message) => message.kind === "doctor").length, 0);

  async function submitReply(event: React.FormEvent) {
    event.preventDefault();
    if (!selected || reply.trim().length < 2) return;
    setSending(true);
    try {
      await sendReply({ data: { consultationId: selected.id, body: reply } });
      setReply("");
      await queryClient.invalidateQueries({ queryKey: ["doctor-dashboard"] });
      toast.success("Đã gửi phản hồi cho người dùng.");
    } catch (replyError) {
      toast.error(replyError instanceof Error ? replyError.message : "Không thể gửi phản hồi.");
    } finally {
      setSending(false);
    }
  }

  return (
    <DashboardShell title="Bảng điều khiển bác sĩ" subtitle="Theo dõi nội dung Bác sĩ AI và gửi phản hồi trực tiếp cho người dùng." roles={["doctor"]}>
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border bg-card p-5 shadow-card"><div className="text-sm text-muted-foreground">Tổng cuộc tư vấn</div><div className="mt-2 text-3xl font-bold">{data.consultations.length}</div></div>
        <div className="rounded-2xl border bg-card p-5 shadow-card"><div className="text-sm text-muted-foreground">Đang chờ theo dõi</div><div className="mt-2 text-3xl font-bold text-warning-foreground">{open}</div></div>
        <div className="rounded-2xl border bg-card p-5 shadow-card"><div className="text-sm text-muted-foreground">Phản hồi bác sĩ đã gửi</div><div className="mt-2 text-3xl font-bold text-success">{doctorReplies}</div></div>
      </div>

      <section className="mt-6 rounded-3xl border bg-card p-5 shadow-card">
        <h2 className="flex items-center gap-2 text-lg font-semibold"><MessageSquareText className="h-5 w-5 text-primary" />Hội thoại tư vấn</h2>
        {data.consultations.length === 0 ? (
          <p className="py-12 text-center text-sm text-muted-foreground">Chưa có cuộc tư vấn nào. Hãy dùng tài khoản người dùng mẫu để đặt câu hỏi.</p>
        ) : (
          <div className="mt-4 grid gap-5 lg:grid-cols-[18rem_1fr]">
            <div className="max-h-[38rem] space-y-2 overflow-y-auto">
              {data.consultations.map((item) => (
                <button key={item.id} type="button" onClick={() => setSelectedId(item.id)} className={`w-full rounded-xl border p-3 text-left transition ${selectedId === item.id ? "border-primary bg-secondary" : "hover:bg-muted"}`}>
                  <div className="flex items-center justify-between gap-2"><span className="truncate text-sm font-semibold">{item.patientName}</span><span className="shrink-0 text-xs text-primary">{STATUS_LABELS[item.status]}</span></div>
                  <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{item.messages.at(-1)?.body ?? "Chưa có nội dung"}</p>
                </button>
              ))}
            </div>
            <div>
              {selected ? (
                <>
                  <div className="mb-4 flex items-center gap-2 border-b pb-3"><Stethoscope className="h-5 w-5 text-primary" /><div><div className="font-semibold">{selected.patientName}</div><div className="text-xs text-muted-foreground">Cập nhật {new Intl.DateTimeFormat("vi-VN", { dateStyle: "medium", timeStyle: "short" }).format(new Date(selected.updatedAt))}</div></div></div>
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
    </DashboardShell>
  );
}
