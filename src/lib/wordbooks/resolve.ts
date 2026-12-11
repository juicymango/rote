import type { SupabaseClient } from "@supabase/supabase-js";

export interface Wordbook {
  id: string;
  user_id: string;
  name: string;
  created_at?: string;
  updated_at?: string;
}

export interface ResolvedWordbook extends Wordbook {
  isDefault: boolean;
}

export class WordbookError extends Error {
  constructor(
    message: string,
    public readonly status: 404 | 500
  ) {
    super(message);
    this.name = "WordbookError";
  }
}

type DatabaseClient = SupabaseClient;

function readWordbookId(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed || undefined;
}

async function getDefaultWordbookId(
  supabase: DatabaseClient,
  userId: string
): Promise<string> {
  const { data: preference, error } = await supabase
    .from("user_preferences")
    .select("default_wordbook_id")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) throw new WordbookError(error.message, 500);
  if (preference?.default_wordbook_id) return preference.default_wordbook_id;

  const { data, error: ensureError } = await supabase.rpc(
    "ensure_default_wordbook"
  );
  if (ensureError || typeof data !== "string") {
    throw new WordbookError(
      ensureError?.message ?? "Default wordbook could not be initialized",
      500
    );
  }
  return data;
}

export async function resolveWordbook(
  supabase: DatabaseClient,
  userId: string,
  requestedWordbookId?: unknown
): Promise<ResolvedWordbook> {
  const defaultWordbookId = await getDefaultWordbookId(supabase, userId);
  const requestedId = readWordbookId(requestedWordbookId);
  const wordbookId = requestedId ?? defaultWordbookId;

  const { data, error } = await supabase
    .from("wordbooks")
    .select("id, user_id, name, created_at, updated_at")
    .eq("id", wordbookId)
    .eq("user_id", userId)
    .maybeSingle();

  if (error) throw new WordbookError(error.message, 500);
  if (!data) throw new WordbookError("Wordbook not found", 404);

  return {
    ...data,
    isDefault: data.id === defaultWordbookId,
  };
}

export function wordbookErrorResponse(error: unknown): Response | null {
  if (!(error instanceof WordbookError)) return null;
  return new Response(error.message, { status: error.status });
}
