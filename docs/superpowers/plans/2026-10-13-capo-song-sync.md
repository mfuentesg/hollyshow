# Capo Song Sync Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** HollyShow pre-loads and keeps in sync every song a user can see in their Capo library, through a new token-authenticated Capo export endpoint.

**Architecture:** Capo (`~/code/capo`, Next.js + Supabase) gets an `api-tokens` feature, a SECURITY DEFINER SQL export function and `GET /api/v1/songs`. HollyShow (`~/code/hollyshow`, Rust + Tauri) gets a pure Capo-to-`Song` mapper in `crates/songs`, an HTTP sync module in the desktop shell (`apps/desktop/src-tauri/src/capo.rs`, same layer as `bibles.rs`/`media.rs`), four IPC commands and a "Capo" settings tab.

**Tech Stack:** Capo: TypeScript, Next.js route handlers, Supabase SQL, Jest. HollyShow: Rust (`reqwest` rustls, `chrono`, `serde`), Tauri 2 IPC, React + Vitest.

**Spec:** `docs/superpowers/specs/2026-10-13-capo-song-sync-design.md`

## Deviations from the spec (found while reading the code)

- `proxy.ts` in Capo only matches `/`, `/login`, `/dashboard/*` and the invitation path, so `/api/v1/*` is not intercepted. No `proxy.ts` change is needed.
- Sync lives in the desktop shell (`apps/desktop/src-tauri/src/capo.rs`), not `crates/app`: `crates/app` has no HTTP client and network features (`bibles.rs`, `media.rs`) already live in the shell. Writes still go through `AppService::write_library_if`, so the locked-mode gate and `library_changed` are unchanged.
- Capo's song column is `lyrics` (ChordPro text) and visibility is `status`: `draft | published | archived`. HollyShow syncs `published` songs only; the endpoint returns `status` so the client decides.
- Rate limiting is dropped: tokens are revocable, results are paged and capped at 500, and Capo has no shared limiter to reuse.
- HollyShow stores the token in the settings table under a `capo.` key and adds that prefix to `is_volatile` so library exports never carry it. No keychain facility exists in the shell.
- The settings key prefix `capo.` is reserved in `is_reserved()` (`host.rs`), so the generic `get_setting`/`set_setting` commands cannot read the token or redirect the URL/cursor.
- Frontend TypeScript types for the Capo commands are hand-written in `apps/desktop/src/api/host.ts` rather than generated with ts-rs (spec 2.4), consistent with `SongImportResult`.
- The start-up sync only logs; there is no status line (spec 2.3). The "Última sincronización" time in settings is the only visible signal.
- Capo's SQL visibility rules (own + team songs, tag visibility, revoked tokens) are verified manually on a scratch Postgres, not by automated SQL tests (spec 1.4).
- Incremental syncs overlap by 5 minutes: `updated_since` is the stored `capo.last_sync` minus 5 minutes (an unparseable stored value triggers a full sync). Capo's `updated_at` is the transaction start, so a late commit could otherwise be missed. Upserts are idempotent and `updated_since` is inclusive; the cost is some songs re-saved and reported as updated. The stored `last_sync` stays the first page's `server_time`.

## Global Constraints

- Endpoint path: `GET /api/v1/songs`, `Authorization: Bearer <token>`; token format `capo_` + 32 random bytes base64url; only the SHA-256 hex of the token is stored.
- Page size default 200, max 500. Ordering `(updated_at, id)` ascending; keyset cursor.
- Unauthenticated, unknown and revoked tokens all return 401 with the same body `{"error":"unauthorized"}`.
- Capo wins on re-sync; archived/deleted Capo songs are never deleted locally.
- Local song id is `capo:<capo uuid>`; every synced song carries the tag `capo`.
- `last_sync` advances only after a fully successful run and is the first page's `server_time`.
- HollyShow remote/IPC rule: the token is never returned to the frontend and never exported.
- Capo rules: FBA (import only via `@/features/<name>`), `pnpm lint` has zero warnings, `pnpm i18n:validate` passes. HollyShow rules: `cargo clippy` clean (workspace lints), UI strings in the existing i18n files, new IPC commands declared in `build.rs`, `capabilities/default.json` and `lib.rs` (`manifest_matches_handler`).
- Commit trailer on every commit: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.

## Review Focus

1. A Capo song with empty or null `lyrics`, or an unparseable body, is skipped with a per-song reason and never aborts the run (Task 5, Task 6).
2. A revoked or invalid token (401) keeps every existing local song and does not advance `capo.last_sync` (Task 6).
3. The token is never exposed: not by `capo_get_config`, not by `export_library` (Task 7, Task 8).
4. Two Capo songs with the same title but different ids produce two local songs; re-syncing never duplicates (Task 5, Task 6).
5. Worship (locked) mode rejects the sync without touching the library or `last_sync` (Task 8).

---

# Part A: Capo (`~/code/capo`)

Create a branch first: `cd ~/code/capo && git switch -c feat/api-tokens-songs-export`.

### Task 1: Token utilities

**Files:**

- Create: `features/api-tokens/lib/token.ts`
- Create: `features/api-tokens/index.ts`
- Test: `features/api-tokens/__tests__/token.test.ts`

**Interfaces:**

- Produces: `generateToken(): { token: string; hash: string }`, `hashToken(token: string): string`, `parseBearer(header: string | null): string | null`, `TOKEN_PREFIX = "capo_"`.

- [ ] **Step 1: Write the failing test**

```ts
// features/api-tokens/__tests__/token.test.ts
import { generateToken, hashToken, parseBearer, TOKEN_PREFIX } from "../lib/token";

describe("token utilities", () => {
  it("generates a prefixed token whose hash is the sha256 hex of the token", () => {
    const { token, hash } = generateToken();
    expect(token.startsWith(TOKEN_PREFIX)).toBe(true);
    expect(token.length).toBeGreaterThan(TOKEN_PREFIX.length + 40);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hashToken(token)).toBe(hash);
  });

  it("never repeats", () => {
    expect(generateToken().token).not.toBe(generateToken().token);
  });

  it("parses a bearer header", () => {
    expect(parseBearer("Bearer capo_abc")).toBe("capo_abc");
    expect(parseBearer("bearer capo_abc")).toBe("capo_abc");
  });

  it.each([null, "", "Bearer", "Bearer ", "Basic abc", "capo_abc", "Bearer a b"])(
    "rejects %p",
    (h) => expect(parseBearer(h)).toBeNull(),
  );
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm test -- --testPathPattern=features/api-tokens`
Expected: FAIL, "Cannot find module '../lib/token'".

- [ ] **Step 3: Implement**

```ts
// features/api-tokens/lib/token.ts
import { createHash, randomBytes } from "node:crypto";

export const TOKEN_PREFIX = "capo_";

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function generateToken(): { token: string; hash: string } {
  const token = TOKEN_PREFIX + randomBytes(32).toString("base64url");
  return { token, hash: hashToken(token) };
}

export function parseBearer(header: string | null): string | null {
  if (!header) return null;
  const match = /^Bearer ([^\s]+)$/i.exec(header.trim());
  return match ? match[1] : null;
}
```

```ts
// features/api-tokens/index.ts
export { generateToken, hashToken, parseBearer, TOKEN_PREFIX } from "./lib/token";
```

- [ ] **Step 4: Run it to verify it passes**

Run: `pnpm test -- --testPathPattern=features/api-tokens`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add features/api-tokens
git commit -m "feat(api-tokens): token generation, hashing and bearer parsing

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

### Task 2: Migration (table and export function)

**Files:**

- Create: `supabase/migrations/20261013120000_api_tokens_and_songs_export.sql`
- Modify: `lib/supabase/database.types.ts` (regenerated)

**Interfaces:**

