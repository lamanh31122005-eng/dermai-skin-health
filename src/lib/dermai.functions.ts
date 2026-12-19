import { createServerFn } from "@tanstack/react-start";
import { requireCloudflareSupabaseAuth } from "./server-auth.middleware";
import { AI_PUBLIC_ERROR_PREFIX, extractAiText, parseAnalysisResult } from "./dermai-ai";
import { callDermAi } from "./dermai-ai.server";
import { DISEASE_GROUPS } from "./dermai";
import { loadApprovedFewShotExamples } from "./few-shot.server";

function friendlyError(e: unknown): Error {
  if (e instanceof Error && e.message.startsWith(AI_PUBLIC_ERROR_PREFIX)) {
    return new Error(e.message.slice(AI_PUBLIC_ERROR_PREFIX.length));
  }
  return new Error("Không thể xử lý yêu cầu lúc này. Vui lòng thử lại.");
}

export const getQuota = createServerFn({ method: "GET" })
  .middleware([requireCloudflareSupabaseAuth])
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
    if (symptoms.length > 2000)
      throw new Error("Mô tả triệu chứng không được vượt quá 2.000 ký tự.");
    return { image: input.image, symptoms };
  })
  .handler(async ({ data }) => {
    try {
      const fewShotExamples = await loadApprovedFewShotExamples();
      const response = await callDermAi({
        instructions: [
          "Bạn là mô-đun hỗ trợ sàng lọc da liễu DermAI, không phải bác sĩ và không đưa ra chẩn đoán. Ảnh đầu vào đã được chuẩn hóa 512x512 và căn giữa vùng tổn thương. " +
            "Nếu có ảnh mẫu đã được bác sĩ reviewer phê duyệt, chỉ dùng chúng làm ví dụ tham khảo; không khẳng định chẩn đoán hoặc suy ra độ chính xác lâm sàng từ số lượng mẫu nhỏ. " +
            "Kết hợp hình ảnh với mô tả triệu chứng do người dùng cung cấp; không suy diễn các thông tin y tế không có trong dữ liệu. " +
            "Hãy phân tích đặc trưng hình thái (màu sắc, bờ, vảy, sẩn, mụn mủ, đối xứng, kích thước) và chọn nhóm sàng lọc phù hợp nhất trong: " +
            DISEASE_GROUPS.join(", ") +
            ". confidence là mức độ phù hợp ước tính 0-100, chưa hiệu chuẩn lâm sàng. differentials gồm 2-3 nhóm khác, xác suất giảm dần. " +
            "risk: low = có thể theo dõi và chăm sóc tại nhà; medium = nên hẹn khám nếu kéo dài hoặc không đỡ; high = nghi ác tính hoặc nhiễm trùng nặng, cần khám chuyên khoa ngay. Áp dụng quy tắc ABCDE cho nốt sắc tố và luôn nâng mức ưu tiên khi triệu chứng có dấu hiệu nguy hiểm. " +
            "description là phần giải thích sàng lọc dễ hiểu, nêu những đặc điểm ảnh và triệu chứng khiến hệ thống chọn nhóm đó, đồng thời nói rõ giới hạn. " +
            "description tối đa 120 từ. symptoms gồm 3-5 nhận xét cụ thể tách rõ 'Quan sát ảnh:', 'Bạn mô tả:' và 'Chưa có thông tin:'; nêu vị trí, thời gian, ngứa/đau, vảy/dịch nếu có dữ liệu, không liệt kê triệu chứng chung như đã có ở người dùng. " +
            "suggestions là 3 bước tiếp theo cụ thể, an toàn, không kê đơn; mỗi bước dưới 35 từ, ưu tiên theo dõi, tránh kích ứng và thời điểm cần gặp bác sĩ. " +
            "Nếu ảnh không phải vùng da hoặc quá mờ, đặt is_skin_image=false, top.name='Không xác định', confidence=0, risk='low' và hướng dẫn chụp lại; vẫn khuyên đi khám ngay nếu mô tả có dấu hiệu nguy hiểm. " +
            "Viết toàn bộ bằng tiếng Việt, ngắn gọn, không khẳng định chẩn đoán. Trả về duy nhất JSON hợp lệ, không dùng markdown, gồm các trường is_skin_image (boolean), image_quality (string), top (name, confidence), differentials (mảng name, confidence), risk (low|medium|high), description (string), symptoms (mảng string), suggestions (mảng string).",
        ].join(" "),
        messages: [
          {
            role: "user",
            content: `Phân tích ảnh tổn thương da kết hợp mô tả sau: ${data.symptoms}`,
          },
        ],
        image: data.image,
        fewShotExamples,
        json: true,
        maxTokens: 1100,
      });
      const result = parseAnalysisResult(extractAiText(response));
      result.clinicalComparisonStatus =
        fewShotExamples.length > 0 ? "reference_available" : "pending";
      return { result };
    } catch (e) {
      console.error(e);
      throw friendlyError(e);
    }
  });

