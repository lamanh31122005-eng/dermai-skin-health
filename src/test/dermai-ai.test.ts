import { describe, expect, it } from "vitest";
import { base64FromDataUrl, extractAiText, parseAnalysisResult } from "@/lib/dermai-ai";

const analysisJson = JSON.stringify({
  is_skin_image: true,
  image_quality: "Ảnh đủ sáng.",
  top: { name: "Nấm da", confidence: 112 },
  differentials: [{ name: "Viêm da cơ địa (Chàm)", confidence: 27 }],
  risk: "medium",
  description: "Có vùng da đỏ và bờ khá rõ; đây chỉ là gợi ý sàng lọc.",
  symptoms: ["Quan sát ảnh: có vùng đỏ."],
  suggestions: ["Theo dõi diện tích vùng da."],
});

describe("đọc phản hồi từ các mô hình DermAI", () => {
  it("đọc phản hồi Workers AI dạng chat completion", () => {
    expect(extractAiText({ result: { choices: [{ message: { content: "OK" } }] } })).toBe("OK");
  });

  it("đọc phản hồi Ollama", () => {
    expect(extractAiText({ message: { content: "  Xin chào  " } })).toBe("Xin chào");
  });

  it("đọc JSON kèm văn bản và giới hạn độ phù hợp trong khoảng 0–100", () => {
    const result = parseAnalysisResult(`Kết quả:\n${analysisJson}`);
    expect(result.top.confidence).toBe(100);
    expect(result.risk).toBe("medium");
    expect(result.symptoms[0]).toBe("Quan sát ảnh: có vùng đỏ.");
  });

  it("từ chối mức ưu tiên không hợp lệ", () => {
    const invalid = JSON.parse(analysisJson) as Record<string, unknown>;
    invalid["risk"] = "urgent";
    expect(() => parseAnalysisResult(JSON.stringify(invalid))).toThrow("mức ưu tiên không hợp lệ");
  });

  it("chuyển ảnh data URL sang chuỗi base64 cho Ollama", () => {
    expect(base64FromDataUrl("data:image/jpeg;base64,abc123")).toBe("abc123");
  });
});