import type { Consultation } from "@/lib/account";

export const STATUS_LABELS = { open: "Đang mở", answered: "Đã phản hồi", closed: "Đã đóng" } as const;

export function ConsultationView({ consultation, doctorMode = false }: { consultation: Consultation; doctorMode?: boolean }) {
  return (
    <div className="space-y-4">
      {consultation.context && <div className="rounded-xl bg-secondary p-3 text-xs text-secondary-foreground"><span className="font-semibold">Bối cảnh sàng lọc: </span>{consultation.context}</div>}
      <div className="max-h-[28rem] space-y-3 overflow-y-auto pr-1">
        {consultation.messages.map((message) => {
          const ownUserMessage = message.kind === "user";
          const label = message.kind === "user" ? (doctorMode ? consultation.patientName : "Bạn") : message.kind === "ai" ? "Bác sĩ AI" : "Bác sĩ";
          return (
            <div key={message.id} className={`flex ${ownUserMessage && !doctorMode ? "justify-end" : "justify-start"}`}>
              <div className={`max-w-[90%] rounded-2xl px-4 py-3 text-sm ${ownUserMessage && !doctorMode ? "bg-primary text-primary-foreground" : "bg-muted"}`}>
                <div className="mb-1 text-xs font-semibold opacity-75">{label}</div>
                <p className="whitespace-pre-wrap">{message.body}</p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
