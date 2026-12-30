# Follow Capo's Song Parts Implementation Plan

**Closed 2026-12-29:** implemented, merged and installed. Real rehearsal still pending (`docs/PENDIENTES.md`).

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** HollyShow imports Capo's `sections` and `order`, links a player's sections to them by name, keeps following while the operator pages inside a part, and shows lyrics shortly before a part starts.

**Architecture:** The importer builds the `Song` straight from Capo's parts, so no ChordPro is read for Capo songs that send them. The follower resolves `capoSection` by name over the saved link, and gets a clock: each playback message sets a deadline that a 100 ms desktop ticker fires.

**Tech Stack:** Rust (crates songs, core, app; Tauri 2), React + TypeScript, ts-rs bindings.

**Spec:** `docs/superpowers/specs/2026-12-29-lyrics-sync-design.md` (step 2)

## Global Constraints

- Without `sections` from Capo, import as today. Without `capoSection` or `nextIndex` from the player, follow as today.
- A part with empty `lyrics` gets its own slide reading `Instrumental`.
- Lead time: default 1500 ms, range 0 to 3000 ms, adjustable in Ajustes > Seguir a Holly Tracks.
- HollyShow anticipates only when the player says what comes next (`nextIndex`): never a guess. Until Holly Tracks sends it (step 3), lyrics change on the beat as today.
- New protocol fields are optional (`#[serde(default)]`); the fixture `crates/core/tests/fixtures/playback.json` stays readable by the current player.
- UI strings in `apps/desktop/src/i18n/{es,en}.json`; any UI change updates its boards on the design canvas (`docs/DESIGN_SYNC.md`).
- Branch `feat/follow-capo-parts` from `main`. UI tests need `NODE_OPTIONS=--no-experimental-webstorage`.

## Review Focus

- A Capo answer with `sections` but an `order` naming a missing part, or no `order`: the song still imports, in written order.
- A looping part: no early jump to the following part.
- Operator pressed Black or picked another item while a deadline was pending: nothing moves.
- Tempo 0, negative or missing: no deadline, no panic.
- The last part of a song: nothing is anticipated.

---

### Task 1: Import Capo's parts

**Files:**

- Modify: `crates/songs/src/capo.rs`
- Modify: `apps/desktop/src-tauri/src/capo.rs` (`IMPORTER_VERSION` `"4"` → `"5"`)

**Interfaces:**

- Produces: `CapoSong.sections: Vec<CapoSection { name, kind, lyrics }>`, `CapoSong.order: Vec<String>` (both `#[serde(default)]`). Section id `p:{name}`, label `name`, one arrangement with id `capo`.

- [x] **Step 1: Write the failing tests** (in the existing test module; add `sections: vec![], order: vec![]` to the `capo()` helper)

```rust
fn part(name: &str, kind: &str, lyrics: &str) -> CapoSection {
    CapoSection { name: name.into(), kind: kind.into(), lyrics: lyrics.into() }
}

#[test]
fn capo_parts_are_used_as_sent() {
    let mut c = capo("p", "Partes", Some("[G]nada que ver"));
    c.sections = vec![part("Intro", "intro", ""), part("Coro", "chorus", "la"), part("Pre-coro", "preChorus", "le")];
    c.order = vec!["Intro".into(), "Coro".into(), "Pre-coro".into(), "Coro".into()];
    let s = song(&c, 1).unwrap();
    assert_eq!(s.sections.iter().map(|x| (x.label.as_str(), x.kind, x.lyrics.as_str())).collect::<Vec<_>>(), [
        ("Intro", SectionKind::Intro, "Instrumental"),
        ("Coro", SectionKind::Chorus, "la"),
        ("Pre-coro", SectionKind::PreChorus, "le"),
    ]);
    let played: Vec<_> = s.ordered_sections(None).iter().map(|x| x.label.clone()).collect();
    assert_eq!(played, ["Intro", "Coro", "Pre-coro", "Coro"]);
}

#[test]
fn an_order_that_names_nothing_falls_back_to_the_written_one() {
    let mut c = capo("p", "Partes", Some("x"));
    c.sections = vec![part("Coro", "chorus", "la"), part("Raro", "nuevo", "lo")];
    c.order = vec!["Otro".into()];
    let s = song(&c, 1).unwrap();
    assert_eq!(s.ordered_sections(None).len(), 2);
    assert_eq!(s.sections[1].kind, SectionKind::Other);
}
```

