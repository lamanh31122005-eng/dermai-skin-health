import { describe, expect, it } from "vitest";
import { resolveServerEnv } from "@/lib/server-env.server";

describe("đọc cấu hình runtime server", () => {
  it("ưu tiên Cloudflare Worker bindings khi không có biến process", () => {
    const request = Object.assign(new Request("https://dermai.example"), {
      runtime: { cloudflare: { env: { SUPABASE_URL: "https://db.example" } } },
    });

    expect(resolveServerEnv("SUPABASE_URL", request, {})).toBe("https://db.example");
  });

  it("ưu tiên biến process cho môi trường server thông thường", () => {
    const request = Object.assign(new Request("https://dermai.example"), {
      runtime: { cloudflare: { env: { SUPABASE_URL: "https://worker-db.example" } } },
    });

    expect(
      resolveServerEnv("SUPABASE_URL", request, { SUPABASE_URL: "https://process-db.example" }),
    ).toBe("https://process-db.example");
  });

  it("trả undefined khi cấu hình không tồn tại", () => {
    expect(resolveServerEnv("SUPABASE_SERVICE_ROLE_KEY", undefined, {})).toBeUndefined();
  });
});
