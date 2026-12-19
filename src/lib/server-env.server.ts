import { getRequest } from "@tanstack/react-start/server";

type CloudflareRequest = Request & {
  runtime?: {
    cloudflare?: {
      env?: Record<string, unknown>;
    };
  };
};

export function resolveServerEnv(
  name: string,
  request: Request | undefined,
  processEnv: Record<string, string | undefined> = process.env,
) {
  const processValue = processEnv[name];
  if (processValue) return processValue;

  const binding = (request as CloudflareRequest | undefined)?.runtime?.cloudflare?.env?.[name];
  return typeof binding === "string" && binding.length > 0 ? binding : undefined;
}

export function getServerEnv(name: string) {
  const processValue = process.env[name];
  if (processValue) return processValue;
  try {
    return resolveServerEnv(name, getRequest(), process.env);
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.includes("No StartEvent found in AsyncLocalStorage")
    ) {
      return undefined;
    }
    throw error;
  }
}

export function getSupabaseServerConfig() {
  const url = getServerEnv("SUPABASE_URL") ?? import.meta.env["VITE_SUPABASE_URL"];
  const publishableKey =
    getServerEnv("SUPABASE_PUBLISHABLE_KEY") ?? import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"];
  if (!url || !publishableKey) {
    throw new Error("Supabase server configuration is missing its URL or publishable key.");
  }
  return { url, publishableKey };
}
