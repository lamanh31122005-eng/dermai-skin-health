import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { generateResponse, GatewayError } from "@lovable.dev/ai-gateway";
import { DISEASE_GROUPS, type AnalysisResult } from "./dermai";

const MODEL = "openai/gpt-6-astra" as const;

const resultSchema = {
  type: "object",
  additionalProperties: false,
  required: ["is_skin_image", "image_quality", "top", "differentials", "risk", "description", "symptoms", "suggestions"],
  properties: {
    is_skin_image: { type: "boolean" },
    image_quality: { type: "string" },
    top: {
      type: "object",
      additionalProperties: false,
      required: ["name", "confidence"],
      properties: { name: { type: "string" }, confidence: { type: "number" } },
    },
    differentials: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["name", "confidence"],
        properties: { name: { type: "string" }, confidence: { type: "number" } },
      },
    },
    risk: { type: "string", enum: ["low", "medium", "high"] },
    description: { type: "string" },
    symptoms: { type: "array", items: { type: "string" } },
    suggestions: { type: "array", items: { type: "string" } },
  },
} as const;

function outputText(res: unknown): string {
  const r = res as { output_text?: string; output?: Array<{ type: string; content?: Array<{ type: string; text?: string }> }> };
  if (typeof r.output_text === "string" && r.output_text) return r.output_text;
  return (r.output ?? [])
    .flatMap((o) => (o.type === "message" ? (o.content ?? []) : []))
    .filter((c) => c.type === "output_text")
    .map((c) => c.text ?? "")
    .join("");
}

function friendlyError(e: unknown): Error {
  if (e instanceof GatewayError) {
    if (e.httpStatus === 429) return new Error("Hệ thống AI đang quá tải, vui lòng thử lại sau ít phút.");
    if (e.httpStatus === 402) return new Error("Dịch vụ AI tạm hết hạn mức. Vui lòng liên hệ quản trị viên.");
  }
  return new Error("Không thể phân tích lúc này. Lượt hỏi đã được hoàn lại, vui lòng thử lại.");
}

export const getQuota = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase.rpc("get_quota");
    if (error) throw new Error(error.message);
    const row = Array.isArray(data) ? data[0] : data;
    return { used: row?.used ?? 0, max: row?.max_quota ?? 15 };
  });

export const analyzeSkin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { image: string }) => {
    if (typeof input?.image !== "string" || !/^data:image\/(jpeg|png);base64,/.test(input.image))
      throw new Error("Ảnh không hợp lệ (chỉ hỗ trợ JPG/PNG).");
    if (input.image.length > 4_000_000) throw new Error("Ảnh quá lớn.");
    return input;
  })
  .handler(async ({ data, context }) => {
    const { data: remaining, error } = await context.supabase.rpc("consume_quota");
    if (error) throw new Error(error.message);
    if ((remaining as number) < 0) throw new Error("QUOTA_EXCEEDED");

    try {
      const res = await generateResponse({
        model: MODEL,
        instructions:
          "Bạn là mô-đun phân loại của hệ thống sàng lọc da liễu DermAI. Ảnh đầu vào đã được chuẩn hóa 512x512 và căn giữa vùng tổn thương. " +
          "Hãy phân tích đặc trưng hình thái (màu sắc, bờ, vảy, sẩn, mụn mủ, đối xứng, kích thước) và phân loại vào MỘT trong các nhóm: " +
          DISEASE_GROUPS.join(", ") +
          ". confidence là số 0-100. differentials gồm 2-3 nhóm khác, xác suất giảm dần. " +
          "risk: low = chăm sóc tại nhà; medium = theo dõi, gặp bác sĩ nếu không đỡ; high = nghi ác tính (ung thư hắc tố, ung thư biểu mô) hoặc nhiễm trùng nặng, cần khám chuyên khoa ngay. Áp dụng quy tắc ABCDE cho nốt sắc tố. " +
          "Nếu ảnh không phải vùng da hoặc quá mờ, đặt is_skin_image=false, top.name='Không xác định', confidence=0, risk='low' và gợi ý chụp lại. " +
          "Viết toàn bộ bằng tiếng Việt, ngắn gọn, không khẳng định chẩn đoán.",
        input: [
          {
            role: "user",
            content: [
              { type: "input_text", text: "Phân tích ảnh tổn thương da này." },
              { type: "input_image", image_url: data.image, detail: "high" },
            ],
          },
        ],
        text: { format: { type: "json_schema", name: "derm_result", schema: resultSchema, strict: true } },
      });
      const result = JSON.parse(outputText(res)) as AnalysisResult;
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      await supabaseAdmin.from("analyses").insert({ user_id: context.userId, kind: "image", result: result as never });
      return { result, remaining: remaining as number };
    } catch (e) {
      console.error(e);
      await context.supabase.rpc("refund_quota");
      throw friendlyError(e);
    }
  });

type ChatMsg = { role: "user" | "assistant"; content: string };

export const askDoctor = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { messages: ChatMsg[]; context?: string | undefined }) => {
    if (!Array.isArray(input?.messages) || input.messages.length === 0) throw new Error("Thiếu câu hỏi.");
    const messages = input.messages.slice(-10).map((m) => ({
      role: m.role === "assistant" ? ("assistant" as const) : ("user" as const),
      content: String(m.content).slice(0, 2000),
    }));
    return { messages, context: input.context ? String(input.context).slice(0, 3000) : undefined };
  })
  .handler(async ({ data, context }) => {
    const { data: remaining, error } = await context.supabase.rpc("consume_quota");
    if (error) throw new Error(error.message);
    if ((remaining as number) < 0) throw new Error("QUOTA_EXCEEDED");
    try {
      const res = await generateResponse({
        model: MODEL,
        instructions:
          "Bạn là Bác sĩ AI của DermAI, trợ lý tư vấn da liễu tham khảo. Trả lời bằng tiếng Việt, rõ ràng, thân thiện, dưới 250 từ, dùng gạch đầu dòng khi hợp lý. " +
          "Không kê đơn thuốc kê toa, không khẳng định chẩn đoán. Khi có dấu hiệu nguy hiểm, khuyên đi khám chuyên khoa ngay." +
          (data.context ? `\nKết quả sàng lọc gần nhất của người dùng: ${data.context}` : ""),
        input: data.messages.map((m) => ({ role: m.role, content: m.content })),
      });
      return { reply: outputText(res), remaining: remaining as number };
    } catch (e) {
      console.error(e);
      await context.supabase.rpc("refund_quota");
      throw friendlyError(e);
    }
  });
