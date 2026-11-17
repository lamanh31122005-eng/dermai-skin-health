import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { APP_ROLES, type AppRole, type Consultation } from "./account";

interface ConsultationRow {
  id: string;
  user_id: string;
  context: string | null;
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
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    messages: row.consultation_messages.map((message) => ({
      id: message.id,
      kind: message.kind,
      body: message.body,
      createdAt: message.created_at,
    })),
  };
}

const consultationSelection = "id, user_id, context, status, created_at, updated_at, consultation_messages(id, kind, body, created_at)";

export const getUserDashboard = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const [quotaResult, consultationsResult, profileResult, rolesResult] = await Promise.all([
      context.supabase.rpc("get_quota"),
      context.supabase
        .from("consultations")
        .select(consultationSelection)
        .eq("user_id", context.userId)
        .order("updated_at", { ascending: false })
        .order("created_at", { referencedTable: "consultation_messages", ascending: true })
        .limit(50),
      context.supabase.from("profiles").select("display_name, specialty").eq("user_id", context.userId).single(),
      context.supabase.from("user_roles").select("role").eq("user_id", context.userId),
    ]);
    if (quotaResult.error) throw new Error(quotaResult.error.message);
    if (consultationsResult.error) throw new Error(consultationsResult.error.message);
    if (profileResult.error) throw new Error(profileResult.error.message);
    if (rolesResult.error) throw new Error(rolesResult.error.message);
    const quota = Array.isArray(quotaResult.data) ? quotaResult.data[0] : quotaResult.data;
    return {
      profile: { displayName: profileResult.data.display_name, specialty: profileResult.data.specialty },
      roles: rolesResult.data.map((row) => row.role) as AppRole[],
      quota: { used: quota?.used ?? 0, max: quota?.max_quota ?? 15 },
      consultations: (consultationsResult.data as ConsultationRow[]).map((row) =>
        mapConsultation(row, profileResult.data.display_name),
      ),
    };
  });

export const getDoctorDashboard = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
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
        .order("updated_at", { ascending: false })
        .order("created_at", { referencedTable: "consultation_messages", ascending: true })
        .limit(100),
      context.supabase.from("profiles").select("user_id, display_name, specialty"),
    ]);
    if (consultationsResult.error) throw new Error(consultationsResult.error.message);
    if (profilesResult.error) throw new Error(profilesResult.error.message);
    const names = new Map(profilesResult.data.map((profile) => [profile.user_id, profile.display_name]));
    return {
      consultations: (consultationsResult.data as ConsultationRow[]).map((row) =>
        mapConsultation(row, names.get(row.user_id) ?? "Người dùng"),
      ),
    };
  });

export const replyAsDoctor = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { consultationId: string; body: string }) => {
    if (typeof input?.consultationId !== "string" || !/^[0-9a-f-]{36}$/i.test(input.consultationId)) {
      throw new Error("Cuộc tư vấn không hợp lệ.");
    }
    const body = typeof input.body === "string" ? input.body.trim() : "";
    if (body.length < 2 || body.length > 4000) throw new Error("Phản hồi cần từ 2 đến 4.000 ký tự.");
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
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: allowed, error: roleError } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (roleError) throw new Error(roleError.message);
    if (!allowed) throw new Error("ADMIN_REQUIRED");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const now = new Date();
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
    const [usersResult, profilesResult, rolesResult, quotaResult, consultationsResult, aiMessagesResult] = await Promise.all([
      supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 200 }),
      supabaseAdmin.from("profiles").select("user_id, display_name, specialty"),
      supabaseAdmin.from("user_roles").select("user_id, role"),
      supabaseAdmin.from("user_quota").select("user_id, used, max_quota"),
      supabaseAdmin.from("consultations").select("id", { count: "exact", head: true }),
      supabaseAdmin.from("consultation_messages").select("id", { count: "exact", head: true }).eq("kind", "ai").gte("created_at", monthStart),
    ]);
    if (usersResult.error) throw new Error(usersResult.error.message);
    for (const result of [profilesResult, rolesResult, quotaResult, consultationsResult, aiMessagesResult]) {
      if (result.error) throw new Error(result.error.message);
    }
    const profiles = new Map(profilesResult.data.map((profile) => [profile.user_id, profile]));
    const quotas = new Map(quotaResult.data.map((quota) => [quota.user_id, quota]));
    const roles = new Map<string, AppRole[]>();
    for (const row of rolesResult.data) roles.set(row.user_id, [...(roles.get(row.user_id) ?? []), row.role]);
    return {
      stats: {
        accounts: usersResult.data.users.length,
        doctors: rolesResult.data.filter((row) => row.role === "doctor").length,
        consultations: consultationsResult.count ?? 0,
        aiMessagesThisMonth: aiMessagesResult.count ?? 0,
      },
      accounts: usersResult.data.users.map((account) => ({
        id: account.id,
        email: account.email ?? "Không có email",
        displayName: profiles.get(account.id)?.display_name ?? "Người dùng",
        specialty: profiles.get(account.id)?.specialty ?? null,
        roles: roles.get(account.id) ?? ["user"],
        quota: { used: quotas.get(account.id)?.used ?? 0, max: quotas.get(account.id)?.max_quota ?? 15 },
      })),
    };
  });

export const setAccountRole = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { userId: string; role: AppRole }) => {
    if (typeof input?.userId !== "string" || !/^[0-9a-f-]{36}$/i.test(input.userId)) throw new Error("Tài khoản không hợp lệ.");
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
    if (data.userId === context.userId && data.role !== "admin") throw new Error("Bạn không thể tự gỡ quyền quản trị của chính mình.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error: deleteError } = await supabaseAdmin.from("user_roles").delete().eq("user_id", data.userId);
    if (deleteError) throw new Error(deleteError.message);
    const { error: insertError } = await supabaseAdmin.from("user_roles").insert({ user_id: data.userId, role: data.role });
    if (insertError) throw new Error(insertError.message);
    return { ok: true };
  });
