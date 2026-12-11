import { createClientForRequest } from "@/lib/supabase/server";
import { NextResponse } from "next/server";
import { mergeValues } from "@/lib/items/mergeValues";
import {
  resolveWordbook,
  wordbookErrorResponse,
} from "@/lib/wordbooks/resolve";

const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 100;

function parsePositiveInt(value: string | null, fallback: number) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export async function GET(request: Request) {
  const supabase = await createClientForRequest(request);
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return new NextResponse("Unauthorized", { status: 401 });

  const url = new URL(request.url);
  const hasPaginationParams =
    url.searchParams.has("page") || url.searchParams.has("pageSize");

  try {
    const wordbook = await resolveWordbook(
      supabase,
      user.id,
      url.searchParams.get("wordbook_id")
    );

    // Keep the array response for existing non-UI callers while the list page
    // opts into the paginated response below.
    if (!hasPaginationParams) {
      const { data, error } = await supabase
        .from("items")
        .select("*")
        .eq("user_id", user.id)
        .eq("wordbook_id", wordbook.id)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false });

      if (error) return new NextResponse(error.message, { status: 500 });
      return NextResponse.json(data);
    }

    const page = parsePositiveInt(url.searchParams.get("page"), 1);
    const pageSize = Math.min(
      parsePositiveInt(url.searchParams.get("pageSize"), DEFAULT_PAGE_SIZE),
      MAX_PAGE_SIZE
    );
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;

    const { data, error, count } = await supabase
      .from("items")
      .select(
        "id, key, value, wordbook_id, created_at, next_review_at, interval_days, consecutive_correct",
        { count: "exact" }
      )
      .eq("user_id", user.id)
      .eq("wordbook_id", wordbook.id)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(from, to);

    if (error) return new NextResponse(error.message, { status: 500 });

    const total = count ?? 0;
    return NextResponse.json({
      items: data ?? [],
      page,
      pageSize,
      total,
      hasNext: from + (data?.length ?? 0) < total,
    });
  } catch (error: unknown) {
    return wordbookErrorResponse(error) ?? new NextResponse("Database error", { status: 500 });
  }
}

export async function POST(request: Request) {
  const supabase = await createClientForRequest(request);
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return new NextResponse("Unauthorized", { status: 401 });

  const body = await request.json();
  const key = (body?.key ?? "").trim();
  const value = (body?.value ?? "").trim();

  if (!key || !value) {
    return new NextResponse("key and value are required", { status: 400 });
  }

  try {
    const wordbook = await resolveWordbook(supabase, user.id, body?.wordbook_id);

    // Check for an existing item with the same key in this wordbook only.
    const { data: existing } = await supabase
      .from("items")
      .select("id, value")
      .eq("user_id", user.id)
      .eq("wordbook_id", wordbook.id)
      .eq("key", key)
      .maybeSingle();

    if (existing) {
      // Merge: prepend new value before existing value
      const mergedValue = mergeValues(value, existing.value);
      const { data, error } = await supabase
        .from("items")
        .update({ value: mergedValue })
        .eq("id", existing.id)
        .eq("user_id", user.id)
        .eq("wordbook_id", wordbook.id)
        .select()
        .single();
      if (error) return new NextResponse(error.message, { status: 500 });
      return NextResponse.json(data, { status: 200 });
    }

    const { data, error } = await supabase
      .from("items")
      .insert({ key, value, user_id: user.id, wordbook_id: wordbook.id })
      .select()
      .single();

    if (error) return new NextResponse(error.message, { status: 500 });
    return NextResponse.json(data, { status: 201 });
  } catch (error: unknown) {
    return wordbookErrorResponse(error) ?? new NextResponse("Database error", { status: 500 });
  }
}
