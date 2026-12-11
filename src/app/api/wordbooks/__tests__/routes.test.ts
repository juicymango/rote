/**
 * @jest-environment node
 */

jest.mock("@/lib/supabase/server", () => ({
  createClientForRequest: jest.fn(),
}));

jest.mock("@/lib/wordbooks/resolve", () => ({
  resolveWordbook: jest.fn(),
  wordbookErrorResponse: jest.fn().mockReturnValue(null),
}));

import { GET, POST } from "../route";
import { PATCH as PATCH_DEFAULT } from "../default/route";
import { PATCH as PATCH_WORD_BOOK } from "../[id]/route";
import { createClientForRequest } from "@/lib/supabase/server";
import { resolveWordbook } from "@/lib/wordbooks/resolve";

const mockCreateClientForRequest = jest.mocked(createClientForRequest);
const mockResolveWordbook = jest.mocked(resolveWordbook);

const user = { id: "user-1", email: "test@example.com" };
const defaultWordbook = {
  id: "wordbook-1",
  user_id: user.id,
  name: "Default",
  isDefault: true,
};

function makeQuery<T>(result: T) {
  const query = Object.assign(Promise.resolve(result), {
    eq: jest.fn(),
    order: jest.fn(),
  });
  query.eq.mockReturnValue(query);
  query.order.mockReturnValue(query);
  return query;
}

function makeAuth() {
  return {
    getUser: jest.fn().mockResolvedValue({ data: { user } }),
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockResolveWordbook.mockResolvedValue(defaultWordbook);
});

describe("wordbook routes", () => {
  it("lists the user's wordbooks with counts and default marker", async () => {
    const wordbooks = [
      { ...defaultWordbook, created_at: "2026-01-01", updated_at: "2026-01-01" },
      { id: "wordbook-2", user_id: user.id, name: "N2", created_at: "2026-01-02", updated_at: "2026-01-02" },
    ];
    const wordbookQuery = makeQuery({ data: wordbooks, error: null });
    const from = jest.fn((table: string) => {
      if (table === "wordbooks") {
        return { select: jest.fn().mockReturnValue(wordbookQuery) };
      }
      return {
        select: jest.fn().mockReturnValue(makeQuery({ count: 3, error: null })),
      };
    });
    mockCreateClientForRequest.mockResolvedValue({ auth: makeAuth(), from } as never);

    const response = await GET(new Request("http://localhost/api/wordbooks"));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual([
      { ...wordbooks[0], item_count: 3, is_default: true },
      { ...wordbooks[1], item_count: 3, is_default: false },
    ]);
  });

  it("creates a wordbook", async () => {
    const created = {
      id: "wordbook-2",
      user_id: user.id,
      name: "N2",
      created_at: "2026-01-02",
      updated_at: "2026-01-02",
    };
    const single = jest.fn().mockResolvedValue({ data: created, error: null });
    const insert = jest.fn().mockReturnValue({
      select: jest.fn().mockReturnValue({ single }),
    });
    mockCreateClientForRequest.mockResolvedValue({
      auth: makeAuth(),
      from: jest.fn().mockReturnValue({ insert }),
    } as never);

    const response = await POST(
      new Request("http://localhost/api/wordbooks", {
        method: "POST",
        body: JSON.stringify({ name: "  N2  " }),
      })
    );

    expect(response.status).toBe(201);
    expect(insert).toHaveBeenCalledWith({ user_id: user.id, name: "N2" });
    expect(await response.json()).toEqual({
      ...created,
      is_default: false,
      item_count: 0,
    });
  });

  it("returns conflict for a duplicate wordbook name", async () => {
    const single = jest.fn().mockResolvedValue({
      data: null,
      error: { code: "23505", message: "duplicate key" },
    });
    mockCreateClientForRequest.mockResolvedValue({
      auth: makeAuth(),
      from: jest.fn().mockReturnValue({
        insert: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({ single }),
        }),
      }),
    } as never);

    const response = await POST(
      new Request("http://localhost/api/wordbooks", {
        method: "POST",
        body: JSON.stringify({ name: "Default" }),
      })
    );

    expect(response.status).toBe(409);
  });

  it("changes the default wordbook", async () => {
    const update = jest.fn().mockReturnValue(
      makeQuery({ error: null })
    );
    mockResolveWordbook.mockResolvedValue({
      id: "wordbook-2",
      user_id: user.id,
      name: "N2",
      isDefault: false,
    });
    mockCreateClientForRequest.mockResolvedValue({
      auth: makeAuth(),
      from: jest.fn().mockReturnValue({ update }),
    } as never);

    const response = await PATCH_DEFAULT(
      new Request("http://localhost/api/wordbooks/default", {
        method: "PATCH",
        body: JSON.stringify({ wordbook_id: "wordbook-2" }),
      })
    );

    expect(response.status).toBe(200);
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ default_wordbook_id: "wordbook-2" })
    );
    expect(await response.json()).toEqual(
      expect.objectContaining({ id: "wordbook-2", is_default: true })
    );
  });

  it("renames a wordbook", async () => {
    const updated = {
      id: "wordbook-1",
      user_id: user.id,
      name: "N2 Updated",
      created_at: "2026-01-01",
      updated_at: "2026-01-03",
    };
    const single = jest.fn().mockResolvedValue({ data: updated, error: null });
    const select = jest.fn().mockReturnValue({ single });
    const eqUser = jest.fn().mockReturnValue({ select });
    const eqId = jest.fn().mockReturnValue({ eq: eqUser });
    const update = jest.fn().mockReturnValue({ eq: eqId });
    mockCreateClientForRequest.mockResolvedValue({
      auth: makeAuth(),
      from: jest.fn().mockReturnValue({ update }),
    } as never);

    const response = await PATCH_WORD_BOOK(
      new Request("http://localhost/api/wordbooks/wordbook-1", {
        method: "PATCH",
        body: JSON.stringify({ name: " N2 Updated " }),
      }),
      { params: Promise.resolve({ id: "wordbook-1" }) }
    );

    expect(response.status).toBe(200);
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ name: "N2 Updated" })
    );
    expect(await response.json()).toEqual(updated);
  });
});
