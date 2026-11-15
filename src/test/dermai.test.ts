import { describe, it, expect } from "vitest";
import { MAX_QUOTA, remainingQuota } from "@/lib/dermai";

describe("giới hạn lượt hỏi", () => {
  it("mỗi tài khoản có tối đa 15 lượt", () => expect(MAX_QUOTA).toBe(15));
  it("đã dùng 3 lượt thì còn 12", () => expect(remainingQuota(3)).toBe(12));
  it("dùng hết thì còn 0, không âm", () => expect(remainingQuota(16)).toBe(0));
});
