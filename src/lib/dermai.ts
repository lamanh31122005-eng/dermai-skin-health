import { FEW_SHOT_LABELS } from "./few-shot";

export const MAX_QUOTA = 15;

export const DISEASE_GROUPS = [
  "Viêm da cơ địa (Chàm)",
  ...FEW_SHOT_LABELS,
  "Mụn trứng cá",
  "Dày sừng tiết bã",
  "Ung thư biểu mô tế bào đáy",
  "Ung thư hắc tố (Melanoma)",
  "Nốt ruồi lành tính",
  "Mề đay",
  "Da bình thường",
] as const;

export type Risk = "low" | "medium" | "high";
export type ClinicalComparisonStatus = "pending" | "reference_available";

export interface AnalysisResult {
  clinicalComparisonStatus: ClinicalComparisonStatus;
  is_skin_image: boolean;
  image_quality: string;
  top: { name: string; confidence: number };
  differentials: { name: string; confidence: number }[];
  risk: Risk;
  description: string;
  symptoms: string[];
  suggestions: string[];
}

export const RISK_INFO: Record<Risk, { label: string; hint: string }> = {
  low: { label: "Thấp", hint: "Dấu hiệu thông thường, có thể chăm sóc tại nhà." },
  medium: { label: "Trung bình", hint: "Cần theo dõi thêm, nên gặp bác sĩ nếu không thuyên giảm." },
  high: { label: "Cần thăm khám chuyên khoa ngay", hint: "Nguy cơ cao — hãy đặt lịch khám da liễu càng sớm càng tốt." },
};

export function remainingQuota(used: number, max = MAX_QUOTA) {
  return Math.max(0, max - used);
}

export function clampConfidence(n: number) {
  if (!Number.isFinite(n)) return 0;
  return Math.round(Math.min(100, Math.max(0, n)));
}

/** Tiền xử lý: cắt vuông vùng trung tâm, chuẩn hóa 512x512, rồi khử nhiễu, cân bằng sáng và làm nét. */
export function preprocessImage(source: CanvasImageSource, w: number, h: number, size = 512): string {
  const side = Math.min(w, h) * 0.8;
  const sx = (w - side) / 2;
  const sy = (h - side) / 2;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Không thể xử lý ảnh trên trình duyệt này. Vui lòng thử trình duyệt khác.");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, sx, sy, side, side, 0, 0, size, size);
  if (typeof ctx.getImageData === "function") {
    const image = ctx.getImageData(0, 0, size, size);
    enhancePixels(image.data, size, size);
    ctx.putImageData(image, 0, 0);
  }
  return canvas.toDataURL("image/jpeg", 0.9);
}

const luma = (d: Uint8ClampedArray, i: number) => 0.299 * d[i]! + 0.587 * d[i + 1]! + 0.114 * d[i + 2]!;

/** Khử nhiễu (median 3x3), cân bằng sáng/tương phản tự động và khử mờ (unsharp mask). Sửa trực tiếp mảng RGBA. */
export function enhancePixels(data: Uint8ClampedArray, w: number, h: number) {
  // 1. Khử nhiễu: median 3x3 từng kênh màu
  const src = new Uint8ClampedArray(data);
  const win = new Array<number>(9);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const o = (y * w + x) * 4;
    for (let c = 0; c < 3; c++) {
      let k = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) win[k++] = src[((y + dy) * w + x + dx) * 4 + c]!;
      win.sort((a, b) => a - b);
      data[o + c] = win[4]!;
    }
  }
  // 2. Cân bằng sáng: kéo giãn histogram 1%-99% và gamma theo độ sáng trung bình
  const hist = new Uint32Array(256);
  let sum = 0;
  const n = w * h;
  for (let i = 0; i < data.length; i += 4) { const l = Math.round(luma(data, i)); hist[l]!++; sum += l; }
  let lo = 0, hi = 255, acc = 0;
  for (let v = 0; v < 256; v++) { acc += hist[v]!; if (acc >= n * 0.01) { lo = v; break; } }
  acc = 0;
  for (let v = 255; v >= 0; v--) { acc += hist[v]!; if (acc >= n * 0.01) { hi = v; break; } }
  if (hi - lo < 20) { lo = 0; hi = 255; }
  const mean = Math.min(0.95, Math.max(0.05, (sum / n - lo) / (hi - lo)));
  const gamma = Math.min(1.6, Math.max(0.6, Math.log(0.5) / Math.log(mean)));
  const lut = new Uint8ClampedArray(256);
  for (let v = 0; v < 256; v++) lut[v] = 255 * Math.pow(Math.min(1, Math.max(0, (v - lo) / (hi - lo))), gamma);
  for (let i = 0; i < data.length; i += 4) for (let c = 0; c < 3; c++) data[i + c] = lut[data[i + c]!]!;
  // 3. Khử mờ: unsharp mask với blur hộp 3x3, hệ số 0.6
  const base = new Uint8ClampedArray(data);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const o = (y * w + x) * 4;
    for (let c = 0; c < 3; c++) {
      let b = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) b += base[((y + dy) * w + x + dx) * 4 + c]!;
      data[o + c] = base[o + c]! + 0.6 * (base[o + c]! - b / 9);
    }
  }
  return data;
}
