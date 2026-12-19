import { createServerFn } from "@tanstack/react-start";
import { requireCloudflareSupabaseAuth } from "./server-auth.middleware";
import { APP_ROLES, type AppRole, type Consultation } from "./account";
import { attachHistory } from "./consultation-history";
import { parseAnalysisResult } from "./dermai-ai";
import { getFewShotAdminClient } from "./few-shot.server";

interface ConsultationRow {
  id: string;
  user_id: string;
  context: string | null;
  condition_name: string | null;
  symptoms: string | null;
  risk: string | null;
  status: "open" | "answered" | "closed";
  created_at: string;
  updated_at: string;
  consultation_messages: {
    id: string;
    kind: "user" | "ai" | "doctor";
    body: string;
    created_at: string;
  }[];
}

function mapConsultation(row: ConsultationRow, patientName = "Người dùng"): Consultation {
  return {
    id: row.id,
    userId: row.user_id,
    patientName,
    context: row.context,
    conditionName: row.condition_name,
    symptoms: row.symptoms,
    risk: row.risk === "low" || row.risk === "medium" || row.risk === "high" ? row.risk : null,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    messages: (row.consultation_messages ?? []).map((message) => ({
      id: message.id,
      kind: message.kind,
      body: message.body,
      createdAt: message.created_at,
    })),
  };
}

const consultationSelection =
  "id, user_id, context, condition_name, symptoms, risk, status, created_at, updated_at";

async function loadHistory(
  client: typeof import("@/integrations/supabase/client").supabase,
  rows: Omit<ConsultationRow, "consultation_messages">[],
  names: Map<string, string>,
) {
  if (!rows.length) return [];
  const { data, error } = await client
    .from("consultation_messages")
    .select("id, consultation_id, kind, body, created_at")
    .in(
      "consultation_id",
      rows.map((row) => row.id),
    )
    .order("created_at", { ascending: true });
  if (error) throw new Error("Không thể tải lịch sử hội thoại. Vui lòng thử lại.");
  return attachHistory(
    rows.map((row) =>
      mapConsultation({ ...row, consultation_messages: [] }, names.get(row.user_id)),
    ),
    data ?? [],
  );
}

function validUserId(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f-]{36}$/i.test(value);
}

function validEmail(value: unknown): value is string {
  return (
    typeof value === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && value.length <= 254
  );
}

export const getUserDashboard = createServerFn({ method: "GET" })
  .middleware([requireCloudflareSupabaseAuth])
  .handler(async ({ context }) => {
    const [quotaResult, consultationsResult, analysesResult, profileResult, rolesResult] =
      await Promise.all([
        context.supabase.rpc("get_quota"),
        context.supabase
          .from("consultations")
          .select(consultationSelection)
          .eq("user_id", context.userId)
          .order("updated_at", { ascending: false })
          .limit(50),
        context.supabase
          .from("analyses")
          .select("id, kind, result, created_at")
          .eq("user_id", context.userId)
          .eq("kind", "skin-screening")
          .order("created_at", { ascending: false })
          .limit(50),
        context.supabase
          .from("profiles")
          .select("display_name, specialty")
          .eq("user_id", context.userId)
          .single(),
        context.supabase.from("user_roles").select("role").eq("user_id", context.userId),
      ]);
    if (quotaResult.error) throw new Error(quotaResult.error.message);
    if (consultationsResult.error) throw new Error(consultationsResult.error.message);
    if (analysesResult.error) throw new Error(analysesResult.error.message);
    if (profileResult.error) throw new Error(profileResult.error.message);
    if (rolesResult.error) throw new Error(rolesResult.error.message);
    const quota = Array.isArray(quotaResult.data) ? quotaResult.data[0] : quotaResult.data;
    const analysisHistory = (analysesResult.data ?? []).map((row) => {
      const saved = row.result as Record<string, unknown>;
      return {
        id: row.id,
        createdAt: row.created_at,
        result: parseAnalysisResult(JSON.stringify(saved)),
        notes: typeof saved["patient_notes"] === "string" ? saved["patient_notes"] : "",
      };
    });
    return {
      profile: {
        displayName: profileResult.data.display_name,
        specialty: profileResult.data.specialty,
      },
      roles: (rolesResult.data ?? []).map((row) => row.role) as AppRole[],
      quota: { used: quota?.used ?? 0, max: quota?.max_quota ?? 15 },
      analysisHistory,
      consultations: await loadHistory(
        context.supabase,
        (consultationsResult.data ?? []) as Omit<ConsultationRow, "consultation_messages">[],
        new Map([[context.userId, profileResult.data.display_name]]),
      ),
    };
  });

