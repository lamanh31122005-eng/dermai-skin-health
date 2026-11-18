export const APP_ROLES = ["admin", "doctor", "user"] as const;
export type AppRole = (typeof APP_ROLES)[number];
export type DashboardArea = "admin" | "doctor" | "user";

export const ROLE_LABELS: Record<AppRole, string> = {
  admin: "Quản trị viên",
  doctor: "Bác sĩ",
  user: "Người dùng",
};

export function canAccessArea(roles: AppRole[], area: DashboardArea) {
  if (area === "admin") return roles.includes("admin");
  if (area === "doctor") return roles.includes("doctor");
  return true;
}

export function dashboardPath(roles: AppRole[]) {
  if (roles.includes("admin")) return "/admin" as const;
  if (roles.includes("doctor")) return "/doctor" as const;
  return "/dashboard" as const;
}

export interface ConsultationMessage {
  id: string;
  kind: "user" | "ai" | "doctor";
  body: string;
  createdAt: string;
}

export interface Consultation {
  id: string;
  userId: string;
  patientName: string;
  context: string | null;
  conditionName: string | null;
  symptoms: string | null;
  risk: "low" | "medium" | "high" | null;
  status: "open" | "answered" | "closed";
  createdAt: string;
  updatedAt: string;
  messages: ConsultationMessage[];
}
