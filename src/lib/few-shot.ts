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
