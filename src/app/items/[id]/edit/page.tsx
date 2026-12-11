import { redirect, notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import EditItemForm from "@/components/items/EditItemForm";
import { resolveWordbook } from "@/lib/wordbooks/resolve";

export default async function EditItemPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ wordbook_id?: string }>;
}) {
  const { id } = await params;
  const { wordbook_id } = await searchParams;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/auth/login");
    return null;
  }

  let wordbook;
  try {
    wordbook = await resolveWordbook(supabase, user.id, wordbook_id);
  } catch {
    notFound();
  }

  const { data: item } = await supabase
    .from("items")
    .select("id, key, value, wordbook_id, next_review_at, interval_days, consecutive_correct")
    .eq("id", id)
    .eq("user_id", user.id)
    .eq("wordbook_id", wordbook.id)
    .single();

  if (!item) notFound();

  return <EditItemForm item={item} />;
}
