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
  return new Error("Không thể xử lý yêu cầu lúc này. Vui lòng thử lại.");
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
  .inputValidator((input: { image: string; symptoms: string }) => {
    if (typeof input?.image !== "string" || !/^data:image\/(jpeg|png);base64,/.test(input.image))
      throw new Error("Ảnh không hợp lệ (chỉ hỗ trợ JPG/PNG).");
    if (input.image.length > 4_000_000) throw new Error("Ảnh quá lớn.");
    const symptoms = typeof input.symptoms === "string" ? input.symptoms.trim() : "";
    if (symptoms.length < 3) throw new Error("Vui lòng mô tả triệu chứng ít nhất 3 ký tự.");
    if (symptoms.length > 2000) throw new Error("Mô tả triệu chứng không được vượt quá 2.000 ký tự.");
    return { image: input.image, symptoms };
  })
  .handler(async ({ data }) => {
    try {
      const res = await generateResponse({
        model: MODEL,
        reasoning: { effort: "low" },
        store: false,
        instructions:
          "Bạn là mô-đun hỗ trợ sàng lọc da liễu DermAI, không phải bác sĩ và không đưa ra chẩn đoán. Ảnh đầu vào đã được chuẩn hóa 512x512 và căn giữa vùng tổn thương. " +
          "Kết hợp hình ảnh với mô tả triệu chứng do người dùng cung cấp; không suy diễn các thông tin y tế không có trong dữ liệu. " +
          "Hãy phân tích đặc trưng hình thái (màu sắc, bờ, vảy, sẩn, mụn mủ, đối xứng, kích thước) và chọn nhóm sàng lọc phù hợp nhất trong: " +
          DISEASE_GROUPS.join(", ") +
          ". confidence là mức độ phù hợp ước tính 0-100, chưa hiệu chuẩn lâm sàng. differentials gồm 2-3 nhóm khác, xác suất giảm dần. " +
          "risk: low = có thể theo dõi và chăm sóc tại nhà; medium = nên hẹn khám nếu kéo dài hoặc không đỡ; high = nghi ác tính hoặc nhiễm trùng nặng, cần khám chuyên khoa ngay. Áp dụng quy tắc ABCDE cho nốt sắc tố và luôn nâng mức ưu tiên khi triệu chứng có dấu hiệu nguy hiểm. " +
          "description là phần giải thích sàng lọc dễ hiểu, nêu những đặc điểm ảnh và triệu chứng khiến hệ thống chọn nhóm đó, đồng thời nói rõ giới hạn. " +
          "description tối đa 120 từ. symptoms gồm 3-5 nhận xét cụ thể tách rõ 'Quan sát ảnh:', 'Bạn mô tả:' và 'Chưa có thông tin:'; nêu vị trí, thời gian, ngứa/đau, vảy/dịch nếu có dữ liệu, không liệt kê triệu chứng chung như đã có ở người dùng. " +
          "suggestions là 3 bước tiếp theo cụ thể, an toàn, không kê đơn; mỗi bước dưới 35 từ, ưu tiên theo dõi, tránh kích ứng và thời điểm cần gặp bác sĩ. " +
          "Nếu ảnh không phải vùng da hoặc quá mờ, đặt is_skin_image=false, top.name='Không xác định', confidence=0, risk='low' và hướng dẫn chụp lại; vẫn khuyên đi khám ngay nếu mô tả có dấu hiệu nguy hiểm. " +
          "Viết toàn bộ bằng tiếng Việt, ngắn gọn, không khẳng định chẩn đoán.",
        input: [
          {
            role: "user",
            content: [
              { type: "input_text", text: `Phân tích ảnh tổn thương da kết hợp mô tả sau: ${data.symptoms}` },
              { type: "input_image", image_url: data.image, detail: "high" },
            ],
          },
        ],
        text: { verbosity: "low", format: { type: "json_schema", name: "derm_result", schema: resultSchema, strict: true } },
      });
      const result = JSON.parse(outputText(res)) as AnalysisResult;
      return { result };
    } catch (e) {
      console.error(e);
      throw friendlyError(e);
    }
  });

type ChatMsg = { role: "user" | "assistant"; content: string };

export const askDoctor = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { messages: ChatMsg[]; context?: string | undefined; consultationId?: string | undefined; conditionName?: string | undefined; symptoms?: string | undefined; risk?: string | undefined }) => {
    if (!Array.isArray(input?.messages) || input.messages.length === 0) throw new Error("Thiếu câu hỏi.");
    const messages = input.messages.slice(-10).map((m) => ({
      role: m.role === "assistant" ? ("assistant" as const) : ("user" as const),
      content: String(m.content).slice(0, 2000),
    }));
    if (input.consultationId && !/^[0-9a-f-]{36}$/i.test(input.consultationId)) throw new Error("Cuộc tư vấn không hợp lệ.");
    const risk = ["low", "medium", "high"].includes(input.risk ?? "") ? input.risk : undefined;
    return {
      messages,
      context: input.context ? String(input.context).slice(0, 3000) : undefined,
      consultationId: input.consultationId || undefined,
      conditionName: input.conditionName ? String(input.conditionName).slice(0, 160) : undefined,
      symptoms: input.symptoms ? String(input.symptoms).slice(0, 2000) : undefined,
      risk,
    };
  })
  .handler(async ({ data, context }) => {
    if (data.consultationId) {
      const { data: own, error: ownError } = await context.supabase.from("consultations").select("id").eq("id", data.consultationId).eq("user_id", context.userId).maybeSingle();
      if (ownError || !own) throw new Error("Cuộc tư vấn không thuộc tài khoản của bạn.");
    }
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
      const reply = outputText(res);
      let consultationId = data.consultationId;
      if (!consultationId) {
        const { data: consultation, error: consultationError } = await context.supabase
          .from("consultations")
          .insert({
            user_id: context.userId,
            context: data.context ?? null,
            condition_name: data.conditionName ?? null,
            symptoms: data.symptoms ?? null,
            risk: data.risk ?? null,
          })
          .select("id")
          .single();
        if (consultationError) throw consultationError;
        consultationId = consultation.id;
      }
      const latestQuestion = data.messages.at(-1)?.content ?? "";
      const { error: messagesError } = await context.supabase.from("consultation_messages").insert([
        { consultation_id: consultationId, sender_id: context.userId, kind: "user", body: latestQuestion },
        { consultation_id: consultationId, sender_id: context.userId, kind: "ai", body: reply },
      ]);
      if (messagesError) throw messagesError;
      const { error: touchError } = await context.supabase.from("consultations").update({ updated_at: new Date().toISOString(), status: "open" }).eq("id", consultationId);
      if (touchError) console.error("Consultation activity update failed", touchError.code);
      return { reply, remaining: remaining as number, consultationId };
    } catch (e) {
      console.error(e);
      await context.supabase.rpc("refund_quota");
      throw friendlyError(e);
    }
  });
