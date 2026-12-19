import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireCloudflareSupabaseAuth } from "./server-auth.middleware";
import { FEW_SHOT_LABELS, type FewShotLabel } from "./few-shot";
import { downloadFewShotImage, FEW_SHOT_BUCKET, getFewShotAdminClient } from "./few-shot.server";
import { base64FromDataUrl } from "./dermai-ai";
import type { Database } from "@/integrations/supabase/types";

const IMAGE_LIMIT = 4_000_000;

async function hasRole(
  supabase: SupabaseClient<Database>,
  userId: string,
  role: "admin" | "doctor",
) {
  const { data, error } = await supabase.rpc("has_role", {
    _user_id: userId,
    _role: role,
  });
  if (error) throw new Error("Không thể xác minh quyền tài khoản.");
  return data === true;
}

function isFewShotLabel(value: unknown): value is FewShotLabel {
  return typeof value === "string" && FEW_SHOT_LABELS.some((label) => label === value);
}

function boundedText(value: unknown, min: number, max: number, error: string) {
  if (typeof value !== "string" || value.trim().length < min || value.trim().length > max) {
    throw new Error(error);
  }
  return value.trim();
}

export const getFewShotExamples = createServerFn({ method: "GET" })
  .middleware([requireCloudflareSupabaseAuth])
  .handler(async ({ context }) => {
    if (!(await hasRole(context.supabase, context.userId, "doctor"))) {
      throw new Error("DOCTOR_REQUIRED");
    }

    const admin = getFewShotAdminClient();
    const { data: reviewer, error: reviewerError } = await admin
      .from("few_shot_reviewers")
      .select("user_id")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (reviewerError) throw new Error("Không thể xác minh quyền duyệt ảnh mẫu.");
    const canReview = Boolean(reviewer);
    let query = admin
      .from("few_shot_examples")
      .select(
        "id, storage_path, content_type, label, source, license, uploaded_by, status, reviewed_by, reviewed_at, rejection_reason, created_at",
      )
      .order("created_at", { ascending: false })
      .limit(50);
    if (!canReview) query = query.eq("uploaded_by", context.userId);
    const { data: examples, error } = await query;
    if (error) throw new Error("Không thể tải danh sách ảnh mẫu.");

    return {
      canReview,
      examples: await Promise.all(
        examples.map(async (example) => ({
          id: example.id,
          label: example.label,
          source: example.source,
          license: example.license,
          uploadedByCurrentUser: example.uploaded_by === context.userId,
          status: example.status,
          reviewedAt: example.reviewed_at,
          rejectionReason: example.rejection_reason,
          createdAt: example.created_at,
        })),
      ),
    };
  });

export const getFewShotReviewImage = createServerFn({ method: "GET" })
  .middleware([requireCloudflareSupabaseAuth])
  .inputValidator((input: { id: string }) => {
    if (typeof input?.id !== "string" || !/^[0-9a-f-]{36}$/i.test(input.id)) {
      throw new Error("Ảnh mẫu không hợp lệ.");
    }
    return { id: input.id };
  })
  .handler(async ({ data, context }) => {
    if (!(await hasRole(context.supabase, context.userId, "doctor"))) {
      throw new Error("DOCTOR_REQUIRED");
    }
    const admin = getFewShotAdminClient();
    const [{ data: reviewer, error: reviewerError }, { data: example, error }] = await Promise.all([
      admin
        .from("few_shot_reviewers")
        .select("user_id")
        .eq("user_id", context.userId)
        .maybeSingle(),
      admin
        .from("few_shot_examples")
        .select("storage_path, content_type, uploaded_by, status")
        .eq("id", data.id)
        .maybeSingle(),
    ]);
    if (reviewerError) throw new Error("Không thể xác minh quyền duyệt ảnh mẫu.");
    if (error) throw new Error("Không thể tải thông tin ảnh mẫu.");
    if (!example || example.status !== "pending") {
      throw new Error("Chỉ có thể xem ảnh mẫu đang chờ duyệt.");
    }
    if (!reviewer && example.uploaded_by !== context.userId) {
      throw new Error("FEW_SHOT_REVIEWER_REQUIRED");
    }
    return {
      imageDataUrl: await downloadFewShotImage(example.storage_path, example.content_type),
    };
  });

