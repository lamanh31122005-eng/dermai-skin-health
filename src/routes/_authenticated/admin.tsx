import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Activity, MessageCircle, Stethoscope, Users } from "lucide-react";
import { toast } from "sonner";
import { DashboardError, DashboardLoading, DashboardShell } from "@/components/DashboardShell";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { getAdminDashboard, setAccountRole } from "@/lib/dashboard.functions";
import { APP_ROLES, ROLE_LABELS, type AppRole } from "@/lib/account";

export const Route = createFileRoute("/_authenticated/admin")({
  head: () => ({
    meta: [
      { title: "Quản trị hệ thống - DermAI" },
      { name: "description", content: "Quản lý tài khoản, phân quyền và theo dõi hoạt động tư vấn DermAI." },
      { property: "og:title", content: "Quản trị hệ thống - DermAI" },
      { property: "og:description", content: "Bảng điều khiển quản trị tài khoản và vai trò DermAI." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AdminDashboard,
});

function RoleEditor({ userId, currentRole, onSaved }: { userId: string; currentRole: AppRole; onSaved: () => Promise<void> }) {
  const changeRole = useServerFn(setAccountRole);
  const [role, setRole] = useState<AppRole>(currentRole);
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    try {
      await changeRole({ data: { userId, role } });
      await onSaved();
      toast.success("Đã cập nhật vai trò tài khoản.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Không thể cập nhật vai trò.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex min-w-56 items-center gap-2">
      <Select value={role} onValueChange={(value) => setRole(value as AppRole)}>
        <SelectTrigger aria-label="Chọn vai trò"><SelectValue /></SelectTrigger>
        <SelectContent>{APP_ROLES.map((item) => <SelectItem key={item} value={item}>{ROLE_LABELS[item]}</SelectItem>)}</SelectContent>
      </Select>
      <Button type="button" variant="outline" size="sm" onClick={save} disabled={saving || role === currentRole}>{saving ? "Đang lưu" : "Lưu"}</Button>
    </div>
  );
}

function AdminDashboard() {
  const queryClient = useQueryClient();
  const fetchDashboard = useServerFn(getAdminDashboard);
  const { data, error, isLoading } = useQuery({ queryKey: ["admin-dashboard"], queryFn: fetchDashboard });

  if (isLoading) return <DashboardLoading />;
  if (error || !data) return <DashboardError message={error?.message ?? ""} />;
  const stats = [
    { icon: Users, label: "Tài khoản", value: data.stats.accounts },
    { icon: Stethoscope, label: "Bác sĩ", value: data.stats.doctors },
    { icon: MessageCircle, label: "Cuộc tư vấn", value: data.stats.consultations },
    { icon: Activity, label: "Lượt AI trong tháng", value: data.stats.aiMessagesThisMonth },
  ];

  return (
    <DashboardShell title="Quản trị hệ thống" subtitle="Quản lý tài khoản, phân quyền và theo dõi hoạt động tư vấn." roles={["admin"]}>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((stat) => <div key={stat.label} className="rounded-2xl border bg-card p-5 shadow-card"><stat.icon className="h-5 w-5 text-primary" /><div className="mt-3 text-sm text-muted-foreground">{stat.label}</div><div className="mt-1 text-3xl font-bold">{stat.value}</div></div>)}
      </div>
      <section className="mt-6 overflow-hidden rounded-3xl border bg-card shadow-card">
        <div className="border-b p-5"><h2 className="text-lg font-semibold">Tài khoản và vai trò</h2><p className="mt-1 text-sm text-muted-foreground">Mỗi tài khoản có một vai trò chính. Người dùng không thể tự thay đổi quyền của mình.</p></div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[850px] text-left text-sm">
            <thead className="bg-muted text-xs text-muted-foreground"><tr><th className="px-5 py-3 font-medium">Tài khoản</th><th className="px-5 py-3 font-medium">Chuyên khoa</th><th className="px-5 py-3 font-medium">Vai trò hiện tại</th><th className="px-5 py-3 font-medium">Hạn mức tháng</th><th className="px-5 py-3 font-medium">Thay đổi vai trò</th></tr></thead>
            <tbody className="divide-y">
              {data.accounts.map((account) => {
                const currentRole = account.roles.includes("admin") ? "admin" : account.roles.includes("doctor") ? "doctor" : "user";
                return (
                  <tr key={account.id}>
                    <td className="px-5 py-4"><div className="font-medium">{account.displayName}</div><div className="text-xs text-muted-foreground">{account.email}</div></td>
                    <td className="px-5 py-4">{account.specialty ?? "—"}</td>
                    <td className="px-5 py-4"><span className="rounded-full bg-secondary px-2.5 py-1 text-xs font-medium text-secondary-foreground">{ROLE_LABELS[currentRole]}</span></td>
                    <td className="px-5 py-4">Còn {Math.max(0, account.quota.max - account.quota.used)}/{account.quota.max}</td>
                    <td className="px-5 py-4"><RoleEditor key={`${account.id}-${currentRole}`} userId={account.id} currentRole={currentRole} onSaved={() => queryClient.invalidateQueries({ queryKey: ["admin-dashboard"] }).then(() => undefined)} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </DashboardShell>
  );
}