type ChatMsg = { role: "user" | "assistant"; content: string };

export const askDoctor = createServerFn({ method: "POST" })
  .middleware([requireCloudflareSupabaseAuth])
  .inputValidator(
    (input: {
      messages: ChatMsg[];
      context?: string | undefined;
      consultationId?: string | undefined;
      conditionName?: string | undefined;
      symptoms?: string | undefined;
      risk?: string | undefined;
    }) => {
      if (!Array.isArray(input?.messages) || input.messages.length === 0)
        throw new Error("Thiếu câu hỏi.");
      const messages = input.messages.slice(-10).map((m) => ({
        role: m.role === "assistant" ? ("assistant" as const) : ("user" as const),
        content: String(m.content).slice(0, 2000),
      }));
      if (input.consultationId && !/^[0-9a-f-]{36}$/i.test(input.consultationId))
        throw new Error("Cuộc tư vấn không hợp lệ.");
      const risk = ["low", "medium", "high"].includes(input.risk ?? "") ? input.risk : undefined;
      return {
        messages,
        context: input.context ? String(input.context).slice(0, 3000) : undefined,
        consultationId: input.consultationId || undefined,
        conditionName: input.conditionName ? String(input.conditionName).slice(0, 160) : undefined,
        symptoms: input.symptoms ? String(input.symptoms).slice(0, 2000) : undefined,
        risk,
      };
    },
  )
  .handler(async ({ data, context }) => {
    if (data.consultationId) {
      const { data: own, error: ownError } = await context.supabase
        .from("consultations")
        .select("id")
        .eq("id", data.consultationId)
        .eq("user_id", context.userId)
        .maybeSingle();
      if (ownError || !own) throw new Error("Cuộc tư vấn không thuộc tài khoản của bạn.");
    }
    const { data: remaining, error } = await context.supabase.rpc("consume_quota");
    if (error) throw new Error(error.message);
    if ((remaining as number) < 0) throw new Error("QUOTA_EXCEEDED");
    try {
      const response = await callDermAi({
        instructions: [
          "Bạn là Bác sĩ AI của DermAI, trợ lý tư vấn da liễu tham khảo. Trả lời bằng tiếng Việt, rõ ràng, thân thiện, dưới 250 từ, dùng gạch đầu dòng khi hợp lý. " +
            "Không kê đơn thuốc kê toa, không khẳng định chẩn đoán. Khi có dấu hiệu nguy hiểm, khuyên đi khám chuyên khoa ngay." +
            (data.context ? `\nKết quả sàng lọc gần nhất của người dùng: ${data.context}` : ""),
        ].join(" "),
        messages: data.messages,
        maxTokens: 500,
      });
      const reply = extractAiText(response);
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
        {
          consultation_id: consultationId,
          sender_id: context.userId,
          kind: "user",
          body: latestQuestion,
        },
        { consultation_id: consultationId, sender_id: context.userId, kind: "ai", body: reply },
      ]);
      if (messagesError) throw messagesError;
      const { error: touchError } = await context.supabase
        .from("consultations")
        .update({ updated_at: new Date().toISOString(), status: "open" })
        .eq("id", consultationId);
      if (touchError) console.error("Consultation activity update failed", touchError.code);
      return { reply, remaining: remaining as number, consultationId };
    } catch (e) {
      console.error(e);
      await context.supabase.rpc("refund_quota");
      throw friendlyError(e);
    }
  });