- [x] **Step 2:** `cargo test -p hollyshow-songs capo` — Expected: compile error, `CapoSection` not found.
- [x] **Step 3:** When `c.sections` is not empty, build the `Song` from it (skipping the ChordPro importer and the chord clean-up); unknown names in `order` are dropped, an empty result means written order. Title, key, tags and timestamps apply to both paths, so move them after the branch. A song with parts but no `lyrics` still imports.
- [x] **Step 4:** `cargo test -p hollyshow-songs && cargo test -p hollyshow-desktop capo` — Expected: PASS.
- [x] **Step 5: Commit** `feat: import a song's parts as Capo sends them`

### Task 2: Link by Capo part name

**Files:**

- Modify: `crates/core/src/follow.rs`, `crates/app/src/service/follow.rs`
- Modify: `crates/core/tests/fixtures/playback.json` (add `"capoSection": "Coro"` to one section and `"nextIndex": 1`), generated bindings

**Interfaces:**

- Produces: `PlaybackSection.capo_section: Option<String>`, `PlaybackState.next_index: Option<u32>`; `pub fn capo_links(sections: &[PlaybackSection], song: &Song) -> BTreeMap<String, SectionLink>` in core (case-insensitive match of `capo_section` against `Section.label`).

- [x] **Step 1: Write the failing test** (in `service/follow.rs` tests; `playing()` gains the two fields as `None`)

```rust
#[test]
fn the_players_capo_part_wins_over_the_saved_link() {
    let app = app(&store());
    let mut state = playing(Some(0));
    state.song_id = "T".into();
    state.sections[0].capo_section = Some("coro".into());
    app.playback(&source(), state);
    follow(&app, "s1"); // saved link says V -> Verso
    assert_eq!(live(&app).as_deref(), Some("coro"));
    assert_eq!(status(&app).link.unwrap().sections["V"], SectionLink::Section { id: SectionId::new("c") });
    assert_eq!(status(&app).problem, None);
}
```

- [x] **Step 2:** `cargo test -p hollyshow-app follow` — Expected: compile error, no field `capo_section`.
- [x] **Step 3:** One helper in `service/follow.rs`, `effective_link(&Follower, &PlaybackState) -> Option<SongLink>`: the saved link with `capo_links` laid over it; used by `plan` and `follow_status`. A section resolved by name skips `changed_since_linked`. `suggest_sections` tries `capo_section` first.
- [x] **Step 4:** `cargo test -p hollyshow-core -p hollyshow-app` — Expected: PASS (includes the fixture round trip).
- [x] **Step 5: Commit** `feat: link a player's sections to Capo parts by name`

### Task 3: Paging inside the playing part keeps following

**Files:**

- Modify: `crates/app/src/service.rs:192`, `crates/app/src/service/follow.rs`

**Interfaces:**

- Produces: `Follower.showing: Option<(ItemId, Range<usize>)>`, set whenever the follower applies or confirms a part; `fn stays_in_part(&self, cmd: &Command) -> bool`.

