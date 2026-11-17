import { describe, expect, it } from "vitest";
import { canAccessArea, dashboardPath } from "@/lib/account";

describe("quyền dashboard theo vai trò", () => {
  it("người dùng không vào được khu vực bác sĩ hoặc quản trị", () => {
    expect(canAccessArea(["user"], "doctor")).toBe(false);
    expect(canAccessArea(["user"], "admin")).toBe(false);
    expect(canAccessArea(["user"], "user")).toBe(true);
  });

  it("bác sĩ được chuyển tới dashboard bác sĩ", () => {
    expect(canAccessArea(["doctor"], "doctor")).toBe(true);
    expect(canAccessArea(["doctor"], "admin")).toBe(false);
    expect(dashboardPath(["doctor"])).toBe("/doctor");
  });

  it("quản trị viên được chuyển tới dashboard quản trị", () => {
    expect(canAccessArea(["admin"], "admin")).toBe(true);
    expect(dashboardPath(["admin"])).toBe("/admin");
  });

  it("tài khoản chưa có vai trò dùng dashboard người dùng", () => {
    expect(dashboardPath([])).toBe("/dashboard");
  });
});
