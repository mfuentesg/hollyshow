# Capo Directives Import and Windows Verification Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** HollyShow imports Capo's section directives and attributes faithfully, and is tested on Windows.

**Architecture:** Extend `ChordProImporter` to collect sections and a list of play steps, resolving `repeat` when the song is finished. Capo sync forces one full re-import when the importer version changes. CI gains a Windows job.

**Tech Stack:** Rust 1.85, Tauri 2, React/TypeScript, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-27-holly-tracks-follow-design.md` (Part 1 and Windows). Capo's behaviour: `../capo/features/lyrics-editor/utils/song-pipeline.ts`.

This is plan 1 of 3. Plan 2: playback contract and following in HollyShow. Plan 3: publisher in Holly Tracks.

## Global Constraints

- Section values: `Name[, count][, flags][, label: X][, transpose: N]`; the name may be quoted.
- Flags: `attention skip forte piano vamp tag break inline label`.
- Count and volta pass are capped at 16. Transpose is reduced modulo 12.
- `rust-version = "1.85"`; CI uses `RUSTFLAGS="-D warnings"`; importers never panic on bad input.
- HollyShow must work on Windows 10/11 x64.
- User-facing strings are Spanish, without new dependencies.

## Review Focus

1. A `repeat` that names a section defined later, or in different case, accents or quotes: it still resolves (Task 2).
2. A section with no end directive before the next start or a `repeat`: closed there, nothing lost (Task 1).
3. Unknown directives such as `{define: ...}` or `{note: ...}` inside a section: do not split it (Task 1).
4. Huge or nonsense numbers (`{repeat: Coro, 999999}`, `transpose: 99999999999`): capped or ignored (Task 2).
5. CRLF files written on Windows: same result as LF (Task 5).

---

### Task 1: Section directives and attribute values

**Files:**

- Modify: `crates/songs/src/chordpro.rs`, `crates/songs/src/common.rs`
- Test: the `tests` module in `chordpro.rs`

**Interfaces:**

- Produces, in `common.rs`:
  `pub(crate) struct SectionValue { pub name: String, pub count: u32, pub label: Option<String>, pub transpose: i32, pub inline: bool }`
  and `pub(crate) fn parse_section_value(raw: &str) -> SectionValue` (count defaults to 1).

- [ ] **Step 1: Write failing tests**

```rust
fn seq(s: &Song) -> Vec<String> {
    s.arrangements.first().map_or_else(
        || s.sections.iter().map(|x| x.id.as_str().to_owned()).collect(),
        |a| a.sequence.iter().map(|i| i.as_str().to_owned()).collect(),
    )
}

#[test]
fn capo_shorthands_make_typed_sections() {
    let s = &import("{soi}\na\n{eoi}\n{sopc}\nb\n{eopc}\n{start_of_pre_chorus}\nc\n{end_of_pre_chorus}\n{soo}\nd\n{eoo}\n")[0];
    let kinds: Vec<_> = s.sections.iter().map(|x| x.kind).collect();
    assert_eq!(kinds, [Intro, PreChorus, PreChorus, Outro]);
}

#[test]
fn values_carry_name_count_label_and_transpose() {
    let s = &import("{sov: \"Verse 2\", 2, forte}\n[G]a\n{eov}\n{soc: Coro, label: Gran coro}\nb\n{eoc}\n{sov: Vamp, vamp, transpose: 2}\n[G]c\n{eov}\n")[0];
    let labels: Vec<_> = s.sections.iter().map(|x| x.label.as_str()).collect();
    assert_eq!(labels, ["Verso 2", "Gran coro", "Vamp"]);
    assert_eq!(s.sections[2].lyrics, "[A]c");
    assert_eq!(seq(s)[..2], ["v2", "v2"]);
}

