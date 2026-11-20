import { describe, it, expect, vi } from "vitest";
import { MAX_QUOTA, remainingQuota, preprocessImage, enhancePixels } from "@/lib/dermai";

describe("giới hạn lượt hỏi", () => {
  it("mỗi tài khoản có tối đa 15 lượt", () => expect(MAX_QUOTA).toBe(15));
  it("đã dùng 3 lượt thì còn 12", () => expect(remainingQuota(3)).toBe(12));
  it("dùng hết thì còn 0, không âm", () => expect(remainingQuota(16)).toBe(0));
});

describe("chuẩn hóa ảnh", () => {
  it("cắt vùng trung tâm và xuất ảnh JPEG 512×512", () => {
    const drawImage = vi.fn();
    const context = { imageSmoothingQuality: "low", filter: "none", drawImage };
    const spy = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as unknown as CanvasRenderingContext2D);
    const exportImage = vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/jpeg;base64,test");
    try {
      const source = document.createElement("img");
      expect(preprocessImage(source, 1000, 800)).toBe("data:image/jpeg;base64,test");
      expect(drawImage).toHaveBeenCalledWith(source, 180, 80, 640, 640, 0, 0, 512, 512);
      expect(exportImage).toHaveBeenCalledWith("image/jpeg", 0.9);
    } finally { spy.mockRestore(); exportImage.mockRestore(); }
  });

  it("báo lỗi khi trình duyệt không thể xử lý ảnh", () => {
    const spy = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    try {
      expect(() => preprocessImage(document.createElement("img"), 100, 100)).toThrow("Không thể xử lý ảnh");
    } finally { spy.mockRestore(); }
  });
});

describe("tăng cường ảnh", () => {
  const img = (w: number, h: number, f: (x: number, y: number) => number) => {
    const d = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; d[i] = d[i + 1] = d[i + 2] = f(x, y); d[i + 3] = 255; }
    return d;
  };
  it("khử điểm nhiễu đơn lẻ", () => {
    const d = img(5, 5, (x, y) => (x === 2 && y === 2 ? 255 : 100));
    enhancePixels(d, 5, 5);
    expect(d[(2 * 5 + 2) * 4]).toBeLessThan(200);
  });
  it("làm sáng ảnh tối", () => {
    const d = img(8, 8, (x) => 20 + x * 5);
    const before = d.reduce((s, v, i) => (i % 4 === 0 ? s + v : s), 0);
    enhancePixels(d, 8, 8);
    const after = d.reduce((s, v, i) => (i % 4 === 0 ? s + v : s), 0);
    expect(after).toBeGreaterThan(before);
  });
});