export const saveAnalysisHistory = createServerFn({ method: "POST" })
  .middleware([requireCloudflareSupabaseAuth])
  .inputValidator((input: { result: unknown; notes: string }) => {
    let serialized: string | undefined;
    try {
      serialized = JSON.stringify(input?.result);
    } catch {
      throw new Error("Kết quả sàng lọc không hợp lệ.");
    }
    if (!serialized || serialized.length > 20_000)
      throw new Error("Kết quả sàng lọc không hợp lệ.");
    const result = parseAnalysisResult(serialized);
    const notes = typeof input?.notes === "string" ? input.notes.trim() : "";
    if (notes.length > 2000) throw new Error("Ghi chú không được vượt quá 2.000 ký tự.");
    return { result, notes };
  })
  .handler(async ({ data, context }) => {
    const { getSupabaseAdminClient } = await import("./supabase-admin.server");
    const supabaseAdmin = getSupabaseAdminClient();
    const { data: saved, error } = await supabaseAdmin
      .from("analyses")
      .insert({
        user_id: context.userId,
        kind: "skin-screening",
        result: { ...data.result, patient_notes: data.notes },
      })
      .select("id")
      .single();
    if (error) throw new Error("Không thể lưu kết quả vào lịch sử của bạn.");
    return { id: saved.id };
  });

export const getDoctorDashboard = createServerFn({ method: "GET" })
  .middleware([requireCloudflareSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: allowed, error: roleError } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "doctor",
    });
    if (roleError) throw new Error(roleError.message);
    if (!allowed) throw new Error("DOCTOR_REQUIRED");
    const [consultationsResult, profilesResult] = await Promise.all([
      context.supabase
        .from("consultations")
        .select(consultationSelection)
        .order("updated_at", { ascending: false }),
      context.supabase.from("profiles").select("user_id, display_name, specialty"),
    ]);
    if (consultationsResult.error) throw new Error(consultationsResult.error.message);
    if (profilesResult.error) throw new Error(profilesResult.error.message);
    const names = new Map(
      (profilesResult.data ?? []).map((profile) => [profile.user_id, profile.display_name]),
    );
    return {
      consultations: await loadHistory(
        context.supabase,
        (consultationsResult.data ?? []) as Omit<ConsultationRow, "consultation_messages">[],
        names,
      ),
    };
  });

export const replyAsDoctor = createServerFn({ method: "POST" })
  .middleware([requireCloudflareSupabaseAuth])
  .inputValidator((input: { consultationId: string; body: string }) => {
    if (!validUserId(input?.consultationId)) throw new Error("Cuộc tư vấn không hợp lệ.");
    const body = typeof input.body === "string" ? input.body.trim() : "";
    if (body.length < 2 || body.length > 4000)
      throw new Error("Phản hồi cần từ 2 đến 4.000 ký tự.");
    return { consultationId: input.consultationId, body };
  })
  .handler(async ({ data, context }) => {
    const { data: allowed, error: roleError } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "doctor",
    });
    if (roleError) throw new Error(roleError.message);
    if (!allowed) throw new Error("DOCTOR_REQUIRED");
    const { error: messageError } = await context.supabase.from("consultation_messages").insert({
      consultation_id: data.consultationId,
      sender_id: context.userId,
      kind: "doctor",
      body: data.body,
    });
    if (messageError) throw new Error(messageError.message);
    const { error: updateError } = await context.supabase
      .from("consultations")
      .update({ status: "answered" })
      .eq("id", data.consultationId);
    if (updateError) throw new Error(updateError.message);
    return { ok: true };
  });