- Produces: table `api_tokens`; RPC `export_songs_for_token(p_token_hash text, p_since timestamptz, p_after_updated timestamptz, p_after_id uuid, p_limit int)` returning rows `{ id uuid, title text, artist text, key text, bpm int, lyrics text, status text, tags text[], updated_at timestamptz, valid boolean }`. When the hash is unknown or revoked it returns exactly one row with `valid = false` and the other columns null; otherwise it returns only valid rows (`valid = true`).

- [ ] **Step 1: Write the migration**

```sql
-- api_tokens: personal, revocable tokens for read-only API access
CREATE TABLE api_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  token_hash TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_used_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ
);

CREATE INDEX idx_api_tokens_user_id ON api_tokens (user_id);

ALTER TABLE api_tokens ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users read own api tokens" ON api_tokens FOR SELECT
  USING (user_id = (SELECT auth.uid()));
CREATE POLICY "Users create own api tokens" ON api_tokens FOR INSERT
  WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY "Users revoke own api tokens" ON api_tokens FOR UPDATE
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

-- Read-only export of every song the token's user can see (own songs + team songs).
-- Mirrors the "Users can read own songs" / "Team members can read team songs" policies.
CREATE OR REPLACE FUNCTION export_songs_for_token(
  p_token_hash TEXT,
  p_since TIMESTAMPTZ,
  p_after_updated TIMESTAMPTZ,
  p_after_id UUID,
  p_limit INT
)
RETURNS TABLE (
  id UUID, title TEXT, artist TEXT, key TEXT, bpm INT, lyrics TEXT,
  status TEXT, tags TEXT[], updated_at TIMESTAMPTZ, valid BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user UUID;
  v_limit INT := LEAST(GREATEST(COALESCE(p_limit, 200), 1), 500);
BEGIN
  UPDATE api_tokens t SET last_used_at = now()
   WHERE t.token_hash = p_token_hash AND t.revoked_at IS NULL
  RETURNING t.user_id INTO v_user;

  IF v_user IS NULL THEN
    RETURN QUERY SELECT NULL::UUID, NULL::TEXT, NULL::TEXT, NULL::TEXT, NULL::INT,
      NULL::TEXT, NULL::TEXT, NULL::TEXT[], NULL::TIMESTAMPTZ, FALSE;
    RETURN;
  END IF;

  RETURN QUERY
  SELECT s.id, s.title::TEXT, s.artist::TEXT, s.key::TEXT, s.bpm, s.lyrics,
         s.status::TEXT,
         COALESCE(
           (SELECT array_agg(tg.name ORDER BY tg.name)
              FROM song_tag_assignments a JOIN song_tags tg ON tg.id = a.tag_id
             WHERE a.song_id = s.id),
           ARRAY[]::TEXT[]),
         s.updated_at, TRUE
    FROM songs s
   WHERE (s.user_id = v_user
          OR (s.team_id IS NOT NULL AND is_team_member(s.team_id, v_user)))
     AND (p_since IS NULL OR s.updated_at >= p_since)
     AND (p_after_updated IS NULL
          OR (s.updated_at, s.id) > (p_after_updated, p_after_id))
   ORDER BY s.updated_at, s.id
   LIMIT v_limit;
END;
$$;

REVOKE ALL ON FUNCTION export_songs_for_token FROM PUBLIC;
GRANT EXECUTE ON FUNCTION export_songs_for_token TO anon, authenticated;
```

- [ ] **Step 2: Apply it locally and verify**

Run: `pnpm supabase start && pnpm supabase db reset`
Expected: all migrations apply without error.

Then in `psql` (or Supabase Studio SQL) against the local DB, with one user, one team and a few songs seeded:

```sql
INSERT INTO api_tokens (user_id, name, token_hash) VALUES ('<user uuid>', 't', 'deadbeef');
SELECT * FROM export_songs_for_token('deadbeef', NULL, NULL, NULL, 10);
SELECT * FROM export_songs_for_token('unknown', NULL, NULL, NULL, 10);
```

Expected: first returns the user's own and team songs (all `valid = true`, tags as an array, ordered by `updated_at, id`), a song of a team the user is NOT in is absent; second returns one row with `valid = false`. After `UPDATE api_tokens SET revoked_at = now()` the first query returns the single `valid = false` row.

- [ ] **Step 3: Regenerate types**

Run: `pnpm types:generate`
Expected: `lib/supabase/database.types.ts` gains `api_tokens` and `export_songs_for_token`.

- [ ] **Step 4: Commit**

```bash
git add supabase/migrations lib/supabase/database.types.ts
git commit -m "feat(db): api_tokens table and export_songs_for_token function

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

### Task 3: `GET /api/v1/songs`

**Files:**

- Create: `app/api/v1/songs/route.ts`
- Create: `features/api-tokens/lib/cursor.ts` (+ export from `index.ts`)
- Test: `app/api/v1/songs/__tests__/route.test.ts`, `features/api-tokens/__tests__/cursor.test.ts`

**Interfaces:**

- Consumes: `parseBearer`, `hashToken` (Task 1); RPC `export_songs_for_token` (Task 2).
- Produces: HTTP contract (also consumed by HollyShow Task 6):

```json
{
  "songs": [
    {
      "id": "uuid",
      "title": "…",
      "artist": "…|null",
      "key": "…|null",
      "bpm": 120,
      "lyrics": "…|null",
      "status": "published",
      "tags": ["…"],
      "updated_at": "ISO"
    }
  ],
  "next_cursor": "opaque|null",
  "server_time": "ISO"
}
```

The route uses an anonymous Supabase client (no cookies): `createClient` from `@supabase/supabase-js` with `env.required.supabaseUrl` / `supabasePublishableKey`.

- [ ] **Step 1: Write the failing cursor test**

```ts
// features/api-tokens/__tests__/cursor.test.ts
import { decodeCursor, encodeCursor } from "../lib/cursor";

