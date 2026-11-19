import { useMemo, useState } from "react";
import type { Consultation } from "@/lib/account";
import { buildDoctorAnalytics } from "@/lib/doctor-analytics";
import { filterHistory } from "@/lib/consultation-history";
import { ConsultationView } from "./ConsultationView";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./ui/select";

export function ClinicalHistory({ consultations }: { consultations: Consultation[] }) {
  const [condition, setCondition] = useState("all");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const analytics = useMemo(() => buildDoctorAnalytics(consultations), [consultations]);
  const filtered = filterHistory(consultations, condition, search);
  const selected = filtered.find((row) => row.id === selectedId) ?? filtered[0];
  return <div className="mt-6 space-y-6">
    <section className="border-t pt-6">
      <h2 className="text-lg font-semibold">Lịch sử hỏi AI</h2>
      <div className="my-4 grid gap-3 sm:grid-cols-2">
        <Input aria-label="Tìm lịch sử hỏi AI" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Tìm người dùng, triệu chứng hoặc câu hỏi" />
        <Select value={condition} onValueChange={setCondition}><SelectTrigger aria-label="Nhóm bệnh trong lịch sử"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">Tất cả nhóm bệnh</SelectItem>{analytics.conditions.map((row) => <SelectItem key={row.name} value={row.name}>{row.name}</SelectItem>)}</SelectContent></Select>
      </div>
      {filtered.length ? <div className="grid gap-5 lg:grid-cols-[18rem_1fr]">
        <div className="max-h-[36rem] space-y-2 overflow-y-auto">{filtered.map((row) => <Button key={row.id} variant={selected?.id === row.id ? "secondary" : "outline"} className="h-auto w-full justify-start whitespace-normal p-3 text-left" onClick={() => setSelectedId(row.id)}><span className="min-w-0"><span className="block font-semibold">{row.patientName}</span><span className="block text-xs text-muted-foreground">{row.conditionName || "Chưa xác định"} · {row.messages.filter((m) => m.kind === "user").length} câu hỏi</span><span className="mt-1 block line-clamp-2 text-xs">{row.messages.find((m) => m.kind === "user")?.body}</span></span></Button>)}</div>
        {selected && <ConsultationView consultation={selected} doctorMode />}
      </div> : <p className="py-8 text-muted-foreground">Không có hội thoại phù hợp.</p>}
    </section>
    <DiseaseTrends consultations={consultations} />
    <section className="grid gap-6 border-t pt-6 md:grid-cols-2">
      <div><h2 className="font-semibold">Chủ đề phổ biến</h2><div className="mt-3 space-y-2">{analytics.topics.map((row) => <div key={row.topic} className="flex justify-between gap-3 border-b py-2 text-sm"><span>{row.topic}</span><strong>{row.count}</strong></div>)}</div></div>
      <div><h2 className="font-semibold">Câu hỏi thường gặp</h2><div className="mt-3 space-y-2">{analytics.popularQuestions.map((row) => <div key={row.question} className="flex justify-between gap-3 border-b py-2 text-sm"><span className="break-words">{row.question}</span><strong className="shrink-0">{row.count} lần</strong></div>)}</div></div>
    </section>
  </div>;
}

export function DiseaseTrends({ consultations }: { consultations: Consultation[] }) {
  const analytics = useMemo(() => buildDoctorAnalytics(consultations), [consultations]);
  return <section className="border-t pt-6">
    <h2 className="text-lg font-semibold">Xu hướng theo nhóm sàng lọc · 7 ngày gần nhất</h2>
    <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[580px] text-left text-sm"><thead><tr className="border-b"><th className="py-3">Nhóm sàng lọc</th><th>7 ngày trước</th><th>7 ngày gần nhất</th><th>Thay đổi câu hỏi</th></tr></thead><tbody>{analytics.conditionTrends.map((row) => <tr key={row.name} className="border-b"><td className="py-3 pr-4">{row.name}</td><td>{row.previous}</td><td>{row.current}</td><td className={row.change > 0 ? "text-warning-foreground" : "text-muted-foreground"}>{row.change > 0 ? "+" : ""}{row.change}</td></tr>)}</tbody></table></div>
    {!analytics.conditionTrends.length && <p className="py-6 text-muted-foreground">Chưa có câu hỏi trong 14 ngày gần nhất.</p>}
    <p className="mt-3 text-xs text-muted-foreground">Dữ liệu từ hội thoại đã lưu, không đại diện tỷ lệ mắc bệnh và không phải chẩn đoán.</p>
  </section>;
}