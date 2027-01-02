# Title Slide and Self-Resuming Follow Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every song starts on a slide with its title, and following Holly Tracks comes back by itself after a song was driven by hand.

**Architecture:** The app layer adds the title slide when it builds the show, so the splitter and the song editor are untouched. The follower shows that slide during the unsung parts before the first sung one, and remembers whether a hold was asked for (pause) or caused by a manual change.

**Tech Stack:** Rust (`crates/app`, `cargo test`), TypeScript demo backend (`apps/desktop`, vitest).

**Spec:** `docs/superpowers/specs/2027-01-01-quick-show-design.md`, sections 3, 4 and 5. Sections 1 and 2 (Capo setlists, «En pantalla hoy») get their own plans.

## Global Constraints

- The title slide shows only the song's title (`Song.title`), with the song's theme. No author.
- Only song items get one; a song with no slides gets none.
- Later instrumentals and endings stay blank.
- A part the operator set to «Limpiar» or «Mantener» by hand is respected.
- Bible, Black, No text, Logo, and an explicit pause keep following paused.
- Update `docs/USER_GUIDE.md` and `docs/ARCHITECTURE.md`.
- **Before starting:** `crates/app/src/service/follow.rs`, `crates/core/src/follow.rs`, both docs and the demo backend already have uncommitted changes. Do not fold them into these commits: they are committed or set aside first, as the user decides.

## Review Focus

1. A musician presses «Siguiente» during the intro, before singing: the first lyrics show and following holds until the next song (test in Task 2).
2. A session saved before this change restores a slide index that now points one slide earlier: the saved slide must still be shown (test in Task 1).
3. The player starts a song in the middle (jump to a chorus): no title, lyrics at once (test in Task 2).
4. Following was paused with the Pause button and the app restarted: still paused when the next song starts (test in Task 3).
5. A slide corrected with «Corregir diapositiva» stays on the same slide after the show is rebuilt (test in Task 1).

---

### Task 1: Title slide in the show

**Files:**

- Modify: `crates/app/src/show.rs` (song branch of `slides_for`, tests at the bottom)
- Modify: `apps/desktop/src/api/demo/backend.ts` (song branch of the show builder)
- Fix indices in tests: `crates/app/src/service.rs`, `crates/app/src/service/follow.rs`, demo and e2e tests that count slides

**Interfaces:**

- Produces: `pub(crate) const TITLE_SLIDE_ID: &str = "#title:0";` in `show.rs`. Slide 0 of a song item: `kind: Lyrics`, `label: None`, `lines: [title]`, `chart: [title]`, `theme_id` from the song (item theme still wins), `size_group: None`.

- [ ] **Step 1: Write the failing tests** in `show.rs`

```rust
#[test]
fn a_song_starts_on_its_title() {
    // "s1" with lyrics "uno", through build_show
    assert_eq!(slides[0].id.as_str(), TITLE_SLIDE_ID);
    assert_eq!(slides[0].lines, ["s1"]);
    assert_eq!(slides[0].label, None);
    assert_eq!(slides[1].lines, ["uno"]);
}

#[test]
fn a_song_without_slides_has_no_title() {
    // lyrics ""
    assert!(slides.is_empty());
}
```

In `service.rs`, beside the existing restore and reflow tests: `a_saved_slide_survives_the_title` (a `session.v1` whose cue carries slide «uno» at index 0 restores with «uno» on screen) and `a_corrected_slide_stays_corrected` (correct slide 1, rebuild, slide 1 keeps the correction and slide 0 is the title).

- [ ] **Step 2: Run** `cargo test -p hollyshow-app`. Expected: the new tests FAIL.
- [ ] **Step 3: Insert the title slide** in `slides_for`. For the restore test, check how `Restore` resolves a cue: if it goes by index, match the saved `slide.id` first and fall back to the index.
- [ ] **Step 4: Run** `cargo test -p hollyshow-app`. Fix the other failures by changing slide indices and counts only; the words asserted stay the same. Expected: PASS.
- [ ] **Step 5: Mirror it in the demo backend** (same id, fields and rule), then run `pnpm --filter desktop test`. Expected: PASS after the same kind of index fixes.
- [ ] **Step 6: Commit** `feat: every song starts on a slide with its title`

### Task 2: The title holds the intro when following

