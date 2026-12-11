"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import ItemRow from "@/components/items/ItemRow";

const PAGE_SIZE = 50;

interface Item {
  id: string;
  key: string;
  value: string;
  wordbook_id: string;
  created_at: string;
  next_review_at: string;
  interval_days: number;
  consecutive_correct: number;
}

interface Wordbook {
  id: string;
  name: string;
  is_default: boolean;
  item_count: number;
}

interface ItemsResponse {
  items: Item[];
  page: number;
  pageSize: number;
  total: number;
  hasNext: boolean;
}

export default function ItemsPage() {
  const router = useRouter();
  const [items, setItems] = useState<Item[] | null>(null);
  const [wordbooks, setWordbooks] = useState<Wordbook[] | null>(null);
  const [selectedWordbookId, setSelectedWordbookId] = useState("");
  const [wordbookName, setWordbookName] = useState("");
  const [renameName, setRenameName] = useState("");
  const [wordbookError, setWordbookError] = useState("");
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [hasNext, setHasNext] = useState(false);
  const [initialWordbookId] = useState(() => {
    if (typeof window === "undefined") return "";
    return new URLSearchParams(window.location.search).get("wordbook_id") ?? "";
  });

  const loadWordbooks = useCallback(
    async (preferredId?: string) => {
      const res = await fetch("/api/wordbooks");
      if (res.status === 401) {
        router.replace("/auth/login");
        return;
      }
      if (!res.ok) {
        setWordbooks([]);
        setWordbookError("Could not load wordbooks.");
        setLoading(false);
        return;
      }

      const data = (await res.json()) as Wordbook[];
      const defaultId = data.find((wordbook) => wordbook.is_default)?.id ?? data[0]?.id ?? "";
      const nextId =
        preferredId && data.some((wordbook) => wordbook.id === preferredId)
          ? preferredId
          : defaultId;
      setWordbooks(data);
      setWordbookError("");
      setSelectedWordbookId(nextId);
      setRenameName(data.find((wordbook) => wordbook.id === nextId)?.name ?? "");
      if (!nextId) {
        setItems([]);
        setTotal(0);
        setHasNext(false);
        setLoading(false);
      }
    },
    [router]
  );

  const fetchItems = useCallback(
    async (requestedPage: number, wordbookId = selectedWordbookId) => {
      if (!wordbookId) {
        setItems([]);
        setTotal(0);
        setHasNext(false);
        setLoading(false);
        return;
      }

      setLoading(true);
      const query = new URLSearchParams({
        wordbook_id: wordbookId,
        page: String(requestedPage),
        pageSize: String(PAGE_SIZE),
      });
      const res = await fetch(`/api/items?${query.toString()}`);
      if (res.status === 401) {
        router.replace("/auth/login");
        setLoading(false);
        return;
      }

      if (!res.ok) {
        setItems([]);
        setTotal(0);
        setHasNext(false);
        setLoading(false);
        return;
      }

      const data = (await res.json()) as ItemsResponse;
      setItems(data.items ?? []);
      setPage(data.page);
      setTotal(data.total);
      setHasNext(data.hasNext);
      setLoading(false);
    },
    [router, selectedWordbookId]
  );

  useEffect(() => {
    // The async request synchronizes this page with the server on mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadWordbooks(initialWordbookId || undefined);
  }, [initialWordbookId, loadWordbooks]);

  useEffect(() => {
    if (selectedWordbookId) {
      // The async request synchronizes the visible page with the selected book.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      void fetchItems(1, selectedWordbookId);
    }
  }, [fetchItems, selectedWordbookId]);

  const handleDeleted = useCallback(() => {
    const targetPage = items?.length === 1 && page > 1 ? page - 1 : page;
    void fetchItems(targetPage, selectedWordbookId);
  }, [fetchItems, items?.length, page, selectedWordbookId]);

  async function handleSetDefault() {
    setWordbookError("");
    const res = await fetch("/api/wordbooks/default", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ wordbook_id: selectedWordbookId }),
    });
    if (!res.ok) {
      setWordbookError((await res.text()) || "Could not change the default wordbook.");
      return;
    }
    await loadWordbooks(selectedWordbookId);
  }

  async function handleCreateWordbook(e: React.FormEvent) {
    e.preventDefault();
    const name = wordbookName.trim();
    if (!name) return;

    setWordbookError("");
    const res = await fetch("/api/wordbooks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    if (!res.ok) {
      setWordbookError((await res.text()) || "Could not create the wordbook.");
      return;
    }
    const created = (await res.json()) as Wordbook;
    setWordbookName("");
    await loadWordbooks(created.id);
  }

  async function handleRenameWordbook(e: React.FormEvent) {
    e.preventDefault();
    const name = renameName.trim();
    if (!selectedWordbookId || !name) return;

    setWordbookError("");
    const res = await fetch(`/api/wordbooks/${selectedWordbookId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    if (!res.ok) {
      setWordbookError((await res.text()) || "Could not rename the wordbook.");
      return;
    }
    await loadWordbooks(selectedWordbookId);
  }

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const selectedQuery = selectedWordbookId
    ? `?wordbook_id=${encodeURIComponent(selectedWordbookId)}`
    : "";
  const selectedWordbook = wordbooks?.find(
    (wordbook) => wordbook.id === selectedWordbookId
  );

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-2xl mx-auto px-4 py-8">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">My Items</h1>
            {selectedWordbook && (
              <p className="text-sm text-gray-500 mt-1">
                Wordbook: {selectedWordbook.name}
                {selectedWordbook.is_default ? " · default for sessions" : ""}
              </p>
            )}
          </div>
          <Link
            href="/session"
            className="px-4 py-2 bg-indigo-600 text-white rounded-md hover:bg-indigo-700 font-medium min-h-11 flex items-center"
          >
            Start Session
          </Link>
        </div>

        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4 mb-6 space-y-3">
          <div className="flex flex-col sm:flex-row gap-3 sm:items-end">
            <div className="flex-1">
              <label htmlFor="wordbook" className="block text-sm font-medium text-gray-700 mb-1">
                Wordbook
              </label>
              <select
                id="wordbook"
                value={selectedWordbookId}
                onChange={(event) => {
                  const nextId = event.target.value;
                  setSelectedWordbookId(nextId);
                  setRenameName(
                    wordbooks?.find((wordbook) => wordbook.id === nextId)?.name ?? ""
                  );
                }}
                disabled={!wordbooks || wordbooks.length === 0}
                className="w-full px-3 py-2 border border-gray-300 rounded-md bg-white"
              >
                {(wordbooks ?? []).map((wordbook) => (
                  <option key={wordbook.id} value={wordbook.id}>
                    {wordbook.name} ({wordbook.item_count}){wordbook.is_default ? " · default" : ""}
                  </option>
                ))}
              </select>
            </div>
            {selectedWordbook && !selectedWordbook.is_default && (
              <button
                type="button"
                onClick={() => void handleSetDefault()}
                className="px-3 py-2 border border-indigo-300 text-indigo-700 rounded-md hover:bg-indigo-50"
              >
                Set as default
              </button>
            )}
          </div>
          {selectedWordbook && (
            <form onSubmit={handleRenameWordbook} className="flex gap-2">
              <label htmlFor="rename-wordbook-name" className="sr-only">
                Rename selected wordbook
              </label>
              <input
                id="rename-wordbook-name"
                value={renameName}
                onChange={(event) => setRenameName(event.target.value)}
                className="flex-1 px-3 py-2 border border-gray-300 rounded-md"
              />
              <button
                type="submit"
                className="px-3 py-2 bg-white border border-gray-300 text-gray-700 rounded-md hover:bg-gray-50"
              >
                Rename
              </button>
            </form>
          )}
          <form onSubmit={handleCreateWordbook} className="flex gap-2">
            <label htmlFor="new-wordbook-name" className="sr-only">New wordbook name</label>
            <input
              id="new-wordbook-name"
              value={wordbookName}
              onChange={(event) => setWordbookName(event.target.value)}
              placeholder="New wordbook name"
              className="flex-1 px-3 py-2 border border-gray-300 rounded-md"
            />
            <button
              type="submit"
              className="px-3 py-2 bg-white border border-gray-300 text-gray-700 rounded-md hover:bg-gray-50"
            >
              Create
            </button>
          </form>
          {wordbookError && <p className="text-sm text-red-600" role="alert">{wordbookError}</p>}
        </div>

        <div className="flex gap-3 mb-6">
          <Link
            href={`/items/new${selectedQuery}`}
            className="px-4 py-2 bg-white border border-gray-300 text-gray-700 rounded-md hover:bg-gray-50 font-medium"
          >
            Add Item
          </Link>
          <Link
            href={`/items/bulk${selectedQuery}`}
            className="px-4 py-2 bg-white border border-gray-300 text-gray-700 rounded-md hover:bg-gray-50 font-medium"
          >
            Bulk Import
          </Link>
        </div>

        <div className="bg-white rounded-lg shadow-sm border border-gray-200">
          {loading || !wordbooks ? (
            <p className="p-8 text-center text-gray-400">Loading…</p>
          ) : !items || items.length === 0 ? (
            <p className="p-8 text-center text-gray-500">
              No items yet. {" "}
              <Link href={`/items/new${selectedQuery}`} className="text-indigo-600 hover:underline">
                Add your first item
              </Link>
              .
            </p>
          ) : (
            items.map((item) => (
              <ItemRow
                key={item.id}
                id={item.id}
                wordbookId={item.wordbook_id}
                itemKey={item.key}
                value={item.value}
                createdAt={item.created_at}
                nextReviewAt={item.next_review_at}
                intervalDays={item.interval_days}
                consecutiveCorrect={item.consecutive_correct}
                onDeleted={handleDeleted}
              />
            ))
          )}
        </div>

        {total > 0 && (
          <div className="flex items-center justify-between gap-4 mt-4">
            <p className="text-sm text-gray-500" aria-live="polite">
              Page {page} of {totalPages} · {total} items
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                className="px-3 py-2 border border-gray-300 rounded-md text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
                disabled={loading || page <= 1}
                onClick={() => void fetchItems(page - 1, selectedWordbookId)}
              >
                Previous
              </button>
              <button
                type="button"
                className="px-3 py-2 border border-gray-300 rounded-md text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
                disabled={loading || !hasNext}
                onClick={() => void fetchItems(page + 1, selectedWordbookId)}
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
