import { afterEach, describe, expect, it, vi } from "vitest";
import { base64FromDataUrl, extractAiText, parseAnalysisResult } from "@/lib/dermai-ai";
import { callDermAi } from "@/lib/dermai-ai.server";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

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
    expect(result.clinicalComparisonStatus).toBe("pending");
  });

  it("từ chối mức ưu tiên không hợp lệ", () => {
    const invalid = JSON.parse(analysisJson) as Record<string, unknown>;
    invalid["risk"] = "urgent";
    expect(() => parseAnalysisResult(JSON.stringify(invalid))).toThrow("mức ưu tiên không hợp lệ");
  });

  it("chuyển ảnh data URL sang chuỗi base64 cho Ollama", () => {
    expect(base64FromDataUrl("data:image/jpeg;base64,abc123")).toBe("abc123");
  });

  it("gửi ảnh qua kết nối Cloudflare phía máy chủ", async () => {
    vi.stubEnv("DERMAI_AI_PROVIDER", "cloudflare");
    vi.stubEnv("CLOUDFLARE_API_KEY", "test-connector-key");
    vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "test-account");
    vi.stubEnv("LOVABLE_API_KEY", "test-lovable-key");
    const fetchMock = vi.fn<typeof fetch>(
      async () =>
        new Response(JSON.stringify({ result: { response: "OK" }, success: true }), {
          status: 200,
        }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await callDermAi({
      instructions: "test",
      messages: [{ role: "user", content: "describe" }],
      image: "data:image/jpeg;base64,abc123",
      fewShotExamples: [
        {
          image: "data:image/jpeg;base64,example",
          label: "Nấm da",
        },
      ],
      maxTokens: 100,
    });

    const call = fetchMock.mock.calls[0];
    if (!call) throw new Error("Cloudflare request was not sent.");
    expect(String(call[0])).toContain(
      "connector-gateway.lovable.dev/cloudflare/client/v4/accounts/test-account/ai/run/",
    );
    const body = call[1]?.body;
    if (typeof body !== "string") throw new Error("Cloudflare request body was missing.");
    const payload = JSON.parse(body) as { messages?: Array<{ content?: unknown }> };
    const exampleMessage = payload.messages?.[1];
    if (!Array.isArray(exampleMessage?.content))
      throw new Error("Cloudflare few-shot example was missing.");
    const exampleImage = exampleMessage.content[1];
    if (!exampleImage || typeof exampleImage !== "object")
      throw new Error("Cloudflare few-shot image was missing.");
    const exampleImageUrl = (exampleImage as Record<string, unknown>)["image_url"];
    if (!exampleImageUrl || typeof exampleImageUrl !== "object")
      throw new Error("Cloudflare few-shot image URL was missing.");
    expect((exampleImageUrl as Record<string, unknown>)["url"]).toBe(
      "data:image/jpeg;base64,example",
    );
    const lastMessage = payload.messages?.at(-1);
    if (!Array.isArray(lastMessage?.content))
      throw new Error("Cloudflare image content was missing.");
    const imagePart = lastMessage.content[1];
    if (!imagePart || typeof imagePart !== "object")
      throw new Error("Cloudflare image part was missing.");
    const imageUrl = (imagePart as Record<string, unknown>)["image_url"];
    if (!imageUrl || typeof imageUrl !== "object")
      throw new Error("Cloudflare image URL was missing.");
    expect((imageUrl as Record<string, unknown>)["url"]).toBe("data:image/jpeg;base64,abc123");
  });

  it("gửi ảnh cục bộ sang Ollama dưới dạng base64", async () => {
    vi.stubEnv("DERMAI_AI_PROVIDER", "ollama");
    const fetchMock = vi.fn<typeof fetch>(
      async () => new Response(JSON.stringify({ message: { content: "OK" } }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await callDermAi({
      instructions: "test",
      messages: [{ role: "user", content: "describe" }],
      image: "data:image/jpeg;base64,abc123",
      maxTokens: 100,
    });

    const call = fetchMock.mock.calls[0];
    if (!call) throw new Error("Ollama request was not sent.");
    expect(String(call[0])).toBe("http://127.0.0.1:11434/api/chat");
    const body = call[1]?.body;
    if (typeof body !== "string") throw new Error("Ollama request body was missing.");
    const payload = JSON.parse(body) as {
      messages?: Array<Record<string, unknown>>;
      model?: string;
    };
    expect(payload.model).toBe("llama3.2-vision:11b");
    expect(payload.messages?.at(-1)?.["images"]).toEqual(["abc123"]);
  });

  it("gửi các ảnh mẫu đã gán nhãn vào ngữ cảnh Ollama trước ảnh cần phân tích", async () => {
    vi.stubEnv("DERMAI_AI_PROVIDER", "ollama");
    const fetchMock = vi.fn<typeof fetch>(
      async () => new Response(JSON.stringify({ message: { content: "OK" } }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    await callDermAi({
      instructions: "test",
      messages: [{ role: "user", content: "describe" }],
      image: "data:image/jpeg;base64,query",
      fewShotExamples: [
        {
          image: "data:image/jpeg;base64,example",
          label: "Nấm da",
        },
      ],
      maxTokens: 100,
    });
    const body = fetchMock.mock.calls[0]?.[1]?.body;
    if (typeof body !== "string") throw new Error("Ollama request body was missing.");
    const payload = JSON.parse(body) as { messages?: Array<Record<string, unknown>> };
    expect(payload.messages?.[1]?.["images"]).toEqual(["example"]);
    expect(payload.messages?.[2]?.["content"]).toContain("Nấm da");
    expect(payload.messages?.at(-1)?.["images"]).toEqual(["query"]);
  });
});
