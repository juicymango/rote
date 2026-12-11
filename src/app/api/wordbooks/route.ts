import { createClientForRequest } from "@/lib/supabase/server";
import {
  resolveWordbook,
  wordbookErrorResponse,
} from "@/lib/wordbooks/resolve";
import { NextResponse } from "next/server";

export async function GET(request: Request) {
  const supabase = await createClientForRequest(request);
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return new NextResponse("Unauthorized", { status: 401 });

  try {
    const defaultWordbook = await resolveWordbook(supabase, user.id);
    const { data: wordbooks, error } = await supabase
      .from("wordbooks")
      .select("id, user_id, name, created_at, updated_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: true });

    if (error) return new NextResponse(error.message, { status: 500 });

    const withCounts = await Promise.all(
      (wordbooks ?? []).map(async (wordbook) => {
        const { count, error: countError } = await supabase
          .from("items")
          .select("id", { count: "exact", head: true })
          .eq("user_id", user.id)
          .eq("wordbook_id", wordbook.id);

        if (countError) throw new Error(countError.message);
        return {
          ...wordbook,
          item_count: count ?? 0,
          is_default: wordbook.id === defaultWordbook.id,
        };
      })
    );

    return NextResponse.json(withCounts);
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

  const body = await request.json().catch(() => ({}));
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  if (!name) return new NextResponse("name is required", { status: 400 });

  try {
    await resolveWordbook(supabase, user.id);
    const { data, error } = await supabase
      .from("wordbooks")
      .insert({ user_id: user.id, name })
      .select("id, user_id, name, created_at, updated_at")
      .single();

    if (error) {
      if (error.code === "23505") {
        return new NextResponse("A wordbook with this name already exists", {
          status: 409,
        });
      }
      return new NextResponse(error.message, { status: 500 });
    }
    return NextResponse.json({ ...data, is_default: false, item_count: 0 }, { status: 201 });
  } catch (error: unknown) {
    return wordbookErrorResponse(error) ?? new NextResponse("Database error", { status: 500 });
  }
}