- [x] **Step 1: Write the failing test** (the fixture's `Verso 1` is two slides: `verso`, `verso dos`)

```rust
#[test]
fn paging_inside_the_playing_part_keeps_following() {
    let app = app(&store());
    app.playback(&source(), playing(Some(0)));
    follow(&app, "s1");
    next(&app);
    assert_eq!(live(&app).as_deref(), Some("verso dos"));
    assert_eq!(status(&app).state, FollowState::Following);
    next(&app); // leaves the part
    assert_eq!(status(&app).state, FollowState::Held);
}
```

- [x] **Step 2:** `cargo test -p hollyshow-app paging_inside` — Expected: FAIL, state is `Held` after the first `next`.
- [x] **Step 3:** For `Next`/`Prev` only: following, the live item and slide inside `showing`, and the neighbour index inside it too → do not take over. Black, Clear and Logo still do.
- [x] **Step 4:** `cargo test -p hollyshow-app` — Expected: PASS.
- [x] **Step 5: Commit** `fix: paging inside the playing part no longer pauses following`

### Task 4: Lyrics lead the music

**Files:**

- Modify: `crates/app/src/service/follow.rs`, `crates/app/src/service.rs`, `crates/core/src/{command,follow}.rs`
- Modify: `apps/desktop/src-tauri/src/lib.rs` (a thread calling `follow_tick` every 100 ms, beside `sync_on_start`)

**Interfaces:**

- Produces: `AppService::playback_at(&self, ctx, state, now_ms: i64)` (`playback` calls it with the clock); `AppService::follow_tick(&self, now_ms: i64)`; `Command::SetFollowLead { ms: u32 }` (Operator only, clamped to 3000, key `follow.leadMs`); `FollowStatus.lead_ms: u32` (1500 when unset).

- [x] **Step 1: Write the failing tests** (16 beats at 60 bpm = 16 s; lead 1.5 s → due at 14 500 ms)

```rust
fn looping_or_next(next: Option<u32>) -> PlaybackState {
    let mut s = playing(Some(0));
    s.bpm = 60.0;
    s.next_index = next;
    s
}

#[test]
fn the_next_part_shows_before_it_starts() {
    let app = app(&store());
    app.playback_at(&source(), looping_or_next(Some(1)), 0);
    follow(&app, "s1");
    app.follow_tick(14_400);
    assert_eq!(live(&app).as_deref(), Some("verso"));
    app.follow_tick(14_500);
    assert_eq!(live(&app).as_deref(), Some("coro"));
    assert_eq!(status(&app).state, FollowState::Following);
}

#[test]
fn nothing_is_guessed_or_moved_behind_the_operators_back() {
    for state in [looping_or_next(None), looping_or_next(Some(0)), { let mut s = looping_or_next(Some(1)); s.bpm = 0.0; s }] {
        let app = app(&store());
        app.playback_at(&source(), state, 0);
        follow(&app, "s1");
        app.follow_tick(60_000);
        assert_eq!(live(&app).as_deref(), Some("verso"));
    }
    let app = app(&store());
    app.playback_at(&source(), looping_or_next(Some(1)), 0);
    follow(&app, "s1");
    run(&app, Command::Blackout { on: true });
    app.follow_tick(60_000);
    assert_eq!(live(&app).as_deref(), Some("verso"));
}

#[test]
fn a_change_of_plans_after_leading_goes_back() {
    let app = app(&store());
    app.playback_at(&source(), looping_or_next(Some(1)), 0);
    follow(&app, "s1");
    app.follow_tick(15_000);
    app.playback_at(&source(), looping_or_next(Some(0)), 15_100);
    assert_eq!(live(&app).as_deref(), Some("verso"));
}
```

- [x] **Step 2:** `cargo test -p hollyshow-app follow` — Expected: compile error, `playback_at` not found.
- [x] **Step 3:** On each playing message: `due = now + (start_beat + length_beats - beat) / bpm * 60_000 - lead`, only if `bpm > 0`, `next_index` is a section other than none, and lead > 0. `follow_tick` takes a due deadline once and runs `plan` on a copy of the playback with `section_index = next_index`, without touching `applied`. Store the anticipated index in `Follower.ahead`; a message whose `next_index` differs clears `applied` so the current part shows again. Pause, hold, off and disconnect drop the deadline. A loop (`next_index == section_index`) shows nothing early: the restart is handled by `pass`.
- [x] **Step 4:** `cargo test -p hollyshow-app -p hollyshow-core && cargo clippy --workspace --all-targets -- -D warnings` — Expected: PASS.
- [x] **Step 5: Commit** `feat: show a part's lyrics shortly before it starts`

### Task 5: Setting, design and docs

**Files:**

- Modify: `apps/desktop/src/operator/settings/FollowSettings.tsx`, `apps/desktop/src/api/demo/backend.ts`, `apps/desktop/src/i18n/{es,en}.json`
- Test: `apps/desktop/src/operator/settings/FollowSettings.test.tsx` (create)
- Modify: `docs/USER_GUIDE.md`, `docs/ARCHITECTURE.md`, the follow-settings board on the design canvas

**Interfaces:**

- Consumes: `SetFollowLead`, `FollowStatus.leadMs` (Task 4).

- [x] **Step 1: Write the failing test**

```tsx
it("changes how long before a part its lyrics appear", async () => {
  const user = userEvent.setup();
  const { backend } = renderApp("/operator/settings/tracks");
  const lead = await screen.findByRole("combobox", { name: "Adelantar la letra" });
  expect(lead).toHaveValue("1500");
  await user.selectOptions(lead, "2000");
  expect(backend.follow.leadMs).toBe(2000);
});
```

- [x] **Step 2:** `NODE_OPTIONS=--no-experimental-webstorage pnpm --filter desktop test FollowSettings` — Expected: FAIL, no such combobox.
- [x] **Step 3:** A `Select` in the status card with 0, 1000, 1500, 2000, 3000. Copy, es: `Adelantar la letra` / `No`, `1 s`, `1,5 s`, `2 s`, `3 s`; en: `Show lyrics early` / `Off`, `1 s`, `1.5 s`, `2 s`, `3 s`. Hint: `Necesita que Holly Tracks avise qué parte viene.` / `Needs Holly Tracks to say which part comes next.`
- [x] **Step 4:** `NODE_OPTIONS=--no-experimental-webstorage pnpm test && pnpm typecheck && pnpm lint` — Expected: PASS. Look at the screen in the dev server and update its board; guide: instrumental slide, paging inside a part, lead time.
- [x] **Step 5: Commit** `feat: choose how early lyrics appear`
