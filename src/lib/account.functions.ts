import { createServerFn } from "@tanstack/react-start";
import { requireCloudflareSupabaseAuth } from "./server-auth.middleware";
import type { AppRole } from "./account";

export const getMyAccount = createServerFn({ method: "GET" })
  .middleware([requireCloudflareSupabaseAuth])
  .handler(async ({ context }) => {
    const [profileResult, rolesResult] = await Promise.all([
      context.supabase
        .from("profiles")
        .select("display_name, specialty, avatar_url")
        .eq("user_id", context.userId)
        .single(),
      context.supabase.from("user_roles").select("role").eq("user_id", context.userId),
    ]);
    if (profileResult.error) throw new Error(profileResult.error.message);
    if (rolesResult.error) throw new Error(rolesResult.error.message);
    return {
      profile: {
        displayName: profileResult.data.display_name,
        specialty: profileResult.data.specialty,
        avatarUrl: profileResult.data.avatar_url,
      },
      roles: rolesResult.data.map((row) => row.role) as AppRole[],
    };
  });

export const updateMyProfile = createServerFn({ method: "POST" })
  .middleware([requireCloudflareSupabaseAuth])
  .inputValidator((input: { displayName: string; specialty?: string }) => {
    const displayName = typeof input?.displayName === "string" ? input.displayName.trim() : "";
    if (displayName.length < 2 || displayName.length > 80)
      throw new Error("Tên hiển thị cần từ 2 đến 80 ký tự.");
    const specialty = typeof input.specialty === "string" ? input.specialty.trim() : "";
    if (specialty.length > 120) throw new Error("Chuyên khoa không được vượt quá 120 ký tự.");
    return { displayName, specialty };
  })
  .handler(async ({ data, context }) => {
    const { data: isDoctor, error: roleError } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "doctor",
    });
    if (roleError) throw new Error(roleError.message);
    const { error } = await context.supabase
      .from("profiles")
      .update({
        display_name: data.displayName,
        specialty: isDoctor ? data.specialty || null : null,
      })
      .eq("user_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
