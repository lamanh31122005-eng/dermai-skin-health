import type { ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { LayoutDashboard, LogOut, ScanFace, Stethoscope, Users } from "lucide-react";
import { Logo } from "@/components/Logo";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { canAccessArea, type AppRole } from "@/lib/account";

export function DashboardShell({
  title,
  subtitle,
  roles,
  children,
}: {
  title: string;
  subtitle: string;
  roles: AppRole[];
  children: ReactNode;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  async function signOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  return (
    <div className="min-h-screen bg-hero">
      <header className="sticky top-0 z-20 border-b bg-background/80 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3">
          <Logo />
          <div className="flex items-center gap-1 sm:gap-2">
            <Button asChild variant="ghost" size="sm">
              <Link to="/app">
                <ScanFace className="h-4 w-4" />
                <span className="hidden sm:inline">Sàng lọc AI</span>
              </Link>
            </Button>
            <Button asChild variant="ghost" size="sm">
              <Link to="/dashboard">
                <LayoutDashboard className="h-4 w-4" />
                <span className="hidden sm:inline">Tài khoản</span>
              </Link>
            </Button>
            {canAccessArea(roles, "doctor") && (
              <Button asChild variant="ghost" size="sm">
                <Link to="/doctor">
                  <Stethoscope className="h-4 w-4" />
                  <span className="hidden sm:inline">Bác sĩ</span>
                </Link>
              </Button>
            )}
            {canAccessArea(roles, "admin") && (
              <Button asChild variant="ghost" size="sm">
                <Link to="/admin">
                  <Users className="h-4 w-4" />
                  <span className="hidden sm:inline">Quản trị</span>
                </Link>
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={signOut}>
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">Đăng xuất</span>
            </Button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-7">
        <div className="mb-6">
          <h1 className="font-display text-2xl font-bold sm:text-3xl">{title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>
        </div>
        {children}
      </main>
    </div>
  );
}

export function DashboardLoading() {
  return (
    <div className="grid min-h-screen place-items-center bg-hero text-sm text-muted-foreground">
      Đang tải bảng điều khiển...
    </div>
  );
}

export function DashboardError({ message }: { message: string }) {
  const friendly = message.includes("DOCTOR_REQUIRED")
    ? "Tài khoản này không có quyền bác sĩ."
    : message.includes("ADMIN_REQUIRED")
      ? "Tài khoản này không có quyền quản trị."
      : message.includes("SUPABASE_SERVICE_ROLE_KEY")
        ? "Cloudflare Worker chưa được cấu hình secret SUPABASE_SERVICE_ROLE_KEY."
        : message.includes("Supabase server configuration")
          ? "Cloudflare Worker chưa có cấu hình kết nối Supabase."
          : "Không thể tải bảng điều khiển. Vui lòng thử lại.";
  return (
    <div className="grid min-h-screen place-items-center bg-hero px-4">
      <div className="max-w-md rounded-3xl border bg-card p-7 text-center shadow-card">
        <p className="font-semibold">{friendly}</p>
        <Button asChild variant="outline" className="mt-4">
          <Link to="/dashboard">Về bảng điều khiển của tôi</Link>
        </Button>
      </div>
    </div>
  );
}
