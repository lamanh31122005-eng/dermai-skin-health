export const FEW_SHOT_LABELS = [
  "Nấm da — hắc lào (Tinea corporis)",
  "Nấm da — nấm bẹn (Tinea cruris)",
  "Nấm da — nấm chân (Tinea pedis)",
  "Nấm da đầu (Tinea capitis)",
  "Nấm móng (Onychomycosis)",
  "Lang ben (Tinea versicolor)",
  "Hăm kẽ do Candida (Candidiasis intertrigo)",
  "Vảy nến mảng",
  "Vảy nến giọt",
  "Vảy nến da đầu",
  "Vảy nến móng",
  "Vảy nến mủ",
  "Vảy nến đảo ngược",
  "Vảy nến đỏ da toàn thân",
  "Zona thần kinh (Herpes zoster)",
] as const;

export type FewShotLabel = (typeof FEW_SHOT_LABELS)[number];
export const FEW_SHOT_OTHER_LABEL = "Khác";

export function resolveFewShotLabel(label: string, customLabel?: string): string | null {
  if (FEW_SHOT_LABELS.some((fewShotLabel) => fewShotLabel === label)) {
    return label;
  }
  if (label !== FEW_SHOT_OTHER_LABEL) return null;

  const trimmed = customLabel?.trim();
  if (!trimmed || trimmed.length < 2 || trimmed.length > 160) return null;
  return trimmed;
}
