import { clampConfidence, type AnalysisResult, type Risk } from "./dermai";

export const AI_PUBLIC_ERROR_PREFIX = "DERMAI_AI_PUBLIC:";

type UnknownRecord = Record<string, unknown>;

function asRecord(value: unknown): UnknownRecord | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as UnknownRecord)
    : undefined;
}

function messageContent(value: unknown): string | undefined {
  const message = asRecord(value);
  const content = message?.["content"];
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return undefined;
  return content
    .map((part) => asRecord(part)?.["text"])
    .filter((part): part is string => typeof part === "string")
    .join("");
}

function firstChoiceContent(value: unknown): string | undefined {
  if (!Array.isArray(value)) return undefined;
  const first = value[0];
  if (!first) return undefined;
  return messageContent(asRecord(first)?.["message"]);
}

export function extractAiText(payload: unknown): string {
  const root = asRecord(payload);
  if (!root) throw new Error("Phản hồi AI không đúng định dạng.");

  const result = asRecord(root["result"]);
  const candidates = [
    root["response"],
    root["output_text"],
    messageContent(root["message"]),
    firstChoiceContent(root["choices"]),
    result?.["response"],
    result?.["output_text"],
    firstChoiceContent(result?.["choices"]),
  ];
  const text = candidates.find(
    (candidate): candidate is string =>
      typeof candidate === "string" && candidate.trim().length > 0,
  );
  if (!text) throw new Error("AI không trả về nội dung. Vui lòng thử lại.");
  return text.trim();
}

function requireString(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`Kết quả AI thiếu trường ${field}.`);
  }
  return value.trim();
}

function requireStringArray(value: unknown, field: string): string[] {
  if (!Array.isArray(value) || !value.every((item) => typeof item === "string")) {
    throw new Error(`Kết quả AI có trường ${field} không hợp lệ.`);
  }
  return value.map((item) => item.trim()).filter(Boolean);
}

function requireConfidence(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`Kết quả AI có trường ${field} không hợp lệ.`);
  }
  return clampConfidence(value);
}

export function parseAnalysisResult(text: string): AnalysisResult {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start)
    throw new Error("AI không trả về kết quả có cấu trúc. Vui lòng thử lại.");

  let value: unknown;
  try {
    value = JSON.parse(text.slice(start, end + 1));
  } catch {
    throw new Error("Không đọc được kết quả AI. Vui lòng thử lại.");
  }

  const result = asRecord(value);
  if (!result || typeof result["is_skin_image"] !== "boolean") {
    throw new Error("Kết quả AI không hợp lệ. Vui lòng thử lại.");
  }

  const top = asRecord(result["top"]);
  if (!top) throw new Error("Kết quả AI thiếu nhóm sàng lọc.");

  const rawDifferentials = result["differentials"];
  if (!Array.isArray(rawDifferentials)) throw new Error("Kết quả AI thiếu nhóm cần cân nhắc.");
  const differentials = rawDifferentials.map((item) => {
    const differential = asRecord(item);
    if (!differential) throw new Error("Nhóm cần cân nhắc không hợp lệ.");
    return {
      name: requireString(differential["name"], "differentials.name"),
      confidence: requireConfidence(differential["confidence"], "differentials.confidence"),
    };
  });

  const riskValue = result["risk"];
  if (riskValue !== "low" && riskValue !== "medium" && riskValue !== "high") {
    throw new Error("Kết quả AI có mức ưu tiên không hợp lệ.");
  }

  return {
    clinicalComparisonStatus: "pending",
    is_skin_image: result["is_skin_image"],
    image_quality: requireString(result["image_quality"], "image_quality"),
    top: {
      name: requireString(top["name"], "top.name"),
      confidence: requireConfidence(top["confidence"], "top.confidence"),
    },
    differentials,
    risk: riskValue as Risk,
    description: requireString(result["description"], "description"),
    symptoms: requireStringArray(result["symptoms"], "symptoms"),
    suggestions: requireStringArray(result["suggestions"], "suggestions"),
  };
}

export function base64FromDataUrl(value: string): string {
  const comma = value.indexOf(",");
  if (comma < 0 || !value.startsWith("data:image/")) {
    throw new Error("Ảnh không đúng định dạng.");
  }
  return value.slice(comma + 1);
}
