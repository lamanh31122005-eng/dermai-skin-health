import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { getServerEnv } from "./server-env.server";

export const FEW_SHOT_BUCKET = "few-shot-private";

export type FewShotExampleRow = {
  id: string;
  storage_path: string;
  content_type: "image/jpeg" | "image/png";
  label: string;
  source: string;
  license: string;
  uploaded_by: string;
  status: "pending" | "approved" | "rejected";
  reviewed_by: string | null;
  reviewed_at: string | null;
  rejection_reason: string | null;
  created_at: string;
  updated_at: string;
};

type FewShotReviewerRow = {
  user_id: string;
  granted_by: string | null;
  created_at: string;
};

type FewShotTable<Row, Insert, Update> = {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: [];
};

type FewShotDatabase = Omit<Database, "public"> & {
  public: Omit<Database["public"], "Tables"> & {
    Tables: Database["public"]["Tables"] & {
      few_shot_examples: FewShotTable<
        FewShotExampleRow,
        Omit<
          FewShotExampleRow,
          | "id"
          | "created_at"
          | "updated_at"
          | "status"
          | "reviewed_by"
          | "reviewed_at"
          | "rejection_reason"
        > & {
          id?: string;
          status?: FewShotExampleRow["status"];
          reviewed_by?: string | null;
          reviewed_at?: string | null;
          rejection_reason?: string | null;
          created_at?: string;
          updated_at?: string;
        },
        Partial<FewShotExampleRow>
      >;
      few_shot_reviewers: FewShotTable<
        FewShotReviewerRow,
        Omit<FewShotReviewerRow, "created_at"> & { created_at?: string },
        Partial<FewShotReviewerRow>
      >;
    };
  };
};

export function getFewShotAdminClient() {
  const url = getServerEnv("SUPABASE_URL") ?? import.meta.env["VITE_SUPABASE_URL"];
  const serviceKey = getServerEnv("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) {
    throw new Error("Supabase server credentials are required for few-shot storage.");
  }
  return createClient<FewShotDatabase>(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function base64FromBytes(bytes: Uint8Array) {
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

export async function downloadFewShotImage(storagePath: string, contentType: string) {
  const { data: file, error } = await getFewShotAdminClient()
    .storage.from(FEW_SHOT_BUCKET)
    .download(storagePath);
  if (error) throw new Error("Không thể đọc ảnh mẫu riêng tư.");
  const encoded = base64FromBytes(new Uint8Array(await file.arrayBuffer()));
  return `data:${contentType};base64,${encoded}`;
}

export async function loadApprovedFewShotExamples() {
  const admin = getFewShotAdminClient();
  const { data: examples, error } = await admin
    .from("few_shot_examples")
    .select("storage_path, content_type, label, reviewed_at")
    .eq("status", "approved")
    .order("reviewed_at", { ascending: false })
    .limit(3);
  if (error) throw new Error("Không thể tải ảnh mẫu đã duyệt.");

  return Promise.all(
    examples.map(async (example) => ({
      image: await downloadFewShotImage(example.storage_path, example.content_type),
      label: example.label,
    })),
  );
}