describe("cursor", () => {
  it("round-trips", () => {
    const c = { updatedAt: "2026-01-02T03:04:05.000Z", id: "11111111-1111-1111-1111-111111111111" };
    expect(decodeCursor(encodeCursor(c))).toEqual(c);
  });
  it.each([
    "",
    "not-base64!!",
    Buffer.from("{}").toString("base64url"),
    Buffer.from('{"updatedAt":"x","id":"y"}').toString("base64url"),
  ])("rejects %p", (raw) => expect(decodeCursor(raw)).toBeNull());
});
```

- [ ] **Step 2: Run it to verify it fails**, then implement:

```ts
// features/api-tokens/lib/cursor.ts
export interface SongCursor {
  updatedAt: string;
  id: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function encodeCursor(c: SongCursor): string {
  return Buffer.from(JSON.stringify(c)).toString("base64url");
}

export function decodeCursor(raw: string): SongCursor | null {
  try {
    const v = JSON.parse(Buffer.from(raw, "base64url").toString("utf8"));
    if (typeof v?.updatedAt !== "string" || Number.isNaN(Date.parse(v.updatedAt))) return null;
    if (typeof v?.id !== "string" || !UUID.test(v.id)) return null;
    return { updatedAt: v.updatedAt, id: v.id };
  } catch {
    return null;
  }
}
```

Add `export { encodeCursor, decodeCursor } from "./lib/cursor"` and `export type { SongCursor }` to `features/api-tokens/index.ts`. Run: `pnpm test -- --testPathPattern=features/api-tokens` → PASS.

- [ ] **Step 3: Write the failing route test**

```ts
// app/api/v1/songs/__tests__/route.test.ts
/** @jest-environment node */
import { GET } from "../route";

const rpc = jest.fn();
jest.mock("@supabase/supabase-js", () => ({ createClient: () => ({ rpc }) }));
jest.mock("@/lib/env", () => ({
  env: { required: { supabaseUrl: "http://x", supabasePublishableKey: "k" }, optional: {} },
}));

const req = (qs = "", auth: string | null = "Bearer capo_tok") =>
  new Request(`http://localhost/api/v1/songs${qs}`, {
    headers: auth ? { authorization: auth } : {},
  });

const row = (n: number) => ({
  id: `00000000-0000-0000-0000-00000000000${n}`,
  title: `T${n}`,
  artist: null,
  key: "G",
  bpm: 100,
  lyrics: "[G]la",
  status: "published",
  tags: [],
  updated_at: `2026-01-0${n}T00:00:00Z`,
  valid: true,
});

beforeEach(() => rpc.mockReset());

describe("GET /api/v1/songs", () => {
  it("401 without a bearer header", async () => {
    const res = await GET(req("", null));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "unauthorized" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("401 with the same body for an unknown or revoked token", async () => {
    rpc.mockResolvedValue({ data: [{ valid: false }], error: null });
    const res = await GET(req());
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "unauthorized" });
  });

  it("hashes the token before calling the database", async () => {
    rpc.mockResolvedValue({ data: [], error: null });
    await GET(req());
    const args = rpc.mock.calls[0][1];
    expect(args.p_token_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(args)).not.toContain("capo_tok");
  });

  it("returns songs, server_time and a null cursor on the last page", async () => {
    rpc.mockResolvedValue({ data: [row(1), row(2)], error: null });
    const body = await (await GET(req("?limit=5"))).json();
    expect(body.songs.map((s: { id: string }) => s.id)).toHaveLength(2);
    expect(body.songs[0]).not.toHaveProperty("valid");
    expect(body.next_cursor).toBeNull();
    expect(Date.parse(body.server_time)).not.toBeNaN();
  });

  it("returns a cursor when the page is full and passes it back", async () => {
    rpc.mockResolvedValue({ data: [row(1), row(2)], error: null });
    const first = await (await GET(req("?limit=2"))).json();
    expect(first.next_cursor).toEqual(expect.any(String));
    rpc.mockResolvedValue({ data: [], error: null });
    await GET(req(`?limit=2&cursor=${first.next_cursor}`));
    expect(rpc.mock.calls[1][1].p_after_id).toBe(row(2).id);
    expect(rpc.mock.calls[1][1].p_after_updated).toBe(row(2).updated_at);
  });

  it("400 for a bad cursor, bad updated_since or bad limit", async () => {
    for (const qs of ["?cursor=zzz", "?updated_since=nope", "?limit=0", "?limit=abc"]) {
      expect((await GET(req(qs))).status).toBe(400);
    }
  });

  it("clamps limit to 500", async () => {
    rpc.mockResolvedValue({ data: [], error: null });
    await GET(req("?limit=9999"));
    expect(rpc.mock.calls[0][1].p_limit).toBe(500);
  });

  it("500 with a generic body when the database fails", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "boom" } });
    const res = await GET(req());
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "internal" });
  });
});
```

- [ ] **Step 4: Run it to verify it fails** (`Cannot find module '../route'`), then implement:

```ts
// app/api/v1/songs/route.ts
import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { env } from "@/lib/env";
import { decodeCursor, encodeCursor, hashToken, parseBearer } from "@/features/api-tokens";

const DEFAULT_LIMIT = 200;
const MAX_LIMIT = 500;
const unauthorized = () => NextResponse.json({ error: "unauthorized" }, { status: 401 });
const badRequest = (msg: string) => NextResponse.json({ error: msg }, { status: 400 });