export const getAdminDashboard = createServerFn({ method: "GET" })
  .middleware([requireCloudflareSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: allowed, error: roleError } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (roleError) throw new Error(roleError.message);
    if (!allowed) throw new Error("ADMIN_REQUIRED");
    const { getSupabaseAdminClient } = await import("./supabase-admin.server");
    const supabaseAdmin = getSupabaseAdminClient();
    const now = new Date();
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
    const [
      usersResult,
      profilesResult,
      rolesResult,
      quotaResult,
      consultationsResult,
      aiMessagesResult,
      reviewersResult,
    ] = await Promise.all([
      supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 200 }),
      supabaseAdmin.from("profiles").select("user_id, display_name, specialty"),
      supabaseAdmin.from("user_roles").select("user_id, role"),
      supabaseAdmin.from("user_quota").select("user_id, used, max_quota, quota_month"),
      context.supabase
        .from("consultations")
        .select(consultationSelection, { count: "exact" })
        .order("updated_at", { ascending: false }),
      supabaseAdmin
        .from("consultation_messages")
        .select("id", { count: "exact", head: true })
        .eq("kind", "ai")
        .gte("created_at", monthStart),
      getFewShotAdminClient().from("few_shot_reviewers").select("user_id"),
    ]);
    if (usersResult.error) throw new Error(usersResult.error.message);
    for (const result of [
      profilesResult,
      rolesResult,
      quotaResult,
      consultationsResult,
      aiMessagesResult,
      reviewersResult,
    ]) {
      if (result.error) throw new Error(result.error.message);
    }
    const profiles = new Map(
      (profilesResult.data ?? []).map((profile) => [profile.user_id, profile]),
    );
    const quotas = new Map((quotaResult.data ?? []).map((quota) => [quota.user_id, quota]));
    const fewShotReviewerIds = new Set((reviewersResult.data ?? []).map((row) => row.user_id));
    const roles = new Map<string, AppRole[]>();
    for (const row of rolesResult.data ?? [])
      roles.set(row.user_id, [...(roles.get(row.user_id) ?? []), row.role]);
    return {
      currentUserId: context.userId,
      consultations: await loadHistory(
        context.supabase,
        (consultationsResult.data ?? []) as Omit<ConsultationRow, "consultation_messages">[],
        new Map(
          (profilesResult.data ?? []).map((profile) => [profile.user_id, profile.display_name]),
        ),
      ),
      stats: {
        accounts: usersResult.data.users.length,
        doctors: (rolesResult.data ?? []).filter((row) => row.role === "doctor").length,
        consultations: consultationsResult.count ?? 0,
        aiMessagesThisMonth: aiMessagesResult.count ?? 0,
      },
      accounts: usersResult.data.users.map((account) => ({
        id: account.id,
        email: account.email ?? "Không có email",
        displayName: profiles.get(account.id)?.display_name ?? "Người dùng",
        specialty: profiles.get(account.id)?.specialty ?? null,
        roles: roles.get(account.id) ?? ["user"],
        canReviewFewShot: fewShotReviewerIds.has(account.id),
        quota: {
          used:
            quotas.get(account.id)?.quota_month === monthStart.slice(0, 10)
              ? (quotas.get(account.id)?.used ?? 0)
              : 0,
          max: quotas.get(account.id)?.max_quota ?? 15,
        },
      })),
    };
  });