#[test]
fn unterminated_and_unknown_directives_keep_the_text() {
    let s = &import("{sov}\na\n{define: G base-fret 1 frets 3 2 0 0}\n{note: suave}\nb\n{soc}\nc\n")[0];
    assert_eq!(s.sections.len(), 2);
    assert_eq!(s.sections[0].lyrics, "a\nb");
    assert_eq!(s.sections[1].lyrics, "c");
}
```

- [ ] **Step 2:** `cargo test -p hollyshow-songs chordpro` — the first two tests FAIL.
- [ ] **Step 3:** Implement `parse_section_value` and use it in `start_env`. Add shorthands `soi soo sopc` and ends `eoi eoo eopc`; map env `pre_chorus` to `PreChorus`. Transpose with `chords::transpose_text` (flats from `chords::prefers_flats`). `count` pushes the id that many times.
- [ ] **Step 4:** `cargo test -p hollyshow-songs` — PASS.
- [ ] **Step 5:** `git add crates/songs && git commit -m "feat(songs): read Capo section shorthands and values"`

### Task 2: `repeat`, `extend` and import warnings

**Files:**

- Modify: `crates/songs/src/chordpro.rs`
- Test: same module

**Interfaces:**

- Consumes: `parse_section_value`, `SectionValue`.
- Produces: `ChordProImporter::import_with_warnings(&self, input: &str) -> Result<(Vec<Song>, Vec<String>), ImportError>`; `import` calls it and drops the warnings. Warning text: `"repeticion de una seccion desconocida: {name}"`.

- [ ] **Step 1: Write failing tests**

```rust
#[test]
fn repeat_replays_by_name_even_before_the_definition() {
    let s = &import("{repeat: \"CORO\"}\n{sov}\nv\n{eov}\n{soc: Coro}\nc\n{eoc}\n{repeat: coro, 2}\n")[0];
    assert_eq!(seq(s), ["c", "v1", "c", "c", "c"]);
    assert_eq!(s.sections.len(), 2);
}

#[test]
fn repeat_of_a_comment_block_replays_all_of_it() {
    let s = &import("{c: Final riff}\nuno\n\ndos\n{sov}\nv\n{eov}\n{repeat: Final riff}\n")[0];
    let order = seq(s);
    assert_eq!(order.len(), 5);
    assert_eq!(order[3..], order[..2]);
}

#[test]
fn repeat_with_transpose_makes_a_variant_and_unknown_warns() {
    let (songs, warnings) = ChordProImporter { now_ms: Some(1) }
        .import_with_warnings("{soc: Coro}\n[G]c\n{eoc}\n{repeat: Coro, transpose: 2}\n{repeat: Puente}\n{repeat: Coro, 999999, transpose: 99999999999}\n")
        .unwrap();
    assert_eq!(songs[0].sections[1].lyrics, "[A]c");
    assert_eq!(seq(&songs[0]).len(), 2 + 16);
    assert_eq!(warnings, ["repeticion de una seccion desconocida: Puente"]);
}

#[test]
fn extend_is_the_base_followed_by_the_body() {
    let s = &import("{soi: Intro}\n[D][A]\n{eoi}\n{start_of_extend: Intro, label: Intro larga}\n[G][Bm]\n{end_of_extend}\n")[0];
    assert_eq!(s.sections[1].kind, Intro);
    assert_eq!(s.sections[1].label, "Intro larga");
    assert_eq!(s.sections[1].lyrics, "[D][A]\n[G][Bm]");
}
```

- [ ] **Step 2:** run — FAIL.
- [ ] **Step 3:** Replace direct `builder.play` calls with a `steps: Vec<Step>` (`Play(SectionId)` or `Repeat(SectionValue)`) resolved in `finish`. Keep a map from `hollyshow_core::text::fold(name)` to the sections of that name: named blocks first, otherwise the blocks following a `{c:}` outside an environment, up to the next comment, section start, `repeat` or extend. Handle `start_of_extend`/`soex` and `end_of_extend`/`eoex` before the generic `start_of_` branch. A repeat reuses the ids when its transpose equals the original's; otherwise it creates one variant per (name, transpose) from the untransposed lines.
- [ ] **Step 4:** `cargo test -p hollyshow-songs` — PASS.
- [ ] **Step 5:** commit `feat(songs): support repeat and extend`.

### Task 3: `inline`, volta, box and label chips

**Files:**

- Modify: `crates/songs/src/chordpro.rs`
- Test: same module

**Interfaces:**

- Consumes: Task 2's steps and name map.

- [ ] **Step 1: Write failing tests**

```rust
#[test]
fn inline_sections_keep_only_chords() {
    let s = &import("{soi: Intro, inline}\nBass: [Gm][Bb][Dm] x2\nsolo bateria\n{eoi}\n")[0];
    assert_eq!(s.sections[0].lyrics, "[Gm] [Bb] [Dm]");
}

#[test]
fn volta_lines_follow_the_pass() {
    let s = &import("{sov: Verse, 2}\nbase\n{sovt: 1st time}\nuno\n{eovt}\n{sovt: 2nd time}\ndos\n{eovt}\n{eov}\n")[0];
    let lyrics: Vec<_> = s.sections.iter().map(|x| x.lyrics.as_str()).collect();
    assert_eq!(lyrics, ["base\nuno", "base\ndos"]);
    assert_eq!(seq(s).len(), 2);
}

#[test]
fn unnumbered_volta_and_boxes_do_not_split_sections() {
    let s = &import("{sov}\na\n{sovt: D.C.}\nb\n{eovt}\n{sbox: NOTA}\nc\n{ebox}\n{start_of_box}\nd\n{eov}\n")[0];
    assert_eq!(s.sections.len(), 1);
    assert_eq!(s.sections[0].lyrics, "a\nb\nc\nd");
}

