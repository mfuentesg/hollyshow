# HollyShow Follows Holly Tracks Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** A paired Holly Tracks reports playback and HollyShow moves the projected lyrics with it.

**Architecture:** A new `Source` role sends a full `playback` state over the existing WebSocket. Pure matching and target logic lives in `core`; the follower lives in `AppService` and drives the engine with `GoTo`. UIs poll a `getFollow` query and send follow commands.

**Tech Stack:** Rust, axum, ts-rs, React.

**Spec:** `docs/superpowers/specs/2026-12-27-holly-tracks-follow-design.md` (Parts 2 and 3).

This is plan 2 of 3.

## Global Constraints

- A link failing never changes or blanks the screen.
- `Source` can only report playback: no commands, no queries, no project text.
- A suggestion is never projected by itself; only a saved song link is followed.
- Links live outside `Song` (settings key `follow.links`, JSON). No database migration.
- Follow state is `off`, `following` or `held`. Manual live navigation, Bible, blackout, clear or logo while following sets `held`.
- User-facing strings are Spanish (and English where the file has `en`).
- Frontend tests run with Node 22: `fnm exec --using=v22.21.1 -- pnpm test`. Rust: `cargo +stable`.

## Review Focus

1. A `playback` from a device that is not `Source`: ignored (Task 3).
2. A section repeated in the arrangement: the matching occurrence is chosen, clamped to the last (Task 1).
3. Reconnect on the same section: nothing is sent (Task 3).
4. The linked song was edited and a linked section no longer exists: keep the slide, report `needsReview` (Task 3).
5. Empty `songId`, out-of-range `sectionIndex`, `sectionIndex` null during a count-in: keep the slide (Task 3).

---

### Task 1: Contract types and pure follow logic

**Files:** Create `crates/core/src/follow.rs`, `crates/core/tests/fixtures/playback.json`; modify `crates/core/src/lib.rs`.

**Interfaces (all `camelCase` serde + TS export):**

- `PlaybackPhase { Stopped, Playing, Paused }`
- `PlaybackSection { section_id: String, name: String, kind: String /* "type" on the wire */, start_beat: f64, length_beats: f64 }`
- `PlaybackState { host_id, song_token, song_id, title: String, artist: Option<String>, capo_song_id: Option<String>, phase, setlist_index: Option<u32>, sections: Vec<PlaybackSection>, section_index: Option<u32>, queued_index: Option<u32>, beat: f64, bpm: f64, pass: u32 }`
- `SectionLink` = `{kind:"section", id: SectionId}` | `{kind:"hold"}` | `{kind:"clear"}`
- `SongLink { tracks_song_id: String, song_id: SongId, sections: BTreeMap<String, SectionLink> }`
- `FollowState { Off, Following, Held }`; `FollowProblem { Unlinked, NotInService, UnlinkedSection, NeedsReview }`
- `FollowStatus { state, connected: bool, playback: Option<PlaybackState>, link: Option<SongLink>, suggested_song: Option<SongId>, suggested_sections: BTreeMap<String, SectionId>, problem: Option<FollowProblem> }`
- `suggest_song(title, artist: Option<&str>, &[SongSummary]) -> Option<SongId>`: folded title equal; several → the one whose folded author matches; else `None`.
- `suggest_sections(&[PlaybackSection], &Song) -> BTreeMap<String, SectionId>`: by kind (`instrumental` → `Interlude`, `song` → none) and trailing number of the name, then by folded name against the label.
- `occurrence(sections: &[PlaybackSection], links: &BTreeMap<String, SectionLink>, index: usize) -> usize`: earlier indices linked to the same section id.
- `target_slide(slides: &[Slide], ordered: &[SectionId], section: &SectionId, nth: usize) -> Option<usize>`: slide ids are `{section}:{n}`; slides per occurrence = slides of the section / times it appears in `ordered`; `nth` clamps to the last.

- [ ] Test: the fixture deserializes and re-serializes to the same JSON value.
- [ ] Test: suggestion by number (`Verse 2` → `v2`), by name, instrumental → `x`, ambiguous titles → `None`.
- [ ] Test: `occurrence` and `target_slide` for `[c, v1, c, c]` with two slides per chorus: nth 0/1/9 → first, third-run, last occurrence.
- [ ] `cargo +stable test -p hollyshow-core`; commit `feat(core): playback contract and follow matching`.

