import { createClientForRequest } from "@/lib/supabase/server";
import {
  resolveWordbook,
  wordbookErrorResponse,
} from "@/lib/wordbooks/resolve";
import { NextResponse } from "next/server";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const supabase = await createClientForRequest(request);
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return new NextResponse("Unauthorized", { status: 401 });

  const { id } = await params;
  const body = await request.json().catch(() => ({}));
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  if (!name) return new NextResponse("name is required", { status: 400 });

  try {
    await resolveWordbook(supabase, user.id, id);
    const { data, error } = await supabase
      .from("wordbooks")
      .update({ name, updated_at: new Date().toISOString() })
      .eq("id", id)
      .eq("user_id", user.id)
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
    return NextResponse.json(data);
  } catch (error: unknown) {
    return wordbookErrorResponse(error) ?? new NextResponse("Database error", { status: 500 });
  }
}