#[test]
fn a_label_chip_comment_is_a_heading() {
    let s = &import("{c: VERSE 2, label}\nx\n")[0];
    assert_eq!(s.sections[0].label, "Verso 2");
}
```

- [ ] **Step 2:** run — FAIL.
- [ ] **Step 3:** Track an optional pass per line from the leading digits of the volta label. With numbered passes, play the section `max(count, highest pass)` times (cap 16), pass _i_ keeping unnumbered lines plus pass _i_; identical variants share one section. For `inline`, keep tokens accepted by `chords::is_chord`, each in `[]`, joined by a space. Ignore `sbox ebox start_of_box end_of_box`; `sovt eovt start_of_volta end_of_volta` only set the pass (check these before the generic `start_of_`/`end_of_` branches).
- [ ] **Step 4:** `cargo test -p hollyshow-songs` — PASS.
- [ ] **Step 5:** commit `feat(songs): handle inline, volta, box and label chips`.

### Task 4: Surface warnings and force one full re-sync

**Files:**

- Modify: `crates/songs/src/capo.rs`, `apps/desktop/src-tauri/src/capo.rs`, `apps/desktop/src/api/host.ts`, `apps/desktop/src/api/demo/backend.ts`, `apps/desktop/src/operator/settings/CapoSettings.tsx`
- Test: the `tests` modules of both `capo.rs` files

**Interfaces:**

- Consumes: `import_with_warnings`.
- Produces: `song_from_capo(..) -> Result<(Song, Vec<String>), ImportError>`; `CapoSyncReport.warnings: Vec<(String, String)>` (title, message); constants `KEY_IMPORTER = "capo.importer_version"`, `IMPORTER_VERSION = "2"`.

- [ ] **Step 1: Write failing tests**

```rust
#[test]
fn store_reports_warnings_with_the_song_title() {
    let r = repos();
    let report = store_songs(&r, &[cs("1", "A", Some("[G]a\n{repeat: X}"), "published")], 10);
    assert_eq!(report.added, 1);
    assert_eq!(report.warnings[0].0, "A");
}
```

Also a `run_sync` test, set up like the existing ones: with `capo.last_sync` stored and no `capo.importer_version`, the first request has `since == None` and afterwards the key is `"2"`; a second run sends `since`.

- [ ] **Step 2:** `cargo test -p hollyshow-desktop capo` — FAIL (confirm the package name in `apps/desktop/src-tauri/Cargo.toml`).
- [ ] **Step 3:** In `run_sync`, treat a different stored version as `full`; write the version after the songs are stored; remove it in `capo_disconnect`. Add `warnings` to the TS type and demo backend, and list them in `CapoSettings.tsx` under the heading `Avisos`. Existing incremental-sync tests must set the version key.
- [ ] **Step 4:** `cargo test --workspace && pnpm typecheck && pnpm lint && pnpm test` — PASS.
- [ ] **Step 5:** commit `feat(desktop): re-import Capo songs and show import warnings`.

### Task 5: Windows verification

**Files:**

- Modify: `.github/workflows/ci.yml`, `crates/songs/src/chordpro.rs` (test), `docs/USER_GUIDE.md`, `docs/ARCHITECTURE.md`

- [ ] **Step 1: Add the CRLF test**

```rust
#[test]
fn crlf_input_imports_like_lf() {
    let lf = "{soc: Coro, 2}\nuno\n{eoc}\n{repeat: Coro}\n";
    let (a, b) = (import(lf).remove(0), import(&lf.replace('\n', "\r\n")).remove(0));
    assert_eq!(a.sections, b.sections);
    assert_eq!(a.arrangements, b.arrangements);
}
```

- [ ] **Step 2:** `cargo test -p hollyshow-songs crlf` — PASS (`clean_input` already normalises).
- [ ] **Step 3:** Add job `windows` to `ci.yml` on `windows-latest`, `timeout-minutes: 60`: same pnpm, Node 22, Rust stable and cache (`key: ci-windows`) steps as `check`, then `pnpm install --frozen-lockfile`, `pnpm build:web`, `cargo clippy --workspace --all-targets -- -D warnings`, `cargo test --workspace`.
- [ ] **Step 4:** Document the supported Capo directives (table from the spec) in `USER_GUIDE.md` and `ARCHITECTURE.md`.
- [ ] **Step 5:** commit `ci: test on Windows`. After the branch is pushed (only when the user asks), check that the `windows` job passes; fix failures in this task.
- [ ] **Step 6 (user):** install the build on a Windows PC, connect Capo, sync, and project a song with `repeat` on a second screen.
