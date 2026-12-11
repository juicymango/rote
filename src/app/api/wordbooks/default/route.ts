import { createClientForRequest } from "@/lib/supabase/server";
import {
  resolveWordbook,
  wordbookErrorResponse,
} from "@/lib/wordbooks/resolve";
import { NextResponse } from "next/server";

export async function PATCH(request: Request) {
  const supabase = await createClientForRequest(request);
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return new NextResponse("Unauthorized", { status: 401 });

  const body = await request.json().catch(() => ({}));
  try {
    const wordbook = await resolveWordbook(supabase, user.id, body?.wordbook_id);
    const { error } = await supabase
      .from("user_preferences")
      .update({
        default_wordbook_id: wordbook.id,
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", user.id);

    if (error) return new NextResponse(error.message, { status: 500 });
    return NextResponse.json({ ...wordbook, is_default: true });
  } catch (error: unknown) {
    return wordbookErrorResponse(error) ?? new NextResponse("Database error", { status: 500 });
  }
}
