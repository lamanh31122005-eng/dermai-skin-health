import { AI_PUBLIC_ERROR_PREFIX, base64FromDataUrl } from "./dermai-ai";
import { getServerEnv } from "./server-env.server";

const CLOUDFLARE_MODEL = "@cf/meta/llama-4-scout-17b-16e-instruct";
const DEFAULT_LOCAL_MODEL = "llama3.2-vision:11b";

export type DermAiMessage = { role: "user" | "assistant"; content: string };

export interface DermAiFewShotExample {
  image: string;
  label: string;
}

export interface DermAiRequest {
  instructions: string;
  messages: DermAiMessage[];
  image?: string;
  fewShotExamples?: DermAiFewShotExample[];
  json?: boolean;
  maxTokens: number;
}

type Provider = "cloudflare" | "ollama";

interface JsonResponse {
  success?: unknown;
  errors?: unknown;
}

function publicError(message: string): Error {
  return new Error(`${AI_PUBLIC_ERROR_PREFIX}${message}`);
}

function providerError(status: number, provider: Provider): Error {
  if (provider === "ollama") {
    if (status === 404)
      return publicError(
        "Mô hình AI cục bộ chưa được tải. Hãy mở Ollama và tải mô hình theo hướng dẫn.",
      );
    return publicError("Ollama không xử lý được yêu cầu. Vui lòng thử lại.");
  }
  if (status === 401 || status === 403)
    return publicError(
      "Cloudflare AI chưa cho phép yêu cầu này. Hãy kiểm tra kết nối và quyền truy cập.",
    );
  if (status === 402)
    return publicError("Cloudflare AI đã chạm giới hạn sử dụng hoặc yêu cầu gói có thanh toán.");
  if (status === 429)
    return publicError(
      "Cloudflare AI đang quá tải hoặc đã chạm giới hạn lượt. Vui lòng thử lại sau.",
    );
  if (status === 404) return publicError("Không tìm thấy mô hình Cloudflare AI đã cấu hình.");
  return publicError("Cloudflare AI chưa xử lý được yêu cầu. Vui lòng thử lại.");
}

function providerMessage(payload: unknown): string {
  if (payload === null || typeof payload !== "object") return "";
  const record = payload as Record<string, unknown>;
  const errors = record["errors"];
  if (!Array.isArray(errors)) return "";
  return errors
    .map((item) => {
      if (item === null || typeof item !== "object") return "";
      const message = (item as Record<string, unknown>)["message"];
      return typeof message === "string" ? message : "";
    })
    .filter(Boolean)
    .join("; ");
}

async function requestJson(url: string, init: RequestInit, provider: Provider): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, { ...init, redirect: "manual" });
  } catch (error) {
    console.error(`[DermAI] ${provider} request could not connect`, error);
    if (provider === "ollama") {
      throw publicError("Không kết nối được Ollama trên máy này. Hãy mở Ollama rồi thử lại.");
    }
    throw publicError("Không kết nối được Cloudflare AI. Vui lòng thử lại sau.");
  }

  const bodyText = await response.text();
  let payload: unknown;
  try {
    payload = JSON.parse(bodyText) as unknown;
  } catch {
    console.error(`[DermAI] ${provider} returned an unreadable response`, response.status);
    throw providerError(response.status, provider);
  }

  if (!response.ok) {
    console.error(`[DermAI] ${provider} request failed [${response.status}]: ${bodyText}`);
    throw providerError(response.status, provider);
  }

  if (provider === "cloudflare" && payload !== null && typeof payload === "object") {
    const result = payload as JsonResponse;
    if (result.success === false) {
      const details = providerMessage(payload);
      console.error(`[DermAI] Cloudflare AI returned an error: ${details || "unspecified"}`);
      throw providerError(500, provider);
    }
  }

  return payload;
}