export async function GET(request: Request) {
  const token = parseBearer(request.headers.get("authorization"));
  if (!token) return unauthorized();

  const url = new URL(request.url);
  const rawLimit = url.searchParams.get("limit");
  let limit = DEFAULT_LIMIT;
  if (rawLimit !== null) {
    limit = Number(rawLimit);
    if (!Number.isInteger(limit) || limit < 1) return badRequest("invalid_limit");
    limit = Math.min(limit, MAX_LIMIT);
  }

  const since = url.searchParams.get("updated_since");
  if (since !== null && Number.isNaN(Date.parse(since))) return badRequest("invalid_updated_since");

  const rawCursor = url.searchParams.get("cursor");
  const cursor = rawCursor === null ? null : decodeCursor(rawCursor);
  if (rawCursor !== null && !cursor) return badRequest("invalid_cursor");

  const supabase = createClient(env.required.supabaseUrl, env.required.supabasePublishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await supabase.rpc("export_songs_for_token", {
    p_token_hash: hashToken(token),
    p_since: since,
    p_after_updated: cursor?.updatedAt ?? null,
    p_after_id: cursor?.id ?? null,
    p_limit: limit,
  });

  if (error) {
    console.error("songs export failed:", error.message);
    return NextResponse.json({ error: "internal" }, { status: 500 });
  }
  const rows = data ?? [];
  if (rows.length === 1 && rows[0].valid === false) return unauthorized();

  const songs = rows.map(({ valid: _valid, ...song }) => song);
  const last = songs[songs.length - 1];
  const nextCursor =
    songs.length === limit && last
      ? encodeCursor({ updatedAt: last.updated_at, id: last.id })
      : null;

  return NextResponse.json({
    songs,
    next_cursor: nextCursor,
    server_time: new Date().toISOString(),
  });
}
```

- [ ] **Step 5: Run tests, lint, typecheck**

Run: `pnpm test -- --testPathPattern="api-tokens|api/v1" && pnpm lint && pnpm typecheck`
Expected: PASS, no warnings. (If `@supabase/supabase-js` is not a direct dependency, `pnpm add @supabase/supabase-js` first; `@supabase/ssr` already depends on it.)

- [ ] **Step 6: Commit**

```bash
git add app/api/v1 features/api-tokens
git commit -m "feat(api): token-authenticated paged songs export

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

### Task 4: Token management UI

**Files:**

- Create: `features/api-tokens/api/actions.ts`, `features/api-tokens/components/api-tokens-settings.tsx`, `features/api-tokens/components/index.ts`
- Modify: `features/api-tokens/index.ts`; the settings page that renders `PaletteSettings`/`ProfileSettings` (find with `grep -rn "PaletteSettings" app`); the i18n message files (find with `ls`/`pnpm i18n:validate`; add keys under `settings.apiTokens.*` in every locale).
- Test: `features/api-tokens/__tests__/actions.test.ts`, `features/api-tokens/__tests__/api-tokens-settings.test.tsx`

**Interfaces:**

- Consumes: `generateToken` (Task 1); table `api_tokens` (Task 2).
- Produces: server actions `createApiTokenAction(name: string): Promise<{ token: string; id: string }>`, `revokeApiTokenAction(id: string): Promise<void>`, `listApiTokensAction(): Promise<ApiTokenRow[]>` where `ApiTokenRow = { id: string; name: string; created_at: string; last_used_at: string | null; revoked_at: string | null }`; component `ApiTokensSettings`.

- [ ] **Step 1: Write the failing action test.** Follow the existing pattern in `features/settings/__tests__/delete-account-action.test.ts` (mock `@/lib/supabase/server`). Cases: unauthenticated → throws "Not authenticated"; `createApiTokenAction("  ")` throws (empty name) without inserting; `createApiTokenAction("laptop")` inserts `{ user_id, name: "laptop", token_hash }` where `token_hash` is a 64-hex string, returns a `capo_` token whose hash equals the stored hash, and never selects `token_hash` back; `revokeApiTokenAction(id)` updates `revoked_at` filtered by `id` and `user_id`; `listApiTokensAction` selects only `id,name,created_at,last_used_at,revoked_at` (assert the select string excludes `token_hash`).

- [ ] **Step 2: Run to verify failure**, then implement:

```ts
// features/api-tokens/api/actions.ts
"use server";

import { createClient } from "@/lib/supabase/server";
import { generateToken } from "../lib/token";

export interface ApiTokenRow {
  id: string;
  name: string;
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
}

async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Not authenticated");
  return { supabase, user };
}

export async function createApiTokenAction(name: string): Promise<{ id: string; token: string }> {
  const trimmed = name.trim();
  if (!trimmed) throw new Error("Name is required");
  const { supabase, user } = await requireUser();
  const { token, hash } = generateToken();
  const { data, error } = await supabase
    .from("api_tokens")
    .insert({ user_id: user.id, name: trimmed.slice(0, 80), token_hash: hash })
    .select("id")
    .single();
  if (error) throw error;
  return { id: data.id, token };
}

export async function revokeApiTokenAction(id: string): Promise<void> {
  const { supabase, user } = await requireUser();
  const { error } = await supabase
    .from("api_tokens")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", id)
    .eq("user_id", user.id);
  if (error) throw error;
}

export async function listApiTokensAction(): Promise<ApiTokenRow[]> {
  const { supabase, user } = await requireUser();
  const { data, error } = await supabase
    .from("api_tokens")
    .select("id,name,created_at,last_used_at,revoked_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data ?? [];
}
```

- [ ] **Step 3: Write the failing component test and implement `ApiTokensSettings`.** Look at `features/settings/components/profile-settings.tsx` and its test for the exact component, i18n (`useTranslation`/`useLocale`) and UI-kit conventions and mirror them. Behaviors to test: lists tokens (name, created, last used, "revoked" badge, revoke button hidden for revoked ones); creating shows the plaintext token exactly once in a read-only field with a copy button and a warning that it will not be shown again, and the list refreshes; closing the reveal removes the plaintext from the DOM; revoking calls `revokeApiTokenAction`.

- [ ] **Step 4: Wire it in.** Export `ApiTokensSettings` and the action types from `features/api-tokens/index.ts` (the file needs `"use client"` only if it exports client components; follow `features/settings/index.ts`), render `<ApiTokensSettings />` in the settings page next to the other sections, and add the i18n keys to every locale file.

- [ ] **Step 5: Verify**

Run: `pnpm test && pnpm lint && pnpm typecheck && pnpm i18n:validate`
Expected: all PASS.

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "feat(settings): create, list and revoke API tokens

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

# Part B: HollyShow (`~/code/hollyshow`)

Create a branch first: `cd ~/code/hollyshow && git switch -c feat/capo-song-sync`.

### Task 5: Pure Capo-to-Song mapper

**Files:**

- Create: `crates/songs/src/capo.rs`
- Modify: `crates/songs/src/lib.rs` (add `pub mod capo;` and `pub use capo::{song_from_capo, CapoSong};`), `crates/songs/Cargo.toml` only if `serde` with `derive` is not already a dependency.
- Test: unit tests inside `crates/songs/src/capo.rs`

**Interfaces:**

- Produces:

```rust
#[derive(Debug, Clone, Deserialize)]
pub struct CapoSong {
    pub id: String,
    pub title: String,
    pub artist: Option<String>,
    pub key: Option<String>,
    pub bpm: Option<i64>,
    pub lyrics: Option<String>,
    pub status: String,
    #[serde(default)]
    pub tags: Vec<String>,
    pub updated_at: String,
}
pub const CAPO_TAG: &str = "capo";
pub fn capo_song_id(capo_id: &str) -> SongId;            // "capo:<id>"
pub fn song_from_capo(c: &CapoSong, updated_at_ms: i64) -> Result<Song, ImportError>;
```

- [ ] **Step 1: Write the failing tests** (at the bottom of `crates/songs/src/capo.rs`, with a stub that does not compile yet is fine; write the tests first):

```rust
#[cfg(test)]
mod tests {
    use super::*;

    fn capo(id: &str, title: &str, lyrics: Option<&str>) -> CapoSong {
        CapoSong {
            id: id.into(),
            title: title.into(),
            artist: Some("Hillsong".into()),
            key: Some("G".into()),
            bpm: Some(72),
            lyrics: lyrics.map(String::from),
            status: "published".into(),
            tags: vec!["worship".into()],
            updated_at: "2026-01-02T03:04:05Z".into(),
        }
    }

    const BODY: &str = "{start_of_verse}\n[G]Sublime [D]gracia\n[Em]del Señor\n{end_of_verse}\n\n{start_of_chorus}\n[C]Cuán grande [G]es Él\n{end_of_chorus}\n";

    #[test]
    fn maps_metadata_and_stable_id() {
        let s = song_from_capo(&capo("abc", "Sublime gracia", Some(BODY)), 1_700_000_000_000).unwrap();
        assert_eq!(s.id, capo_song_id("abc"));
        assert_eq!(s.id.to_string(), "capo:abc");
        assert_eq!(s.title, "Sublime gracia");
        assert_eq!(s.author.as_deref(), Some("Hillsong"));
        assert_eq!(s.key.as_deref(), Some("G"));
        assert_eq!(s.bpm, Some(72));
        assert!(s.tags.contains(&"worship".to_string()));
        assert!(s.tags.contains(&CAPO_TAG.to_string()));
        assert_eq!(s.updated_at, 1_700_000_000_000);
        assert!(s.sections.len() >= 2);
    }

    #[test]
    fn same_title_different_ids_do_not_collide() {
        let a = song_from_capo(&capo("a", "Amén", Some(BODY)), 1).unwrap();
        let b = song_from_capo(&capo("b", "Amén", Some(BODY)), 1).unwrap();
        assert_ne!(a.id, b.id);
    }

    #[test]
    fn plain_blank_line_separated_lyrics_still_import() {
        let s = song_from_capo(&capo("p", "Plano", Some("[G]uno dos\n\n[D]tres cuatro")), 1).unwrap();
        assert_eq!(s.sections.len(), 2);
    }

    #[test]
    fn missing_or_blank_lyrics_is_an_error() {
        assert!(song_from_capo(&capo("n", "Nada", None), 1).is_err());
        assert!(song_from_capo(&capo("w", "Blanco", Some("  \n\t ")), 1).is_err());
    }

    #[test]
    fn blank_title_is_an_error() {
        assert!(song_from_capo(&capo("t", "   ", Some(BODY)), 1).is_err());
    }

    #[test]
    fn invalid_bpm_is_dropped_not_fatal() {
        let mut c = capo("b", "Bpm", Some(BODY));
        c.bpm = Some(-5);
        assert_eq!(song_from_capo(&c, 1).unwrap().bpm, None);
        c.bpm = Some(1_000_000);
        assert_eq!(song_from_capo(&c, 1).unwrap().bpm, None);
    }

    #[test]
    fn strips_a_leading_bom() {
        let s = song_from_capo(&capo("bom", "Bom", Some("\u{feff}[G]hola")), 1).unwrap();
        assert!(!s.sections[0].lyrics.starts_with('\u{feff}'));
    }
}
```

- [ ] **Step 2: Run to verify failure**

Run: `cargo test -p hollyshow-songs capo`
Expected: FAIL, unresolved items `song_from_capo`, `CapoSong`.

- [ ] **Step 3: Implement**

```rust
//! Maps a song exported by Capo (`GET /api/v1/songs`) to a HollyShow [`Song`]. Pure: no network.
//! Capo's `lyrics` column is ChordPro text, so the body goes through [`ChordProImporter`] and
//! Capo's own metadata (title, artist, key, bpm, tags) is applied on top.

use crate::{ChordProImporter, ImportError, SongImporter};
use hollyshow_core::{Song, SongId};
use serde::Deserialize;

pub const CAPO_TAG: &str = "capo";

#[derive(Debug, Clone, Deserialize)]
pub struct CapoSong {
    pub id: String,
    pub title: String,
    pub artist: Option<String>,
    pub key: Option<String>,
    pub bpm: Option<i64>,
    pub lyrics: Option<String>,
    pub status: String,
    #[serde(default)]
    pub tags: Vec<String>,
    pub updated_at: String,
}

pub fn capo_song_id(capo_id: &str) -> SongId {
    SongId::new(format!("capo:{capo_id}"))
}

pub fn song_from_capo(c: &CapoSong, updated_at_ms: i64) -> Result<Song, ImportError> {
    let title = c.title.trim();
    if title.is_empty() {
        return Err(ImportError::Malformed("la cancion no tiene titulo".into()));
    }
    let body = c
        .lyrics
        .as_deref()
        .map(|l| l.trim_start_matches('\u{feff}'))
        .filter(|l| !l.trim().is_empty())
        .ok_or_else(|| ImportError::Malformed("la cancion no tiene letra".into()))?;

    let mut song = ChordProImporter { now_ms: Some(updated_at_ms) }
        .import(body)?
        .into_iter()
        .next()
        .ok_or_else(|| ImportError::Malformed("no se encontro ninguna cancion".into()))?;
    if song.sections.is_empty() {
        return Err(ImportError::Malformed("la cancion no tiene letra".into()));
    }

    song.id = capo_song_id(&c.id);
    song.title = title.to_string();
    song.author = c.artist.as_deref().map(str::trim).filter(|s| !s.is_empty()).map(String::from);
    song.key = c.key.as_deref().map(str::trim).filter(|s| !s.is_empty()).map(String::from);
    song.bpm = c.bpm.and_then(|b| u16::try_from(b).ok()).filter(|b| (20..=400).contains(b));
    song.tags = c.tags.iter().map(|t| t.trim().to_string()).filter(|t| !t.is_empty()).collect();
    if !song.tags.iter().any(|t| t == CAPO_TAG) {
        song.tags.push(CAPO_TAG.to_string());
    }
    song.created_at = updated_at_ms;
    song.updated_at = updated_at_ms;
    Ok(song)
}
```

If a test expectation from Step 1 disagrees with how `ChordProImporter` actually splits a given body (for example the section count of the plain-text case), fix the test to match the importer's documented behavior in `crates/songs/src/chordpro.rs`; do not change the importer.

- [ ] **Step 4: Run to verify it passes**

Run: `cargo test -p hollyshow-songs capo && cargo clippy -p hollyshow-songs --all-targets -- -D warnings`
Expected: PASS, clippy clean.

- [ ] **Step 5: Commit**

```bash
git add crates/songs
git commit -m "feat(songs): map Capo export rows to HollyShow songs

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

### Task 6: Sync core in the desktop shell

**Files:**

- Create: `apps/desktop/src-tauri/src/capo.rs`
- Modify: `apps/desktop/src-tauri/src/lib.rs` (add `mod capo;`), `apps/desktop/src-tauri/Cargo.toml` (add `reqwest = { version = "0.13.5", default-features = false, features = ["rustls", "json"] }`)
- Test: unit tests inside `capo.rs`

**Interfaces:**

- Consumes: `CapoSong`, `song_from_capo`, `capo_song_id` (Task 5); `hollyshow_storage_api::Repos`.
- Produces (used by Task 8):

```rust
pub struct Page { pub songs: Vec<CapoSong>, pub next_cursor: Option<String>, pub server_time: String }
#[derive(Debug, PartialEq)]
pub enum CapoError { Unauthorized, Network(String), Protocol(String), BadUrl(String) }
pub trait CapoSource { async fn page(&self, since: Option<&str>, cursor: Option<&str>) -> Result<Page, CapoError>; }
pub struct HttpSource { /* reqwest client, base url, token */ }
impl HttpSource { pub fn new(base_url: &str, token: &str) -> Result<Self, CapoError> }
pub fn check_base_url(raw: &str) -> Result<reqwest::Url, CapoError>;
pub async fn fetch_all(src: &impl CapoSource, since: Option<&str>) -> Result<(Vec<CapoSong>, String), CapoError>;
#[derive(Debug, Default, PartialEq, serde::Serialize)]
pub struct CapoSyncReport { pub added: u32, pub updated: u32, pub skipped: u32, pub failed: Vec<(String, String)> }
pub fn store_songs(repos: &Repos, songs: &[CapoSong], now_ms: i64) -> CapoSyncReport;
```

`fetch_all` returns the songs plus the FIRST page's `server_time`. Pages are capped (`MAX_PAGES = 1000`) and a repeated `next_cursor` is a `Protocol` error (guards against a server that loops).

- [ ] **Step 1: Write the failing tests** at the bottom of `capo.rs`:

```rust
#[cfg(test)]
mod tests {
    use super::*;
    use hollyshow_storage_api::{Repos, SongRepo};
    use std::sync::Mutex;

    fn cs(id: &str, title: &str, lyrics: Option<&str>, status: &str) -> CapoSong {
        CapoSong {
            id: id.into(), title: title.into(), artist: None, key: None, bpm: None,
            lyrics: lyrics.map(String::from), status: status.into(), tags: vec![],
            updated_at: "2026-01-02T03:04:05Z".into(),
        }
    }

    struct Fake { pages: Mutex<Vec<Result<Page, CapoError>>>, calls: Mutex<Vec<(Option<String>, Option<String>)>> }
    impl Fake {
        fn new(pages: Vec<Result<Page, CapoError>>) -> Self {
            Self { pages: Mutex::new(pages.into_iter().rev().collect()), calls: Mutex::default() }
        }
    }
    impl CapoSource for Fake {
        async fn page(&self, since: Option<&str>, cursor: Option<&str>) -> Result<Page, CapoError> {
            self.calls.lock().unwrap().push((since.map(Into::into), cursor.map(Into::into)));
            self.pages.lock().unwrap().pop().expect("unexpected extra request")
        }
    }
    fn page(songs: Vec<CapoSong>, next: Option<&str>, t: &str) -> Result<Page, CapoError> {
        Ok(Page { songs, next_cursor: next.map(Into::into), server_time: t.into() })
    }

    #[tokio::test]
    async fn follows_cursors_and_keeps_the_first_server_time() {
        let f = Fake::new(vec![
            page(vec![cs("1", "A", Some("[G]a"), "published")], Some("c1"), "T1"),
            page(vec![cs("2", "B", Some("[G]b"), "published")], None, "T2"),
        ]);
        let (songs, t) = fetch_all(&f, Some("S")).await.unwrap();
        assert_eq!(songs.len(), 2);
        assert_eq!(t, "T1");
        let calls = f.calls.lock().unwrap();
        assert_eq!(calls[0], (Some("S".into()), None));
        assert_eq!(calls[1], (Some("S".into()), Some("c1".into())));
    }

    #[tokio::test]
    async fn a_repeated_cursor_is_a_protocol_error() {
        let f = Fake::new(vec![
            page(vec![], Some("c"), "T"),
            page(vec![], Some("c"), "T"),
        ]);
        assert!(matches!(fetch_all(&f, None).await, Err(CapoError::Protocol(_))));
    }

    #[tokio::test]
    async fn unauthorized_propagates() {
        let f = Fake::new(vec![Err(CapoError::Unauthorized)]);
        assert_eq!(fetch_all(&f, None).await.unwrap_err(), CapoError::Unauthorized);
    }

    fn repos() -> Repos {
        hollyshow_storage_api::memory::MemoryStore::repos()
    }

    #[test]
    fn store_adds_then_updates_without_duplicating() {
        let r = repos();
        let songs = vec![cs("1", "Amén", Some("[G]uno"), "published"), cs("2", "Amén", Some("[G]dos"), "published")];
        let first = store_songs(&r, &songs, 10);
        assert_eq!((first.added, first.updated, first.skipped, first.failed.len()), (2, 0, 0, 0));
        let second = store_songs(&r, &songs, 20);
        assert_eq!((second.added, second.updated), (0, 2));
        assert_eq!(r.songs.search("", 100).unwrap().len(), 2);
    }

    #[test]
    fn archived_and_draft_songs_are_skipped_and_never_deleted() {
        let r = repos();
        store_songs(&r, &[cs("1", "A", Some("[G]a"), "published")], 10);
        let rep = store_songs(&r, &[cs("1", "A", Some("[G]a"), "archived"), cs("2", "B", Some("[G]b"), "draft")], 20);
        assert_eq!(rep.skipped, 2);
        assert!(r.songs.get(&capo_song_id("1")).unwrap().is_some());
        assert!(r.songs.get(&capo_song_id("2")).unwrap().is_none());
    }

    #[test]
    fn a_bad_song_is_reported_and_does_not_stop_the_rest() {
        let r = repos();
        let rep = store_songs(&r, &[
            cs("1", "Sin letra", None, "published"),
            cs("2", "Buena", Some("[G]ok"), "published"),
        ], 10);
        assert_eq!(rep.added, 1);
        assert_eq!(rep.failed.len(), 1);
        assert_eq!(rep.failed[0].0, "Sin letra");
    }

    #[test]
    fn base_url_policy() {
        assert!(check_base_url("https://capo.example.com").is_ok());
        assert!(check_base_url("http://localhost:3000").is_ok());
        assert!(check_base_url("http://127.0.0.1:3000").is_ok());
        assert!(check_base_url("http://192.168.1.20:3000").is_ok());
        assert!(check_base_url("http://capo.example.com").is_err());
        assert!(check_base_url("ftp://capo.example.com").is_err());
        assert!(check_base_url("not a url").is_err());
        assert!(check_base_url("https://user:pw@capo.example.com").is_err());
    }
}
```

- [ ] **Step 2: Run to verify failure**

Run: `cargo test -p hollyshow-desktop capo`
Expected: FAIL, unresolved names.

- [ ] **Step 3: Implement.**

```rust
//! Capo song sync: fetch the user's songs from a Capo server and store them in the local library.
//! Network and storage are separated so each is testable: [`fetch_all`] (async, over a
//! [`CapoSource`]) then [`store_songs`] (sync, run inside `AppService::write_library_if`).

use hollyshow_songs::capo::{capo_song_id, song_from_capo, CapoSong};
use hollyshow_storage_api::Repos;
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::net::IpAddr;
use std::time::Duration;

const MAX_PAGES: usize = 1000;
const MAX_BODY: usize = 32 * 1024 * 1024;
const PAGE_SIZE: u32 = 200;

#[derive(Debug, PartialEq)]
pub enum CapoError {
    Unauthorized,
    Network(String),
    Protocol(String),
    BadUrl(String),
}

impl std::fmt::Display for CapoError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Unauthorized => f.write_str("token invalido o revocado"),
            Self::Network(m) => write!(f, "sin conexion con Capo: {m}"),
            Self::Protocol(m) => write!(f, "respuesta inesperada de Capo: {m}"),
            Self::BadUrl(m) => write!(f, "URL de Capo no valida: {m}"),
        }
    }
}

#[derive(Debug, Deserialize)]
pub struct Page {
    pub songs: Vec<CapoSong>,
    pub next_cursor: Option<String>,
    pub server_time: String,
}

#[allow(async_fn_in_trait)]
pub trait CapoSource {
    async fn page(&self, since: Option<&str>, cursor: Option<&str>) -> Result<Page, CapoError>;
}

fn is_private_host(host: &str) -> bool {
    if host.eq_ignore_ascii_case("localhost") || host.ends_with(".local") || host.ends_with(".lan") {
        return true;
    }
    match host.trim_matches(['[', ']']).parse::<IpAddr>() {
        Ok(IpAddr::V4(ip)) => ip.is_loopback() || ip.is_private() || ip.is_link_local(),
        Ok(IpAddr::V6(ip)) => ip.is_loopback() || (ip.segments()[0] & 0xfe00) == 0xfc00,
        Err(_) => false,
    }
}

/// `https` anywhere; plain `http` only for loopback / private-network hosts (a Capo on the LAN or
/// a development server). No credentials in the URL.
pub fn check_base_url(raw: &str) -> Result<reqwest::Url, CapoError> {
    let url = reqwest::Url::parse(raw.trim()).map_err(|e| CapoError::BadUrl(e.to_string()))?;
    if !url.username().is_empty() || url.password().is_some() {
        return Err(CapoError::BadUrl("no se admiten credenciales en la URL".into()));
    }
    let host = url.host_str().ok_or_else(|| CapoError::BadUrl("falta el host".into()))?;
    match url.scheme() {
        "https" => Ok(url),
        "http" if is_private_host(host) => Ok(url),
        "http" => Err(CapoError::BadUrl("fuera de la red local se requiere https".into())),
        s => Err(CapoError::BadUrl(format!("esquema no admitido: {s}"))),
    }
}

pub struct HttpSource {
    client: reqwest::Client,
    endpoint: reqwest::Url,
    token: String,
}

impl HttpSource {
    pub fn new(base_url: &str, token: &str) -> Result<Self, CapoError> {
        let base = check_base_url(base_url)?;
        let endpoint = base
            .join("/api/v1/songs")
            .map_err(|e| CapoError::BadUrl(e.to_string()))?;
        let client = reqwest::Client::builder()
            .timeout(Duration::from_secs(30))
            .redirect(reqwest::redirect::Policy::none())
            .user_agent(concat!("HollyShow/", env!("CARGO_PKG_VERSION")))
            .build()
            .map_err(|e| CapoError::Network(e.to_string()))?;
        Ok(Self { client, endpoint, token: token.trim().to_string() })
    }
}

impl CapoSource for HttpSource {
    async fn page(&self, since: Option<&str>, cursor: Option<&str>) -> Result<Page, CapoError> {
        let mut req = self
            .client
            .get(self.endpoint.clone())
            .bearer_auth(&self.token)
            .query(&[("limit", PAGE_SIZE.to_string())]);
        if let Some(s) = since {
            req = req.query(&[("updated_since", s)]);
        }
        if let Some(c) = cursor {
            req = req.query(&[("cursor", c)]);
        }
        let res = req.send().await.map_err(|e| CapoError::Network(e.to_string()))?;
        match res.status().as_u16() {
            200 => {}
            401 | 403 => return Err(CapoError::Unauthorized),
            s => return Err(CapoError::Protocol(format!("HTTP {s}"))),
        }
        if res.content_length().is_some_and(|n| n as usize > MAX_BODY) {
            return Err(CapoError::Protocol("respuesta demasiado grande".into()));
        }
        let bytes = res.bytes().await.map_err(|e| CapoError::Network(e.to_string()))?;
        if bytes.len() > MAX_BODY {
            return Err(CapoError::Protocol("respuesta demasiado grande".into()));
        }
        serde_json::from_slice(&bytes).map_err(|e| CapoError::Protocol(e.to_string()))
    }
}

/// Reads every page. Returns the songs and the FIRST page's `server_time` (the next sync's
/// `updated_since`, so edits made while paging are picked up again rather than missed).
pub async fn fetch_all(
    src: &impl CapoSource,
    since: Option<&str>,
) -> Result<(Vec<CapoSong>, String), CapoError> {
    let mut songs = Vec::new();
    let mut cursor: Option<String> = None;
    let mut seen = HashSet::new();
    let mut first_time: Option<String> = None;
    for _ in 0..MAX_PAGES {
        let page = src.page(since, cursor.as_deref()).await?;
        first_time.get_or_insert(page.server_time);
        songs.extend(page.songs);
        match page.next_cursor {
            None => return Ok((songs, first_time.unwrap_or_default())),
            Some(c) => {
                if !seen.insert(c.clone()) {
                    return Err(CapoError::Protocol("paginacion repetida".into()));
                }
                cursor = Some(c);
            }
        }
    }
    Err(CapoError::Protocol("demasiadas paginas".into()))
}

#[derive(Debug, Default, PartialEq, Serialize)]
pub struct CapoSyncReport {
    pub added: u32,
    pub updated: u32,
    pub skipped: u32,
    pub failed: Vec<(String, String)>,
}

