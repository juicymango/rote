import { createClientForRequest } from "@/lib/supabase/server";
import { NextResponse } from "next/server";
import { mergeValues } from "@/lib/items/mergeValues";
import {
  resolveWordbook,
  wordbookErrorResponse,
} from "@/lib/wordbooks/resolve";

export async function POST(request: Request) {
  const supabase = await createClientForRequest(request);
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return new NextResponse("Unauthorized", { status: 401 });

  const body = await request.json();
  const items: unknown[] = body?.items;

  if (!Array.isArray(items) || items.length === 0) {
    return new NextResponse("items array is required and must not be empty", {
      status: 400,
    });
  }

  const incoming: { key: string; value: string }[] = [];
  for (const item of items) {
    const key = (
      (item as Record<string, unknown>)?.key as string ?? ""
    ).trim();
    const value = (
      (item as Record<string, unknown>)?.value as string ?? ""
    ).trim();
    if (!key || !value) {
      return new NextResponse(
        "each item must have non-empty key and value",
        { status: 400 }
      );
    }
    incoming.push({ key, value });
  }

  let operationCount = 0;
  try {
    const wordbook = await resolveWordbook(supabase, user.id, body?.wordbook_id);

    // Fetch existing items for this wordbook only to detect duplicates.
    const { data: existingItems, error: fetchError } = await supabase
      .from("items")
      .select("id, key, value")
      .eq("user_id", user.id)
      .eq("wordbook_id", wordbook.id);

    if (fetchError) return new NextResponse(fetchError.message, { status: 500 });

    const existingMap = new Map<string, { id: string; value: string }>();
    for (const existing of existingItems ?? []) {
      existingMap.set(existing.key, { id: existing.id, value: existing.value });
    }

    const incomingByKey = new Map<string, string>();
    for (const item of incoming) {
      const previous = incomingByKey.get(item.key);
      incomingByKey.set(
        item.key,
        previous ? mergeValues(item.value, previous) : item.value
      );
    }

    const toInsert: { key: string; value: string; user_id: string; wordbook_id: string }[] = [];
    const toUpdate: { id: string; value: string }[] = [];

    for (const [key, value] of incomingByKey) {
      const found = existingMap.get(key);
      if (found) {
        toUpdate.push({ id: found.id, value: mergeValues(value, found.value) });
      } else {
        toInsert.push({
          key,
          value,
          user_id: user.id,
          wordbook_id: wordbook.id,
        });
      }
    }

    operationCount = toInsert.length + toUpdate.length;

    const ops: Promise<void>[] = [];

    if (toInsert.length > 0) {
      ops.push(
        Promise.resolve(
          supabase
            .from("items")
            .insert(toInsert, { count: "exact" })
        ).then(({ error }) => {
          if (error) throw error;
        })
      );
    }

    for (const upd of toUpdate) {
      ops.push(
        Promise.resolve(
          supabase
            .from("items")
            .update({ value: upd.value })
            .eq("id", upd.id)
            .eq("user_id", user.id)
            .eq("wordbook_id", wordbook.id)
        ).then(({ error }) => {
          if (error) throw error;
        })
      );
    }

    await Promise.all(ops);
  } catch (err: unknown) {
    const wordbookResponse = wordbookErrorResponse(err);
    if (wordbookResponse) return wordbookResponse;
    const msg = err instanceof Error ? err.message : "database error";
    return new NextResponse(msg, { status: 500 });
  }

  return NextResponse.json(
    { count: operationCount },
    { status: 201 }
  );
}