export const setAccountQuota = createServerFn({ method: "POST" })
  .middleware([requireCloudflareSupabaseAuth])
  .inputValidator((input: { userId: string; maxQuota: number }) => {
    if (!validUserId(input?.userId)) throw new Error("Tài khoản không hợp lệ.");
    if (!Number.isInteger(input.maxQuota) || input.maxQuota < 0 || input.maxQuota > 1000)
      throw new Error("Hạn mức cần là số nguyên từ 0 đến 1.000 lượt mỗi tháng.");
    return { userId: input.userId, maxQuota: input.maxQuota };
  })
  .handler(async ({ data, context }) => {
    const { data: allowed, error: roleError } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (roleError) throw new Error(roleError.message);
    if (!allowed) throw new Error("ADMIN_REQUIRED");
    const { getSupabaseAdminClient } = await import("./supabase-admin.server");
    const supabaseAdmin = getSupabaseAdminClient();
    const { data: target, error: targetError } = await supabaseAdmin.auth.admin.getUserById(
      data.userId,
    );
    if (targetError) throw new Error(targetError.message);
    if (!target.user) throw new Error("Không tìm thấy tài khoản.");
    const { error } = await supabaseAdmin
      .from("user_quota")
      .upsert({ user_id: data.userId, max_quota: data.maxQuota }, { onConflict: "user_id" });
    if (error) throw new Error("Không thể cập nhật hạn mức tài khoản.");
    return { ok: true };
  });

export const createAccount = createServerFn({ method: "POST" })
  .middleware([requireCloudflareSupabaseAuth])
  .inputValidator(
    (input: {
      email: string;
      password: string;
      displayName: string;
      specialty?: string;
      role: AppRole;
    }) => {
      if (!validEmail(input?.email)) throw new Error("Email không hợp lệ.");
      if (
        typeof input.password !== "string" ||
        input.password.length < 8 ||
        input.password.length > 72
      )
        throw new Error("Mật khẩu cần từ 8 đến 72 ký tự.");
      const displayName = typeof input.displayName === "string" ? input.displayName.trim() : "";
      if (displayName.length < 2 || displayName.length > 80)
        throw new Error("Tên hiển thị cần từ 2 đến 80 ký tự.");
      if (!APP_ROLES.includes(input.role)) throw new Error("Vai trò không hợp lệ.");
      const specialty = typeof input.specialty === "string" ? input.specialty.trim() : "";
      if (specialty.length > 120) throw new Error("Chuyên khoa không được vượt quá 120 ký tự.");
      return {
        email: input.email.toLowerCase(),
        password: input.password,
        displayName,
        specialty,
        role: input.role,
      };
    },
  )
  .handler(async ({ data, context }) => {
    const { data: allowed, error: roleError } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (roleError) throw new Error(roleError.message);
    if (!allowed) throw new Error("ADMIN_REQUIRED");
    const { getSupabaseAdminClient } = await import("./supabase-admin.server");
    const supabaseAdmin = getSupabaseAdminClient();
    const { data: created, error: createError } = await supabaseAdmin.auth.admin.createUser({
      email: data.email,
      password: data.password,
      email_confirm: true,
      user_metadata: { display_name: data.displayName },
    });
    if (createError) throw new Error(createError.message);
    if (!created.user) throw new Error("Không thể tạo tài khoản.");
    const userId = created.user.id;
    const { error: profileError } = await supabaseAdmin
      .from("profiles")
      .update({
        display_name: data.displayName,
        specialty: data.role === "doctor" ? data.specialty || null : null,
      })
      .eq("user_id", userId);
    const { error: insertError } = await context.supabase.rpc("replace_account_role", {
      target_user_id: userId,
      new_role: data.role,
      new_specialty: data.specialty,
    });
    if (profileError || insertError) {
      await supabaseAdmin.auth.admin.deleteUser(userId);
      throw new Error(
        profileError?.message ?? insertError?.message ?? "Không thể thiết lập tài khoản.",
      );
    }
    return { ok: true, userId };
  });

