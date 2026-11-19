import { describe, expect, it } from "vitest";
import { attachHistory } from "@/lib/consultation-history";

describe("lịch sử câu hỏi đã lưu", () => {
  it("gắn đúng câu hỏi và phản hồi AI vào từng cuộc tư vấn", () => {
    const result = attachHistory([{ id: "a" }, { id: "b" }], [
      { id: "2", consultation_id: "a", kind: "ai", body: "Hướng dẫn", created_at: "2026-11-19T02:01:00Z" },
      { id: "1", consultation_id: "a", kind: "user", body: "Tôi cần đi khám khi nào?", created_at: "2026-11-19T02:00:00Z" },
      { id: "3", consultation_id: "b", kind: "doctor", body: "Hẹn khám", created_at: "2026-11-19T02:02:00Z" },
    ]);
    expect(result[0]?.messages.map((m) => m.kind)).toEqual(["user", "ai"]);
    expect(result[0]?.messages[0]?.body).toBe("Tôi cần đi khám khi nào?");
    expect(result[1]?.messages.map((m) => m.kind)).toEqual(["doctor"]);
  });
});