**Files:**

- Modify: `crates/app/src/service/follow.rs` (`Follower::plan`, tests)

**Interfaces:**

- Consumes: `TITLE_SLIDE_ID` (Task 1).
- Produces: `plan` returns `Action::GoTo(item, 0..1)` for a leading unsung part. Signature unchanged.

- [ ] **Step 1: Write the failing tests.** Add a helper `with_intro(index: Option<u32>) -> PlaybackState`: `playing(index)` with a part `("I", "intro")` put first.

```rust
#[test]
fn the_title_holds_the_intro() {
    // follow "s1" at with_intro(Some(0))
    assert_eq!(live(&app).as_deref(), Some("s1 title as built by the fixture"));
    app.playback(&source(), with_intro(Some(1)));
    assert_eq!(live(&app).as_deref(), Some("verso"));
}
```

Also:

- `a_song_that_opens_singing_goes_to_the_words`: `playing(Some(0))` shows `"verso"`.
- `starting_in_the_middle_shows_no_title`: `with_intro(Some(2))` shows `"coro"`.
- `a_later_instrumental_is_blank`: intro, verse, then a part `("S", "instrumental")`: the view is clear.
- `an_intro_cleared_by_hand_stays_blank`: saved link with `I -> SectionLink::Clear`: the view is clear.
- `an_intro_with_words_shows_them`: `I` linked to a section that has lyrics shows those lyrics.
- `next_during_the_intro_goes_to_the_words_and_holds`: after `next`, live is `"verso"` and the state is `Held`.

- [ ] **Step 2: Run** `cargo test -p hollyshow-app follow`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement** in `plan`. A part is leading when `sections[..=index]` are all `!is_sung(&kind)`. For a leading part that is not in `follower.by_hand[tracks_song_id]`, and whose link is none, `Hold`, `Clear`, or a section with no slides: return `GoTo(item, 0..1)` if the item's slide 0 has `TITLE_SLIDE_ID`. If the song is not in the service, keep today's behaviour.
- [ ] **Step 4: Run** `cargo test -p hollyshow-app`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: the title stays up until the singing starts`

### Task 3: Following comes back on the next song

**Files:**

- Modify: `crates/app/src/service/follow.rs` (`Follower`, `load`, `saved_state`, `set_follow`, `hold`, `begin_song`, tests)
- Modify: `docs/USER_GUIDE.md` («Seguir a Holly Tracks»), `docs/ARCHITECTURE.md`

**Interfaces:**

- Produces: `Follower.paused: bool`, true only after `Command::SetFollow { state: Held }`; saved under the same setting as `"paused"` (`"held"` stays for a manual change). `FollowState` and the protocol do not change.

- [ ] **Step 1: Write the failing tests.** Add song `s2` to the playlist inside a helper, with a second playback `song_id: "T2"` linked to `s1` and the manual song being `s2`.

```rust
#[test]
fn the_next_song_takes_over_from_one_driven_by_hand() {
    // following "T"; GoTo a lyrics slide of s2 → Held
    // playback: "T2" starts at its first part
    assert_eq!(status(&app).state, FollowState::Following);
}
```

Also, each ending in `Held` after `"T2"` starts: `a_pause_stays_paused` (`SetFollow Held`, then restart the app with the same store), `the_bible_stays_up`, and `black_stays_up` (`Blackout on`, then `Next`).

- [ ] **Step 2: Run** `cargo test -p hollyshow-app follow`. Expected: the first test FAILS, the others PASS.
- [ ] **Step 3: Implement.** In `begin_song`, replace «the live item is this song» with: state is `Held`, not `paused`, not `covered`, the view has no blackout, clear or logo, and the live slide's kind is `Lyrics`.
- [ ] **Step 4: Run** `cargo test --workspace`. Expected: PASS.
- [ ] **Step 5: Update the docs.** In the guide: the title slide, that a manual change pauses only until the next song starts, and what keeps it paused. In the guide's editor section, «Proyectar» shows the title.
- [ ] **Step 6: Check in the running app** (`pnpm dev`): the ribbon shows the title block first with no broken label, the projector shows the title large, «Siguiente» goes to the lyrics, and the stage view shows it. Update the design canvas to match.
- [ ] **Step 7: Commit** `feat: following resumes when the next song starts`
