import type { Consultation, ConsultationMessage } from "./account";

export interface HistoryMessageRow {
  id: string;
  consultation_id: string;
  kind: string;
  body: string;
  created_at: string;
}

export function attachHistory<T extends { id: string }>(rows: T[], messages: HistoryMessageRow[]) {
  const grouped = new Map<string, ConsultationMessage[]>();
  for (const message of messages) {
    if (message.kind !== "user" && message.kind !== "ai" && message.kind !== "doctor") continue;
    const list = grouped.get(message.consultation_id) ?? [];
    list.push({ id: message.id, kind: message.kind, body: message.body, createdAt: message.created_at });
    grouped.set(message.consultation_id, list);
  }
  return rows.map((row) => ({ ...row, messages: (grouped.get(row.id) ?? []).sort((a, b) => a.createdAt.localeCompare(b.createdAt) || (a.kind === "user" ? -1 : 1)) }));
}

export function filterHistory(rows: Consultation[], condition: string, search: string) {
  const term = search.trim().toLocaleLowerCase("vi");
  return rows.filter((row) => (condition === "all" || (row.conditionName || "Chưa xác định") === condition)
    && (!term || [row.patientName, row.conditionName, row.symptoms, ...row.messages.map((m) => m.body)].some((value) => value?.toLocaleLowerCase("vi").includes(term))));
}