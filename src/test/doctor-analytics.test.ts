import { describe, expect, it } from "vitest";
import type { Consultation } from "@/lib/account";
import { buildDoctorAnalytics, classifyQuestion } from "@/lib/doctor-analytics";

function consultation(id: string, conditionName: string | null, questions: { body: string; createdAt: string }[]): Consultation {
  return {
    id,
    userId: `user-${id}`,
    patientName: "Người dùng mẫu",
    context: null,
    conditionName,
    symptoms: null,
    risk: null,
    status: "open",
    createdAt: "2026-11-17T08:00:00.000Z",
    updatedAt: "2026-11-18T08:00:00.000Z",
    messages: questions.map((question, index) => ({ id: `${id}-${index}`, kind: "user", ...question })),
  };
}

describe("thống kê tư vấn của bác sĩ", () => {
  it("so sánh câu hỏi theo bệnh trong hai khoảng 7 ngày, không đếm phản hồi AI", () => {
    const row = consultation("trend", "Nấm da", [
      { body: "A", createdAt: "2026-11-19T01:00:00Z" },
      { body: "B", createdAt: "2026-11-13T01:00:00Z" },
      { body: "C", createdAt: "2026-11-12T01:00:00Z" },
      { body: "D", createdAt: "2026-11-05T01:00:00Z" },
    ]);
    row.messages.push({ id: "ai", kind: "ai", body: "Reply", createdAt: "2026-11-19T01:01:00Z" });
    expect(buildDoctorAnalytics([row], new Date("2026-11-19T04:00:00Z")).conditionTrends).toEqual([{ name: "Nấm da", current: 2, previous: 1, change: 1 }]);
  });
  it("gộp lịch sử theo từng nhóm bệnh và đếm câu hỏi", () => {
    const result = buildDoctorAnalytics([
      consultation("1", "Nấm da", [{ body: "Bệnh có lây không?", createdAt: "2026-11-18T01:00:00.000Z" }]),
      consultation("2", "Nấm da", [{ body: "Khi nào cần khám?", createdAt: "2026-11-18T02:00:00.000Z" }]),
      consultation("3", "Mụn trứng cá", [{ body: "Cần chăm sóc thế nào?", createdAt: "2026-11-17T02:00:00.000Z" }]),
    ], new Date("2026-11-18T12:00:00.000Z"));

    expect(result.conditions.find((item) => item.name === "Nấm da")).toMatchObject({ consultations: 2, questions: 2 });
    expect(result.conditions.find((item) => item.name === "Mụn trứng cá")).toMatchObject({ consultations: 1, questions: 1 });
  });

  it("tạo xu hướng đủ 7 ngày và điền 0 cho ngày không có câu hỏi", () => {
    const result = buildDoctorAnalytics([
      consultation("1", "Nấm da", [
        { body: "Câu hỏi một", createdAt: "2026-11-18T01:00:00.000Z" },
        { body: "Câu hỏi hai", createdAt: "2026-11-18T02:00:00.000Z" },
      ]),
    ], new Date("2026-11-18T12:00:00.000Z"));

    expect(result.trend).toHaveLength(7);
    expect(result.trend.find((item) => item.date === "2026-11-18")?.questions).toBe(2);
    expect(result.trend.find((item) => item.date === "2026-11-16")?.questions).toBe(0);
  });

  it("gộp câu hỏi lặp lại không phân biệt hoa thường", () => {
    const result = buildDoctorAnalytics([
      consultation("1", null, [
        { body: "Khi nào cần khám?", createdAt: "2026-11-18T01:00:00.000Z" },
        { body: "khi nào cần khám?", createdAt: "2026-11-18T02:00:00.000Z" },
      ]),
    ]);

    expect(result.conditions[0]?.name).toBe("Chưa xác định");
    expect(result.popularQuestions[0]).toMatchObject({ question: "Khi nào cần khám?", count: 2 });
  });

  it("nhận diện câu hỏi về thời điểm khám, chăm sóc và lây lan", () => {
    expect(classifyQuestion("Khi nào tôi cần đi khám chuyên khoa?")).toBe("Thời điểm đi khám");
    expect(classifyQuestion("Tôi nên chăm sóc tại nhà thế nào?")).toBe("Chăm sóc tại nhà");
    expect(classifyQuestion("Bệnh có lây cho người nhà không?")).toBe("Khả năng lây lan");
  });
});