function cloudflareMessages(task: DermAiRequest) {
  const conversation: Array<{ role: "system" | "user" | "assistant"; content: unknown }> = [
    { role: "system", content: task.instructions },
  ];
  task.fewShotExamples?.forEach((example) => {
    conversation.push({
      role: "user",
      content: [
        {
          type: "text",
          text: "Ảnh mẫu đã được reviewer là bác sĩ phê duyệt; nhãn tham khảo: " + example.label,
        },
        { type: "image_url", image_url: { url: example.image } },
      ],
    });
    conversation.push({
      role: "assistant",
      content: `Nhãn tham khảo của ảnh mẫu: ${example.label}.`,
    });
  });
  task.messages.forEach((message, index) => {
    const isImageMessage =
      Boolean(task.image) && index === task.messages.length - 1 && message.role === "user";
    conversation.push({
      role: message.role,
      content: isImageMessage
        ? [
            { type: "text", text: message.content },
            { type: "image_url", image_url: { url: task.image } },
          ]
        : message.content,
    });
  });
  return conversation;
}

async function callCloudflare(task: DermAiRequest): Promise<unknown> {
  const accountId = getServerEnv("CLOUDFLARE_ACCOUNT_ID");
  const cloudflareKey = getServerEnv("CLOUDFLARE_API_KEY");
  const lovableKey = getServerEnv("LOVABLE_API_KEY");
  if (!accountId || !cloudflareKey || !lovableKey) {
    throw publicError("Kết nối Cloudflare Workers AI chưa được cấu hình cho ứng dụng.");
  }

  const gateway = (
    getServerEnv("CONNECTOR_GATEWAY_BASE_URL") ?? "https://connector-gateway.lovable.dev"
  ).replace(/\/$/, "");
  const url = `${gateway}/cloudflare/client/v4/accounts/${encodeURIComponent(accountId)}/ai/run/${CLOUDFLARE_MODEL}`;
  const payload = await requestJson(
    url,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${lovableKey}`,
        "X-Connection-Api-Key": cloudflareKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messages: cloudflareMessages(task),
        max_tokens: task.maxTokens,
        temperature: 0.2,
      }),
    },
    "cloudflare",
  );
  return payload;
}

async function callOllama(task: DermAiRequest): Promise<unknown> {
  const baseUrl = (getServerEnv("OLLAMA_BASE_URL") ?? "http://127.0.0.1:11434").replace(/\/$/, "");
  const model = getServerEnv("OLLAMA_MODEL") ?? DEFAULT_LOCAL_MODEL;
  const messages = [
    { role: "system", content: task.instructions },
    ...(task.fewShotExamples ?? []).flatMap((example) => [
      {
        role: "user" as const,
        content: "Ảnh mẫu đã được reviewer là bác sĩ phê duyệt; nhãn tham khảo: " + example.label,
        images: [base64FromDataUrl(example.image)],
      },
      {
        role: "assistant" as const,
        content: `Nhãn tham khảo của ảnh mẫu: ${example.label}.`,
      },
    ]),
    ...task.messages.map((message, index) => {
      const isImageMessage =
        Boolean(task.image) && index === task.messages.length - 1 && message.role === "user";
      const content = isImageMessage && task.image ? base64FromDataUrl(task.image) : undefined;
      return {
        role: message.role,
        content: message.content,
        ...(content ? { images: [content] } : {}),
      };
    }),
  ];

  return requestJson(
    `${baseUrl}/api/chat`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        messages,
        stream: false,
        ...(task.json ? { format: "json" } : {}),
        options: { num_predict: task.maxTokens, temperature: 0.2 },
      }),
    },
    "ollama",
  );
}

export async function callDermAi(task: DermAiRequest): Promise<unknown> {
  const configuredProvider = getServerEnv("DERMAI_AI_PROVIDER");
  const provider: Provider =
    configuredProvider === "cloudflare" ||
    (!configuredProvider && getServerEnv("CLOUDFLARE_API_KEY"))
      ? "cloudflare"
      : "ollama";

  if (provider === "cloudflare") return callCloudflare(task);
  return callOllama(task);
}