export const updateAccount = createServerFn({ method: "POST" })
  .middleware([requireCloudflareSupabaseAuth])
  .inputValidator(
    (input: {
      userId: string;
      email: string;
      password?: string;
      displayName: string;
      specialty?: string;
      role: AppRole;
    }) => {
      if (!validUserId(input?.userId)) throw new Error("Tài khoản không hợp lệ.");
      if (!validEmail(input.email)) throw new Error("Email không hợp lệ.");
      if (input.password && (input.password.length < 8 || input.password.length > 72))
        throw new Error("Mật khẩu mới cần từ 8 đến 72 ký tự.");
      const displayName = typeof input.displayName === "string" ? input.displayName.trim() : "";
      if (displayName.length < 2 || displayName.length > 80)
        throw new Error("Tên hiển thị cần từ 2 đến 80 ký tự.");
      if (!APP_ROLES.includes(input.role)) throw new Error("Vai trò không hợp lệ.");
      const specialty = typeof input.specialty === "string" ? input.specialty.trim() : "";
      if (specialty.length > 120) throw new Error("Chuyên khoa không được vượt quá 120 ký tự.");
      return {
        userId: input.userId,
        email: input.email.toLowerCase(),
        password: input.password || undefined,
        displayName,
        specialty,
        role: input.role,
      };
    },
  )
  .handler(async ({ data, context }) => {
    const { data: allowed, error: roleError } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (roleError) throw new Error(roleError.message);
    if (!allowed) throw new Error("ADMIN_REQUIRED");
    if (data.userId === context.userId && data.role !== "admin")
      throw new Error("Bạn không thể tự gỡ quyền quản trị của chính mình.");
    const { getSupabaseAdminClient } = await import("./supabase-admin.server");
    const supabaseAdmin = getSupabaseAdminClient();
    const { error: authError } = await supabaseAdmin.auth.admin.updateUserById(data.userId, {
      email: data.email,
      ...(data.password ? { password: data.password } : {}),
      user_metadata: { display_name: data.displayName },
    });
    if (authError) throw new Error(authError.message);
    const { error: profileError } = await supabaseAdmin
      .from("profiles")
      .update({
        display_name: data.displayName,
        specialty: data.role === "doctor" ? data.specialty || null : null,
      })
      .eq("user_id", data.userId);
    if (profileError) throw new Error(profileError.message);
    const { error: roleUpdateError } = await context.supabase.rpc("replace_account_role", {
      target_user_id: data.userId,
      new_role: data.role,
      new_specialty: data.specialty,
    });
    if (roleUpdateError) throw new Error(roleUpdateError.message);
    return { ok: true };
  });

export const deleteAccount = createServerFn({ method: "POST" })
  .middleware([requireCloudflareSupabaseAuth])
  .inputValidator((input: { userId: string }) => {
    if (!validUserId(input?.userId)) throw new Error("Tài khoản không hợp lệ.");
    return { userId: input.userId };
  })
  .handler(async ({ data, context }) => {
    const { data: allowed, error: roleError } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (roleError) throw new Error(roleError.message);
    if (!allowed) throw new Error("ADMIN_REQUIRED");
    if (data.userId === context.userId)
      throw new Error("Bạn không thể xóa tài khoản đang đăng nhập.");
    const { getSupabaseAdminClient } = await import("./supabase-admin.server");
    const supabaseAdmin = getSupabaseAdminClient();
    const { error } = await supabaseAdmin.auth.admin.deleteUser(data.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const setAccountRole = createServerFn({ method: "POST" })
  .middleware([requireCloudflareSupabaseAuth])
  .inputValidator((input: { userId: string; role: AppRole }) => {
    if (!validUserId(input?.userId)) throw new Error("Tài khoản không hợp lệ.");
    if (!APP_ROLES.includes(input.role)) throw new Error("Vai trò không hợp lệ.");
    return { userId: input.userId, role: input.role };
  })
  .handler(async ({ data, context }) => {
    const { data: allowed, error: roleError } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (roleError) throw new Error(roleError.message);
    if (!allowed) throw new Error("ADMIN_REQUIRED");
    if (data.userId === context.userId && data.role !== "admin")
      throw new Error("Bạn không thể tự gỡ quyền quản trị của chính mình.");
    const { error } = await context.supabase.rpc("replace_account_role", {
      target_user_id: data.userId,
      new_role: data.role,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });
