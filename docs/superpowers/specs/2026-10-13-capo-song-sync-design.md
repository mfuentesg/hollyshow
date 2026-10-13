# Capo song sync: design

Date: 2026-10-13
Status: implemented (see plan for deviations). Verified by automated tests (cargo, vitest, jest); the manual GUI end-to-end (Tauri window plus a local Capo) has not been performed.

## Goal

HollyShow pre-loads every song a user can see in their Capo library (`~/code/capo`) into its local song library, so
the songs are searchable, can go on playlists, and work offline during a service. Capo stays the source of truth for
this content. HollyShow keeps a local copy and refreshes it on demand and at startup.

## Decisions (agreed with the user)

| Topic           | Decision                                                                                                   |
| --------------- | ---------------------------------------------------------------------------------------------------------- |
| Access          | New read-only HTTP endpoint in Capo; HollyShow fetches over HTTPS. No direct Supabase access from the app. |
| Auth            | Personal API token, generated in Capo settings, revocable, stored hashed.                                  |
| Scope           | Everything the token's user can see: personal songs plus songs of every team they belong to.               |
| Conflict policy | Capo wins on re-sync (local edits to a synced song are overwritten).                                       |
| Removals        | Songs archived or deleted in Capo are NOT deleted locally; they simply stop updating.                      |

Out of scope (YAGNI): picking scopes per team, two-way sync (pushing to Capo), deleting local songs on remote removal,
syncing playlists, per-song conflict resolution UI.

## 1. Capo side (`~/code/capo`)

### 1.1 Token storage

New Supabase migration creating `api_tokens`:

- `id uuid pk`, `user_id uuid` (FK to the auth user), `name text`, `token_hash text unique` (SHA-256 of the token),
  `created_at`, `last_used_at`, `revoked_at`.
- RLS: a user can select, insert and update (revoke) only their own rows. The hash is never returned to clients.
- Token format: `capo_` + 32 random bytes, base64url. Generated server-side; the plaintext is shown once at creation.

### 1.2 Token management UI

A section in Capo's settings feature (`features/settings`): list tokens (name, created, last used), create a token
(shows plaintext once with a copy button), revoke a token. It follows Capo's FBA rules: public API through
`features/settings/index.ts`, server actions in `api/`, i18n strings validated by `pnpm i18n:validate`.

### 1.3 Export endpoint

`GET /api/v1/songs?updated_since=<ISO8601>&cursor=<opaque>&limit=<n, default 200, max 500>`

- Auth: `Authorization: Bearer <token>`. Missing, unknown or revoked token returns 401 with a generic message
  (no distinction, to avoid token probing). Updates `last_used_at`.
- Response:

  ```json
  {
    "songs": [
      {
        "id": "uuid",
        "title": "...",
        "artist": "...",
        "content": "<ChordPro text>",
        "key": "G",
        "bpm": 120,
        "tags": ["..."],
        "archived": false,
        "updated_at": "ISO8601"
      }
    ],
    "next_cursor": "opaque | null",
    "server_time": "ISO8601"
  }
  ```

- Ordering: `(updated_at, id)` ascending, so the cursor is stable and `updated_since` is inclusive of the last seen
  timestamp (HollyShow re-upserts harmlessly).
- Visibility: a SECURITY DEFINER SQL function resolves the token hash to a user and returns only songs the user can see
  (personal plus team songs), mirroring the existing songs RLS policies. The plan step must read those policies and
  reuse the same predicate rather than reinventing it. Archived songs are included with `archived: true` so the client
  can decide; HollyShow ignores archived songs on first load and keeps already-synced ones untouched.
- `proxy.ts` is updated so `/api/v1/*` skips the cookie-session check and is protected by the token check in the route
  handler instead (fail closed: a handler error returns 401/500, never data).
- Rate limit: reuse Capo's existing rate-limiting approach if present (the CifraClub importer has one); otherwise a
  simple per-token limit.

### 1.4 Capo tests (Jest)

Token hash/verify and generation; route auth (missing, bad, revoked, valid); pagination and `updated_since`; visibility
(own, team member, non-member, archived). Coverage thresholds follow the repo's enforced config.

## 2. HollyShow side

### 2.1 Placement

A new use case module in `crates/app` (e.g. `capo_sync.rs`), reached through `AppService` like every other write path.
Desktop and the remote never talk to storage directly (ARCHITECTURE section 1). HTTP uses the workspace `reqwest`
(rustls). It deliberately does NOT reuse the `crates/media` public-only DNS resolver, because that blocks `localhost`
and private hosts, which would break syncing from a local or LAN Capo. Instead: https required except for loopback and
private addresses, redirects limited, request timeout, bounded response size.

### 2.2 Flow

1. Read settings `capo.url`, `capo.token`, `capo.last_sync` (settings table, same mechanism as `session.v1`).
   Token storage: if the app already has an OS keychain facility, use it; otherwise store in settings and document the
   trade-off. The plan step decides after inspecting the desktop shell.
2. Page through `GET /api/v1/songs` with `updated_since = last_sync` (none on first run), following `next_cursor`.
3. For each song with `archived == false`: parse `content` with the existing `ChordProImporter`, then overlay Capo
   metadata (title, artist as author, key, bpm, tags plus a `capo` tag).
4. Song id: deterministic from the Capo UUID (e.g. UUID v5 or a `capo:<uuid>` string mapped to `SongId`, matching how
   `SongId` is defined) so a re-sync upserts in place and never duplicates.
5. Persist each page inside `AppService::write_library`, then call `library_changed(songs)` once at the end of the run.
6. Save `capo.last_sync` = the response's `server_time` from the first page of the run, only after the run succeeds, so
   a failed run is retried from the same point.

A song that fails to parse or save is recorded in a per-song report and skipped; the run continues.

### 2.3 Triggers

- First successful connection (URL and token saved and verified): full sync automatically. This is the "pre-load".
- App start: incremental sync in the background when online. Failure is silent apart from a status line.
- "Sync now" button in settings: forces an incremental sync.
- Worship (locked) mode: `write_library` rejects with `locked`; the run is skipped and retried on the next trigger.
  Sync never blocks or delays the live show.

### 2.4 UI

Settings section "Capo": URL field, token field, Connect / Sync now / Disconnect, last sync time, and a result summary
(added, updated, skipped, failed with per-song reasons). New IPC commands for the desktop shell are added to the ACL
permissions (as in commit f41203c) and mirrored in `apps/desktop/src/api/tauri.ts`. Types shared with the frontend are
defined in `hollyshow-core` with `#[ts(export)]` and generated with `pnpm gen:types`.

### 2.5 Errors

| Case                      | Behavior                                                                        |
| ------------------------- | ------------------------------------------------------------------------------- |
| 401 from Capo             | Report "token invalid or revoked"; keep existing songs; do not retry in a loop. |
| Network or timeout        | Report offline; keep existing songs; retry at next trigger.                     |
| Malformed song            | Skip that song, include in report, continue.                                    |
| Malformed response/paging | Abort the run without updating `last_sync`.                                     |

### 2.6 HollyShow tests

Rust tests against a mock HTTP server (the server crate already has test infrastructure): paging, `updated_since`,
idempotent upsert (run twice, same song count), archived skipped, per-song failure isolation, 401 handling, locked-mode
skip, and that `last_sync` only advances on success. Frontend: a component test for the settings section if the repo's
pattern covers it, plus the existing e2e style where practical.

## 3. Cross-repo contract

The JSON shape in section 1.3 is the contract. It is versioned by the `/api/v1/` path. HollyShow ignores unknown fields
so Capo can add fields without breaking it.

## 4. Open items for the implementation plan

- Exact Capo songs RLS predicate to mirror in the SQL function.
- Whether Capo `content` is always full ChordPro or can contain Capo-specific directives the HollyShow importer
  mishandles (verify against real data and the CifraClub-derived songs).
- Token storage mechanism in the desktop shell (keychain vs settings).
- Mapping Capo's single `content` into HollyShow sections and arrangements, including whether chords are preserved.
- Whether the work is delivered as two independent PRs (Capo endpoint first, HollyShow importer second).

## Deviations

Mirrors "Deviations from the spec" in `docs/superpowers/plans/2026-10-13-capo-song-sync.md`, plus two notes:

- `proxy.ts` in Capo only matches `/`, `/login`, `/dashboard/*` and the invitation path, so `/api/v1/*` is not intercepted. No `proxy.ts` change was needed.
- Sync lives in the desktop shell (`apps/desktop/src-tauri/src/capo.rs`), not `crates/app`: `crates/app` has no HTTP client and network features (`bibles.rs`, `media.rs`) already live in the shell. Writes still go through `AppService::write_library_if`, so the locked-mode gate and `library_changed` are unchanged.
- Capo's song column is `lyrics` (ChordPro text) and visibility is `status`: `draft | published | archived`. HollyShow syncs `published` songs only; the endpoint returns `status` so the client decides.
- Rate limiting is dropped: tokens are revocable, results are paged and capped at 500, and Capo has no shared limiter to reuse.
- HollyShow stores the token in the settings table under a `capo.` key and adds that prefix to `is_volatile` so library exports never carry it. No keychain facility exists in the shell.
- The token management UI (Configuración > API in Capo) is exported by Capo through `features/api-tokens/client.ts` (FBA: consumers import only via `@/features/api-tokens`).
- The settings key prefix `capo.` is reserved in `is_reserved()` (`host.rs`), so the generic `get_setting`/`set_setting` commands cannot read the token or redirect the URL/cursor.
- Frontend TypeScript types for the Capo commands are hand-written in `apps/desktop/src/api/host.ts` rather than generated with ts-rs (spec 2.4), consistent with `SongImportResult`.
- The start-up sync only logs; there is no status line (spec 2.3). The "Última sincronización" time in settings is the only visible signal.
- Capo's SQL visibility rules (own + team songs, tag visibility, revoked tokens) are verified manually on a scratch Postgres, not by automated SQL tests (spec 1.4).
- Incremental syncs overlap by 5 minutes: `updated_since` is the stored `capo.last_sync` minus 5 minutes (an unparseable stored value triggers a full sync). Capo's `updated_at` is the transaction start, so a late commit could otherwise be missed. Upserts are idempotent and `updated_since` is inclusive; the cost is some songs re-saved and reported as updated. The stored `last_sync` stays the first page's `server_time`.