/// Upserts `published` songs by their deterministic id. Other statuses are skipped and nothing
/// is ever deleted. A song that cannot be mapped or saved is reported and the rest continue.
pub fn store_songs(repos: &Repos, songs: &[CapoSong], now_ms: i64) -> CapoSyncReport {
    let mut report = CapoSyncReport::default();
    for c in songs {
        if c.status != "published" {
            report.skipped += 1;
            continue;
        }
        let updated_at = chrono::DateTime::parse_from_rfc3339(&c.updated_at)
            .map(|d| d.timestamp_millis())
            .unwrap_or(now_ms);
        let song = match song_from_capo(c, updated_at) {
            Ok(s) => s,
            Err(e) => {
                report.failed.push((c.title.clone(), e.to_string()));
                continue;
            }
        };
        let existed = matches!(repos.songs.get(&capo_song_id(&c.id)), Ok(Some(_)));
        match repos.songs.save(&song) {
            Ok(()) if existed => report.updated += 1,
            Ok(()) => report.added += 1,
            Err(e) => report.failed.push((c.title.clone(), e.to_string())),
        }
    }
    report
}
```

`hollyshow_songs::capo` must be reachable: Task 5 exports `pub mod capo`. Add `chrono` to the desktop `Cargo.toml` only if missing (it is already listed).

- [ ] **Step 4: Add an HTTP-level test.** In the same `tests` module add a `#[tokio::test]` that starts a minimal `tokio::net::TcpListener` on `127.0.0.1:0`, answers one request with a canned `HTTP/1.1 200` JSON page (and a second test answering `401`), builds `HttpSource::new(&format!("http://127.0.0.1:{port}"), "capo_tok")`, and asserts: success returns the page; the request line contains `GET /api/v1/songs?limit=200`; the request carries `authorization: Bearer capo_tok`; 401 maps to `CapoError::Unauthorized`; a non-JSON 200 body maps to `CapoError::Protocol`. Add `tokio = { workspace = true, features = ["rt", "macros", "net", "io-util"] }` to `[dev-dependencies]` if needed.

- [ ] **Step 5: Run to verify it passes**

Run: `cargo test -p hollyshow-desktop capo && cargo clippy -p hollyshow-desktop --all-targets -- -D warnings`
Expected: PASS, clippy clean.

- [ ] **Step 6: Commit**

```bash
git add apps/desktop/src-tauri crates Cargo.lock
git commit -m "feat(desktop): Capo sync core (paged fetch, URL policy, idempotent store)

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

### Task 7: Keep the token out of exports

**Files:**

- Modify: `crates/storage-sqlite/src/library.rs` (the `is_volatile` function near line 81)
- Test: existing tests in `crates/storage-sqlite/src/library.rs` (find them with `grep -n "is_volatile\|session\." crates/storage-sqlite/src/library.rs`)

- [ ] **Step 1: Write the failing test** next to the existing volatile-key tests: set `capo.token`, `capo.url` and `capo.last_sync` in the store's settings, call `export_library` with settings included, and assert none of those keys appear in the export; import the export with `ImportMode::Replace` into a store that already has `capo.token` and assert the token is still there (not wiped).

- [ ] **Step 2: Run to verify failure**

Run: `cargo test -p hollyshow-storage-sqlite library`
Expected: FAIL (the `capo.*` keys are exported).

- [ ] **Step 3: Implement.** Add `|| key.starts_with("capo.")` to `is_volatile` and extend its doc comment: "…and the Capo connection (`capo.*`: server URL, personal token, last sync)."

- [ ] **Step 4: Run to verify it passes**

Run: `cargo test -p hollyshow-storage-sqlite`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add crates/storage-sqlite
git commit -m "fix(storage): never export or wipe the Capo connection settings

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

### Task 8: IPC commands, ACL and start-up sync

**Files:**

- Modify: `apps/desktop/src-tauri/src/capo.rs` (add commands), `apps/desktop/src-tauri/src/lib.rs` (`generate_handler!` plus the start-up hook), `apps/desktop/src-tauri/build.rs` (`COMMANDS`), `apps/desktop/src-tauri/capabilities/default.json`; regenerate/commit `apps/desktop/src-tauri/permissions/autogenerated/capo_*.toml` if that directory is tracked (`git ls-files apps/desktop/src-tauri/permissions | head`).
- Test: unit tests in `capo.rs`; the existing `manifest_matches_handler` test in `lib.rs`.

**Interfaces:**

- Consumes: `fetch_all`, `store_songs`, `HttpSource`, `check_base_url`, `CapoSyncReport` (Task 6); `AppState` (`state.app`, `state.store`), `blocking`, `now_ms` from `crate::state`.
- Produces IPC commands (names are mirrored by Task 9):
  - `capo_get_config() -> CapoConfig { url: Option<String>, connected: bool, last_sync: Option<String> }` (never the token)
  - `capo_connect(url: String, token: String) -> CapoSyncReport` (validates URL, does a FULL sync, saves url/token/last_sync only if that sync succeeds)
  - `capo_sync() -> CapoSyncReport` (incremental from `capo.last_sync`)
  - `capo_disconnect() -> ()` (removes the three `capo.*` keys; synced songs stay)
- Settings keys: `capo.url`, `capo.token`, `capo.last_sync`.

- [ ] **Step 1: Write the failing tests.** Extract the orchestration into a function that does not need a Tauri `State`, so it can be tested with the `Fake` source from Task 6:

```rust
pub async fn run_sync(
    app: &hollyshow_app::AppService,
    settings: &dyn hollyshow_storage_api::SettingsRepo, // pass `&*app.repos().settings`
    src: &impl CapoSource,
    full: bool,
    now_ms: i64,
) -> Result<CapoSyncReport, WireError>
```

Behavior: `app.ensure_unlocked()?` first; `since = None` when `full` else `settings.get("capo.last_sync")`; `fetch_all`; `app.write_library_if(LibraryScope::Songs, |r| r.added + r.updated > 0, || Ok(store_songs(app.repos(), &songs, now_ms)))`; only after that returns `Ok`, `settings.set("capo.last_sync", &server_time)`. Map `CapoError` to `WireError` with codes `capo_unauthorized`, `capo_network`, `capo_protocol`, `capo_url`. Tests (build them like `remote.rs` tests do: `let repos = MemoryStore::repos(); let app = AppService::new(repos.clone(), Arc::new(Engine::default()), Arc::new(DefaultSplitter));`, with settings in `repos.settings`):

- success stores songs, publishes the change, and writes `capo.last_sync` equal to the first page's `server_time`;
- `CapoError::Unauthorized` leaves existing songs intact, returns a `capo_unauthorized` error and does NOT write `capo.last_sync`;
- a `Network` error does not write `capo.last_sync`;
- with service (worship) mode on, `run_sync` returns the `locked` error, never calls the source (the `Fake` panics on any request) and does not touch `capo.last_sync`;
- an incremental run passes the saved `capo.last_sync` as `since`; a full run passes `None`.

- [ ] **Step 2: Run to verify failure**

Run: `cargo test -p hollyshow-desktop capo::tests::run_sync`
Expected: FAIL, `run_sync` not defined.

- [ ] **Step 3: Implement `run_sync` and the commands.**

```rust
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CapoConfig {
    pub url: Option<String>,
    pub connected: bool,
    pub last_sync: Option<String>,
}

fn wire(e: CapoError) -> WireError {
    let code = match e {
        CapoError::Unauthorized => "capo_unauthorized",
        CapoError::Network(_) => "capo_network",
        CapoError::Protocol(_) => "capo_protocol",
        CapoError::BadUrl(_) => "capo_url",
    };
    WireError { code: code.into(), message: e.to_string() }
}

#[tauri::command(async)]
pub fn capo_get_config(state: State<'_, AppState>) -> Result<CapoConfig, WireError> {
    let s = &state.store;
    let get = |k: &str| SettingsRepo::get(&**s, k).map_err(storage_err);
    Ok(CapoConfig {
        url: get("capo.url")?,
        connected: get("capo.token")?.is_some(),
        last_sync: get("capo.last_sync")?,
    })
}

#[tauri::command]
pub async fn capo_connect(
    state: State<'_, AppState>,
    url: String,
    token: String,
) -> Result<CapoSyncReport, WireError> {
    let src = HttpSource::new(&url, &token).map_err(wire)?;
    let inner = state.inner().clone();
    let report = run_sync(&inner.app, &*inner.store, &src, true, now_ms()).await?;
    // Credentials are saved only once they have been proven to work.
    SettingsRepo::set(&*inner.store, "capo.url", url.trim()).map_err(storage_err)?;
    SettingsRepo::set(&*inner.store, "capo.token", token.trim()).map_err(storage_err)?;
    Ok(report)
}

