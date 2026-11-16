export const MAX_QUOTA = 15;

export const DISEASE_GROUPS = [
  "Viêm da cơ địa (Chàm)",
  "Nấm da",
  "Vảy nến",
  "Mụn trứng cá",
  "Dày sừng tiết bã",
  "Ung thư biểu mô tế bào đáy",
  "Ung thư hắc tố (Melanoma)",
  "Nốt ruồi lành tính",
  "Mề đay",
  "Da bình thường",
] as const;

export type Risk = "low" | "medium" | "high";

export interface AnalysisResult {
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

/** Tiền xử lý: cắt vuông vùng trung tâm (khung hướng dẫn) và chuẩn hóa về 512x512 JPEG, làm mượt nhẹ để giảm nhiễu. */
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
  ctx.filter = "blur(0.4px) contrast(1.04)";
  ctx.drawImage(source, sx, sy, side, side, 0, 0, size, size);
  return canvas.toDataURL("image/jpeg", 0.9);
}