export const submitFewShotExample = createServerFn({ method: "POST" })
  .middleware([requireCloudflareSupabaseAuth])
  .inputValidator((input: { image: string; label: string; source: string; license: string }) => {
    if (!isFewShotLabel(input?.label)) {
      throw new Error("Nhãn ảnh mẫu không hợp lệ.");
    }
    const source = boundedText(input?.source, 2, 1000, "Cần ghi nguồn ảnh.");
    const license = boundedText(input?.license, 2, 500, "Cần ghi giấy phép sử dụng ảnh.");
    if (
      typeof input?.image !== "string" ||
      input.image.length > Math.ceil((IMAGE_LIMIT * 4) / 3) + 32 ||
      !/^data:image\/(jpeg|png);base64,[A-Za-z0-9+/]+=*$/.test(input.image)
    ) {
      throw new Error("Ảnh mẫu cần là JPG/PNG hợp lệ và không vượt quá 4 MB.");
    }
    const mimeType: "image/png" | "image/jpeg" = input.image.startsWith("data:image/png;")
      ? "image/png"
      : "image/jpeg";
    let binary: string;
    try {
      binary = atob(base64FromDataUrl(input.image));
    } catch {
      throw new Error("Ảnh mẫu cần là JPG/PNG hợp lệ và không vượt quá 4 MB.");
    }
    const encoded = base64FromDataUrl(input.image);
    if (btoa(binary).replace(/=+$/, "") !== encoded.replace(/=+$/, "")) {
      throw new Error("Ảnh mẫu cần là JPG/PNG hợp lệ và không vượt quá 4 MB.");
    }
    const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    if (bytes.length === 0 || bytes.length > IMAGE_LIMIT) {
      throw new Error("Ảnh mẫu cần là JPG/PNG hợp lệ và không vượt quá 4 MB.");
    }
    const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    const isPng =
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a;
    if ((mimeType === "image/jpeg" && !isJpeg) || (mimeType === "image/png" && !isPng)) {
      throw new Error("Nội dung ảnh không khớp với định dạng JPG/PNG đã chọn.");
    }
    return { bytes, mimeType, label: input.label, source, license };
  })
  .handler(async ({ data, context }) => {
    if (!(await hasRole(context.supabase, context.userId, "doctor"))) {
      throw new Error("DOCTOR_REQUIRED");
    }
    const admin = getFewShotAdminClient();
    const extension = data.mimeType === "image/png" ? "png" : "jpg";
    const storagePath = `${crypto.randomUUID()}.${extension}`;
    const { error: uploadError } = await admin.storage
      .from(FEW_SHOT_BUCKET)
      .upload(storagePath, data.bytes, {
        contentType: data.mimeType,
        upsert: false,
      });
    if (uploadError) throw new Error("Không thể lưu ảnh vào kho riêng tư.");

    const { data: saved, error: insertError } = await admin
      .from("few_shot_examples")
      .insert({
        storage_path: storagePath,
        content_type: data.mimeType,
        label: data.label,
        source: data.source,
        license: data.license,
        uploaded_by: context.userId,
      })
      .select("id")
      .single();
    if (insertError) {
      const { error: cleanupError } = await admin.storage
        .from(FEW_SHOT_BUCKET)
        .remove([storagePath]);
      if (cleanupError) {
        console.error("[Few-shot] Uploaded image cleanup failed", cleanupError.message);
      }
      throw new Error("Không thể tạo bản ghi ảnh mẫu; ảnh chưa được đưa vào bộ few-shot.");
    }
    return { id: saved.id };
  });

