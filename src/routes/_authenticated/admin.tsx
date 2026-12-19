import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Activity, MessageCircle, Pencil, Plus, Stethoscope, Trash2, Users } from "lucide-react";
import { toast } from "sonner";
import { DashboardError, DashboardLoading, DashboardShell } from "@/components/DashboardShell";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  createAccount,
  deleteAccount,
  getAdminDashboard,
  setAccountQuota,
  updateAccount,
} from "@/lib/dashboard.functions";
import { APP_ROLES, ROLE_LABELS, type AppRole } from "@/lib/account";
import { ClinicalHistory } from "@/components/ClinicalHistory";
import { Switch } from "@/components/ui/switch";
import { setFewShotReviewer } from "@/lib/few-shot.functions";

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

interface AdminAccount {
  id: string;
  email: string;
  displayName: string;
  specialty: string | null;
  roles: AppRole[];
  canReviewFewShot: boolean;
  quota: { used: number; max: number };
}

function primaryRole(account: AdminAccount): AppRole {
  if (account.roles.includes("admin")) return "admin";
  if (account.roles.includes("doctor")) return "doctor";
  return "user";
}

function AccountEditor({ account, onClose, onSaved }: { account: AdminAccount | null; onClose: () => void; onSaved: () => Promise<void> }) {
  const create = useServerFn(createAccount);
  const update = useServerFn(updateAccount);
  const setQuota = useServerFn(setAccountQuota);
  const [email, setEmail] = useState(account?.email ?? "");
  const [displayName, setDisplayName] = useState(account?.displayName ?? "");
  const [password, setPassword] = useState("");
  const [specialty, setSpecialty] = useState(account?.specialty ?? "");
  const [role, setRole] = useState<AppRole>(account ? primaryRole(account) : "user");
  const [maxQuota, setMaxQuota] = useState(account?.quota.max ?? 15);
  const [saving, setSaving] = useState(false);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    try {
      const payload = { email: email.trim(), displayName: displayName.trim(), specialty: specialty.trim(), role };
      let userId = account?.id;
      if (account) {
        await update({ data: { ...payload, userId: account.id, ...(password ? { password } : {}) } });
      } else {
        const created = await create({ data: { ...payload, password } });
        userId = created.userId;
      }
      if (!userId) throw new Error("Không xác định được tài khoản cần cập nhật hạn mức.");
      await setQuota({ data: { userId, maxQuota } });
      await onSaved();
      toast.success(account ? "Đã cập nhật tài khoản và vai trò." : "Đã tạo tài khoản mới, có thể đăng nhập ngay.");
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Không thể lưu tài khoản.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5"><Label htmlFor="account-name">Tên hiển thị</Label><Input id="account-name" value={displayName} onChange={(event) => setDisplayName(event.target.value)} minLength={2} maxLength={80} required /></div>
        <div className="space-y-1.5"><Label htmlFor="account-email">Email</Label><Input id="account-email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} maxLength={254} required /></div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5"><Label htmlFor="account-role">Vai trò</Label><Select value={role} onValueChange={(value) => setRole(value as AppRole)}><SelectTrigger id="account-role"><SelectValue /></SelectTrigger><SelectContent>{APP_ROLES.map((item) => <SelectItem key={item} value={item}>{ROLE_LABELS[item]}</SelectItem>)}</SelectContent></Select></div>
        <div className="space-y-1.5"><Label htmlFor="account-password">{account ? "Mật khẩu mới (không bắt buộc)" : "Mật khẩu"}</Label><Input id="account-password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} minLength={account ? 8 : 8} required={!account} placeholder={account ? "Để trống nếu giữ nguyên" : "Tối thiểu 8 ký tự"} /></div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="account-quota">Hạn mức hỏi AI mỗi tháng</Label>
        <Input
          id="account-quota"
          type="number"
          min={0}
          max={1000}
          step={1}
          value={maxQuota}
          onChange={(event) => setMaxQuota(Number(event.target.value))}
          required
        />
        <p className="text-xs text-muted-foreground">
          Hạn mức hiện dùng chung theo tháng cho mọi vai trò; 0 sẽ khóa lượt hỏi AI.
        </p>
      </div>
      {role === "doctor" && <div className="space-y-1.5"><Label htmlFor="account-specialty">Chuyên khoa</Label><Input id="account-specialty" value={specialty} onChange={(event) => setSpecialty(event.target.value)} maxLength={120} placeholder="Ví dụ: Da liễu" /></div>}
      <div className="flex justify-end gap-2 border-t pt-4"><Button type="button" variant="outline" onClick={onClose} disabled={saving}>Hủy</Button><Button type="submit" variant="hero" disabled={saving}>{saving ? "Đang lưu..." : account ? "Lưu thay đổi" : "Tạo tài khoản"}</Button></div>
    </form>
  );
}