### Task 2: Protocol additions

**Files:** `crates/core/src/{protocol.rs,command.rs,reducer.rs}`, `packages/protocol` (regenerated), `apps/desktop/src/api/host.ts` and any exhaustive `Role` switch.

**Interfaces:**

- `Role::Source` — `can_dispatch`/`can_query` false; `sees_full_show`, `sees_preview`, `sees_operations` false.
- `ClientMsg::Playback { playback: PlaybackState }`
- `Command::SetFollow { state: FollowState }`, `Command::SaveSongLink { link: SongLink }` (host-handled; the reducer rejects them like `SetActivePlaylist`)
- `QueryRequest::GetFollow` → `QueryResponse::Follow { status: FollowStatus }`
- Capability `"follow"`.

- [ ] Test: `Source` can dispatch and query nothing; a `Source` view has no preview or operations.
- [ ] `pnpm gen:types`, `cargo +stable test --workspace`, `pnpm typecheck`; commit.

### Task 3: Follower in `AppService`

**Files:** Create `crates/app/src/follow.rs`; modify `crates/app/src/{lib.rs,service.rs}`.

**Interfaces:**

- `AppService::playback(&self, ctx: &ClientCtx, state: PlaybackState)` — no-op unless `ctx.role == Source`.
- `AppService::playback_disconnected(&self, session: &SessionId)`
- Commands and query of Task 2 work through `dispatch`/`query`.

Behaviour: applying happens only when `(song_id, section_index, pass)` differs from what was last applied, or on switching to `following`. Item = first active-playlist song item with the linked song id. `Section` → `GoTo` live; `Clear` → `Clear{on:true}`; `Hold`/missing → nothing. The follower's own session never sets `held`.

- [ ] Tests (using the existing service fixture, a linked song and `Source` ctx): follows a section change; `held` after an operator `Next`; resume applies the current section; non-`Source` ignored; unlinked song, song not in service, deleted section (`needsReview`), null/out-of-range index keep the slide; reconnect on the same section sends nothing (engine version unchanged); links and on/off survive a new `AppService` over the same repos.
- [ ] `cargo +stable test -p hollyshow-app`; commit.

### Task 4: Server routing and pairing

**Files:** `crates/server/src/ws.rs`, pairing role allow-list in `crates/server/src/http.rs` / Tauri `host.rs` if present; `apps/desktop/src/operator/settings/RemoteSettings.tsx`, i18n.

- [ ] Test (in the server's existing socket test style): a `source`-paired client sends `playback` and `getFollow` from the operator shows it; closing the socket flips `connected` to false.
- [ ] Route `ClientMsg::Playback` to `service.playback` on the blocking pool; call `playback_disconnected` when a `Source` session ends. Offer role "Holly Tracks" (`source`) in remote settings.
- [ ] Commit.

### Task 5: Desktop follow page

**Files:** Create `apps/desktop/src/operator/settings/FollowSettings.tsx` (+ test); register it beside `CapoSettings`; i18n; demo backend.

Shows connection, Tracks song and section, state with Follow / Hold / Resume / Off, the problem in words, and the link editor: song picker (preselected with the suggestion) and one select per Tracks section (HollyShow sections, "Sin letra: mantener", "Sin letra: limpiar"), prefilled with saved or suggested values, plus Save. Polls `getFollow` every second while open.

- [ ] Tests: suggestion is prefilled but not saved until Save; Hold sends `setFollow held`.
- [ ] Commit.

### Task 6: Web remote controls and docs

**Files:** `apps/remote/src/ui/Operator.tsx` (+ test), i18n; `docs/USER_GUIDE.md`, `docs/ARCHITECTURE.md`.

In the slides tab: when follow is not `off`, a bar with state and Hold/Resume; and section chips of the live song that send `goTo` to each section run's first slide.

- [ ] Tests: the bar appears only when following or held; a chip sends `goTo` with the right index.
- [ ] Full checks: `cargo +stable clippy --workspace --all-targets -- -D warnings`, `cargo +stable test --workspace`, `pnpm typecheck`, `pnpm test`; commit.