#[tauri::command]
pub async fn capo_sync(state: State<'_, AppState>) -> Result<CapoSyncReport, WireError> {
    let inner = state.inner().clone();
    let (url, token) = saved_credentials(&*inner.store)?;
    let src = HttpSource::new(&url, &token).map_err(wire)?;
    run_sync(&inner.app, &*inner.store, &src, false, now_ms()).await
}

#[tauri::command(async)]
pub fn capo_disconnect(state: State<'_, AppState>) -> Result<(), WireError> {
    for k in ["capo.url", "capo.token", "capo.last_sync"] {
        SettingsRepo::remove(&*state.store, k).map_err(storage_err)?;
    }
    Ok(())
}
```

`saved_credentials` returns `WireError { code: "capo_not_connected", .. }` when url or token is missing. `storage_err` and the `inner`/`store` access must match how `bibles.rs`/`host.rs` do it (they use `state.inner().clone()`, `blocking`, and a `storage` error mapper; reuse those, do not invent new ones). If `run_sync` must run synchronous storage inside an async fn, wrap the sync block in `blocking(...)` like `media_download` does.

Start-up sync: in `lib.rs` `setup`, after the state is managed, spawn a background task (`tauri::async_runtime::spawn`) that, if `capo.token` is set, calls the same logic as `capo_sync` and only logs the outcome (`log::info!` on success, `log::warn!` on error, including `locked`). It must never block start-up or show a dialog.

Wiring: add the four command names to `COMMANDS` in `build.rs`, `"allow-capo-get-config"`, `"allow-capo-connect"`, `"allow-capo-sync"`, `"allow-capo-disconnect"` to `capabilities/default.json`, and `capo::capo_get_config, capo::capo_connect, capo::capo_sync, capo::capo_disconnect` to `generate_handler!` (mirror how `bibles::` and `media::` commands appear). `render-only.json` must NOT get them (outputs only render).

- [ ] **Step 4: Run to verify it passes**

Run: `cargo test -p hollyshow-desktop && cargo clippy --workspace --all-targets -- -D warnings`
Expected: PASS, including `manifest_matches_handler`; clippy clean. Add a test that serializes `CapoConfig` and asserts the JSON has no `token` key.

- [ ] **Step 5: Commit**

```bash
git add apps/desktop/src-tauri
git commit -m "feat(desktop): Capo connect/sync/disconnect commands and start-up sync

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

### Task 9: Frontend API and "Capo" settings tab

**Files:**

- Modify: `apps/desktop/src/api/host.ts` (types, `HostApi`, `HOST_COMMANDS`), `apps/desktop/src/api/hostTauri.ts`, `apps/desktop/src/api/demo/backend.ts`, `apps/desktop/src/operator/settings/SettingsLayout.tsx` (+ the router file that registers the settings routes, find with `grep -rn "LibrarySettings" apps/desktop/src`), the i18n files under `apps/desktop/src/i18n/`.
- Create: `apps/desktop/src/operator/settings/CapoSettings.tsx`, `apps/desktop/src/operator/settings/CapoSettings.test.tsx`

**Interfaces:**

- Consumes: IPC commands from Task 8 (camelCase keys follow `HOST_COMMANDS` convention: `capoGetConfig: "capo_get_config"`, `capoConnect: "capo_connect"`, `capoSync: "capo_sync"`, `capoDisconnect: "capo_disconnect"`).
- Produces:

```ts
export interface CapoConfig { url: string | null; connected: boolean; lastSync: string | null }
export interface CapoSyncReport { added: number; updated: number; skipped: number; failed: [string, string][] }
// HostApi additions
capoGetConfig(): Promise<CapoConfig>;
capoConnect(url: string, token: string): Promise<CapoSyncReport>;
capoSync(): Promise<CapoSyncReport>;
capoDisconnect(): Promise<void>;
```

- [ ] **Step 1: Write the failing component test** (follow the existing settings tests and `test-utils.tsx` for the host mock and i18n). Cases: not connected shows URL and token inputs and a Connect button disabled until both are filled; Connect calls `host.capoConnect(url, token)`, shows a result summary ("N added, M updated"), clears the token field, and switches to the connected view; connected view shows the URL, last sync time, "Sync now" and "Disconnect", and never renders a token; "Sync now" calls `capoSync` and shows the summary; failed songs are listed with their reasons; an error with code `capo_unauthorized` shows the localized "token invalid or revoked" message and `capo_not_connected`/`locked` map to their own messages; Disconnect calls `capoDisconnect` and returns to the form.

- [ ] **Step 2: Run to verify failure**

Run: `pnpm --filter @hollyshow/desktop test -- CapoSettings`
Expected: FAIL, component missing.

- [ ] **Step 3: Implement.** Add the types and four `HostApi` methods in `host.ts`, the `HOST_COMMANDS` entries, `hostTauri.ts` calls in the same `call<…>("name")({ args })` style as `importSongs`, a demo-backend implementation (`capoGetConfig` returns `{ url: null, connected: false, lastSync: null }`, `capoConnect`/`capoSync` return an all-zero report after a short delay, `capoDisconnect` resolves), the `CapoSettings` component using the existing UI kit (`Button`, `Field` from `@hollyshow/ui`; the token input is `type="password"` with `autoComplete="off"`), a `capo` tab in `TABS` (`{ to: "capo", key: "settings.capo.title" }`) and its route, and every i18n key (`settings.capo.*`, in every locale file the repo has; the existing validation script/test will fail on a missing key).

- [ ] **Step 4: Run to verify it passes**

Run: `pnpm --filter @hollyshow/desktop test && pnpm lint && pnpm --filter @hollyshow/desktop typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/desktop
git commit -m "feat(desktop): Capo settings tab (connect, sync now, disconnect)

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

### Task 10: Docs and end-to-end check

**Files:**

- Modify: `docs/ARCHITECTURE.md` (module map: mention `crates/songs` Capo mapper and `apps/desktop/src-tauri/src/capo.rs`; data-flow note that the token lives in a volatile `capo.*` setting), `docs/USER_GUIDE.md` (new "Sincronizar con Capo" section: generate token in Capo, paste URL + token, what gets synced, Capo wins, nothing is deleted), `README.md` (one line in the features list) if the repo lists features there.
- Update: `docs/superpowers/specs/2026-10-13-capo-song-sync-design.md` status to "implemented" and fold in the deviations listed at the top of this plan.

- [ ] **Step 1: Write the docs** (Spanish, matching the surrounding files).

- [ ] **Step 2: Full verification** (this is the evidence step; do not claim success without it)

Run, in `~/code/hollyshow`: `cargo test --workspace && cargo clippy --workspace --all-targets -- -D warnings && pnpm test && pnpm lint`
Run, in `~/code/capo`: `pnpm test && pnpm lint && pnpm typecheck && pnpm i18n:validate`
Expected: all green.

- [ ] **Step 3: Manual end-to-end** with a local Capo: `pnpm supabase start && pnpm dev` in Capo, sign in, create a token in Settings, create two songs (one personal, one in a team) and archive a third. In HollyShow (`pnpm tauri dev`), Settings → Capo, enter `http://localhost:3000` and the token, Connect. Expected: summary shows 2 added; both songs appear in the song list with the `capo` tag and their chords/lyrics; the archived one is absent. Edit a song in Capo, press "Sync now": summary shows 1 updated and the local copy changed. Revoke the token in Capo, press "Sync now": a "token invalid or revoked" message appears and the local songs remain. Enable worship mode and press "Sync now": a locked message appears.

- [ ] **Step 4: Commit**

```bash
git add docs README.md
git commit -m "docs: Capo song sync (architecture, user guide, spec status)

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```