function AdminDashboard() {
  const queryClient = useQueryClient();
  const fetchDashboard = useServerFn(getAdminDashboard);
  const removeAccount = useServerFn(deleteAccount);
  const updateFewShotReviewer = useServerFn(setFewShotReviewer);
  const { data, error, isLoading } = useQuery({ queryKey: ["admin-dashboard"], queryFn: fetchDashboard, refetchInterval: 15000 });
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<AdminAccount | null>(null);
  const [deleting, setDeleting] = useState<AdminAccount | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [reviewerBusy, setReviewerBusy] = useState<string | null>(null);

  async function refresh() {
    await queryClient.invalidateQueries();
  }

  async function confirmDelete() {
    if (!deleting) return;
    setDeleteBusy(true);
    try {
      await removeAccount({ data: { userId: deleting.id } });
      await refresh();
      toast.success(`Đã xóa tài khoản ${deleting.email}.`);
      setDeleting(null);
    } catch (deleteError) {
      toast.error(deleteError instanceof Error ? deleteError.message : "Không thể xóa tài khoản.");
    } finally {
      setDeleteBusy(false);
    }
  }

  async function toggleReviewer(account: AdminAccount, enabled: boolean) {
    setReviewerBusy(account.id);
    try {
      await updateFewShotReviewer({ data: { userId: account.id, enabled } });
      await queryClient.invalidateQueries({ queryKey: ["admin-dashboard"] });
      toast.success(
        enabled
          ? `Đã cấp quyền reviewer cho ${account.email}.`
          : `Đã thu hồi quyền reviewer của ${account.email}.`,
      );
    } catch (reviewerError) {
      toast.error(
        reviewerError instanceof Error
          ? reviewerError.message
          : "Không thể cập nhật quyền reviewer.",
      );
    } finally {
      setReviewerBusy(null);
    }
  }

  if (isLoading) return <DashboardLoading />;
  if (error || !data) return <DashboardError message={error?.message ?? ""} />;
  const stats = [
    { icon: Users, label: "Tài khoản", value: data.stats.accounts },
    { icon: Stethoscope, label: "Bác sĩ", value: data.stats.doctors },
    { icon: MessageCircle, label: "Cuộc tư vấn", value: data.stats.consultations },
    { icon: Activity, label: "Lượt AI trong tháng", value: data.stats.aiMessagesThisMonth },
  ];

  return (
    <DashboardShell title="Quản trị hệ thống" subtitle="Thêm, sửa, xóa tài khoản và đồng bộ vai trò trên toàn hệ thống." roles={["admin"]}>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((stat) => <div key={stat.label} className="rounded-2xl border bg-card p-5 shadow-card"><stat.icon className="h-5 w-5 text-primary" /><div className="mt-3 text-sm text-muted-foreground">{stat.label}</div><div className="mt-1 text-3xl font-bold">{stat.value}</div></div>)}
      </div>
      <section className="mt-6 overflow-hidden rounded-3xl border bg-card shadow-card">
        <div className="flex flex-col justify-between gap-4 border-b p-5 sm:flex-row sm:items-center">
          <div><h2 className="text-lg font-semibold">Tài khoản và vai trò</h2><p className="mt-1 text-sm text-muted-foreground">Thay đổi áp dụng ngay cho dashboard người dùng và bác sĩ.</p></div>
          <Button variant="hero" onClick={() => { setEditing(null); setEditorOpen(true); }}><Plus className="h-4 w-4" />Thêm tài khoản</Button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1050px] text-left text-sm">
            <thead className="bg-muted text-xs text-muted-foreground"><tr><th className="px-5 py-3 font-medium">Tài khoản</th><th className="px-5 py-3 font-medium">Chuyên khoa</th><th className="px-5 py-3 font-medium">Vai trò</th><th className="px-5 py-3 font-medium">Reviewer few-shot</th><th className="px-5 py-3 font-medium">Hạn mức tháng</th><th className="px-5 py-3 text-right font-medium">Thao tác</th></tr></thead>
            <tbody className="divide-y">
              {(data.accounts as AdminAccount[]).map((account) => (
                <tr key={account.id}>
                  <td className="px-5 py-4"><div className="font-medium">{account.displayName}</div><div className="text-xs text-muted-foreground">{account.email}</div></td>
                  <td className="px-5 py-4">{account.specialty ?? "—"}</td>
                  <td className="px-5 py-4"><span className="rounded-full bg-secondary px-2.5 py-1 text-xs font-medium text-secondary-foreground">{ROLE_LABELS[primaryRole(account)]}</span></td>
                  <td className="px-5 py-4">
                    {account.roles.includes("doctor") ? (
                      <div className="flex items-center gap-2">
                        <Switch
                          checked={account.canReviewFewShot}
                          disabled={reviewerBusy === account.id}
                          aria-label={`Quyền reviewer few-shot cho ${account.email}`}
                          onCheckedChange={(enabled) => void toggleReviewer(account, enabled)}
                        />
                        <span className="text-xs text-muted-foreground">
                          {account.canReviewFewShot ? "Được duyệt" : "Chỉ gửi ảnh"}
                        </span>
                      </div>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="px-5 py-4">Còn {Math.max(0, account.quota.max - account.quota.used)}/{account.quota.max}</td>
                  <td className="px-5 py-4"><div className="flex justify-end gap-2"><Button type="button" variant="outline" size="sm" onClick={() => { setEditing(account); setEditorOpen(true); }}><Pencil className="h-4 w-4" />Sửa</Button><Button type="button" variant="outline" size="sm" className="text-destructive" onClick={() => setDeleting(account)}><Trash2 className="h-4 w-4" />Xóa</Button></div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <ClinicalHistory consultations={data.consultations} />

      <Dialog open={editorOpen} onOpenChange={setEditorOpen}>
        <DialogContent className="max-w-2xl"><DialogHeader><DialogTitle>{editing ? "Sửa tài khoản" : "Thêm tài khoản"}</DialogTitle><DialogDescription>{editing ? "Cập nhật thông tin đăng nhập, hồ sơ và vai trò." : "Tài khoản mới được xác nhận email tự động và có thể đăng nhập ngay."}</DialogDescription></DialogHeader><AccountEditor key={editing?.id ?? "new"} account={editing} onClose={() => setEditorOpen(false)} onSaved={refresh} /></DialogContent>
      </Dialog>
      <AlertDialog open={Boolean(deleting)} onOpenChange={(open) => { if (!open && !deleteBusy) setDeleting(null); }}>
        <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Xóa tài khoản {deleting?.email}?</AlertDialogTitle><AlertDialogDescription>Tài khoản, hồ sơ và lịch sử tư vấn liên quan sẽ bị xóa vĩnh viễn. Không thể hoàn tác thao tác này.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel disabled={deleteBusy}>Hủy</AlertDialogCancel><AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={(event) => { event.preventDefault(); void confirmDelete(); }} disabled={deleteBusy}>{deleteBusy ? "Đang xóa..." : "Xóa vĩnh viễn"}</AlertDialogAction></AlertDialogFooter></AlertDialogContent>
      </AlertDialog>
    </DashboardShell>
  );
}