export const reviewFewShotExample = createServerFn({ method: "POST" })
  .middleware([requireCloudflareSupabaseAuth])
  .inputValidator((input: { id: string; decision: "approved" | "rejected"; reason?: string }) => {
    if (typeof input?.id !== "string" || !/^[0-9a-f-]{36}$/i.test(input.id)) {
      throw new Error("Ảnh mẫu không hợp lệ.");
    }
    if (input.decision !== "approved" && input.decision !== "rejected") {
      throw new Error("Quyết định duyệt không hợp lệ.");
    }
    const reason =
      input.decision === "rejected"
        ? boundedText(input.reason, 2, 1000, "Cần ghi lý do từ chối.")
        : undefined;
    return { id: input.id, decision: input.decision, reason };
  })
  .handler(async ({ data, context }) => {
    if (!(await hasRole(context.supabase, context.userId, "doctor"))) {
      throw new Error("DOCTOR_REQUIRED");
    }
    const admin = getFewShotAdminClient();
    const { data: reviewer, error: reviewerError } = await admin
      .from("few_shot_reviewers")
      .select("user_id")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (reviewerError) throw new Error("Không thể xác minh quyền duyệt ảnh mẫu.");
    if (!reviewer) throw new Error("FEW_SHOT_REVIEWER_REQUIRED");

    const { data: pending, error: pendingError } = await admin
      .from("few_shot_examples")
      .select("id, uploaded_by")
      .eq("id", data.id)
      .eq("status", "pending")
      .maybeSingle();
    if (pendingError) throw new Error("Không thể đọc trạng thái ảnh mẫu.");
    if (!pending) throw new Error("Ảnh mẫu không còn ở trạng thái chờ duyệt.");
    if (pending.uploaded_by === context.userId) {
      throw new Error("Không thể tự duyệt ảnh mẫu do chính bạn gửi.");
    }

    const { data: updated, error } = await admin
      .from("few_shot_examples")
      .update({
        status: data.decision,
        reviewed_by: context.userId,
        reviewed_at: new Date().toISOString(),
        rejection_reason: data.decision === "rejected" ? (data.reason ?? null) : null,
      })
      .eq("id", data.id)
      .eq("status", "pending")
      .select("id")
      .maybeSingle();
    if (error) throw new Error("Không thể cập nhật quyết định duyệt.");
    if (!updated) throw new Error("Ảnh mẫu vừa được xử lý bởi người duyệt khác.");
    return { ok: true };
  });

export const setFewShotReviewer = createServerFn({ method: "POST" })
  .middleware([requireCloudflareSupabaseAuth])
  .inputValidator((input: { userId: string; enabled: boolean }) => {
    if (typeof input?.userId !== "string" || !/^[0-9a-f-]{36}$/i.test(input.userId)) {
      throw new Error("Tài khoản không hợp lệ.");
    }
    if (typeof input.enabled !== "boolean") throw new Error("Trạng thái reviewer không hợp lệ.");
    return { userId: input.userId, enabled: input.enabled };
  })
  .handler(async ({ data, context }) => {
    if (!(await hasRole(context.supabase, context.userId, "admin"))) {
      throw new Error("ADMIN_REQUIRED");
    }
    const admin = getFewShotAdminClient();
    if (data.enabled) {
      const { data: doctorRole, error: roleError } = await admin
        .from("user_roles")
        .select("user_id")
        .eq("user_id", data.userId)
        .eq("role", "doctor")
        .maybeSingle();
      if (roleError) throw new Error("Không thể xác minh vai trò bác sĩ.");
      if (!doctorRole) throw new Error("Chỉ có thể cấp quyền reviewer cho tài khoản bác sĩ.");

      const { error } = await admin
        .from("few_shot_reviewers")
        .upsert({ user_id: data.userId, granted_by: context.userId }, { onConflict: "user_id" });
      if (error) throw new Error("Không thể cấp quyền reviewer.");
    } else {
      const { error } = await admin.from("few_shot_reviewers").delete().eq("user_id", data.userId);
      if (error) throw new Error("Không thể thu hồi quyền reviewer.");
    }
    return { ok: true };
  });
