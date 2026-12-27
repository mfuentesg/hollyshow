# HollyShow follows Holly Tracks: design

Status: approved 2026-12-27.

## Intent

When the band changes song or section in Holly Tracks, the projected lyrics change with it.
Lyrics come from Capo. Sections must line up. Later, a separate "Holly Suite Remote" app will
control mixer, show and tracks, so nothing here may block that.

## Goals

1. Import Capo's section directives and their attributes faithfully.
2. Link a Tracks song and its sections to a HollyShow song and its sections, once.
3. Follow Tracks live: song, section, jumps, repeats, loops.
4. Control it from a phone with the existing HollyShow web remote.

Non-goals for v1: timed lyrics, auto-advance by beats, transport control of Tracks from
HollyShow, setlist import, the suite remote itself, mixer changes.

Anti-goal: anything where the link failing changes or blanks what is on screen.

## Windows (required)

HollyShow must work on Windows 10/11 x64.

- CI runs the Rust tests on Windows (today only Ubuntu; only the release build covers Windows).
- Following needs an inbound connection: first run must explain the Defender firewall prompt and
  show whether the server is reachable.
- Pairing must work without mDNS: the QR code carries the address and port.
- Checked by hand on a real Windows PC with a projector before release.

## Assumptions (correct these)

- A musician drives Tracks. A HollyShow operator can override at any time.
- Both apps are on the same Wi-Fi and may be on different devices.
- Changing Holly Tracks is acceptable.
- A section with several slides advances by hand in v1.

## Approaches

|                | How                                                       | Trade-off                                                                                                |
| -------------- | --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| **A (chosen)** | Tracks publishes playback to HollyShow's WebSocket server | Moderate work in both apps; reuses HollyShow pairing and tolerance of unknown messages                   |
| B              | HollyShow joins Tracks' RemoteLink as another remote      | Little Tracks work; HollyShow needs TLS-PSK in Rust (difficulty unverified) and takes 1 of 4 phone slots |
| C              | Tracks MIDI cues                                          | No Tracks work; cues authored per song, no state after reconnect                                         |

## Part 1: import Capo directives (HollyShow only, ships first)

Source of truth: Capo `features/lyrics-editor/utils/song-pipeline.ts` and
`data/chordpro-directives.ts`. Code: `crates/songs/src/chordpro.rs`, `common.rs`, `capo.rs`.

Section values are `Name[, count][, flags][, label: X][, transpose: N]`, comma separated; the
name may be quoted. This applies to `sov soc sob soi soo sopc` (long and short forms),
`repeat` and `start_of_extend`/`soex`.

| Input                                               | Import result                                                                                                          |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `soi`, `soo`, `sopc` and their `eoi`, `eoo`, `eopc` | Intro, Outro, PreChorus sections (today ignored or `Other`)                                                            |
| Name, e.g. `Verse 2`                                | kind and number; unrecognised text becomes the label                                                                   |
| count N                                             | section appears N times in the play order (cap 16)                                                                     |
| `label: X`                                          | display label; on a repeat it does not create a new section                                                            |
| `transpose: N`                                      | shifts that section's chords; on a repeat or extend with a different value, a variant section                          |
| `{repeat: Name, ...}`                               | replays the named section (case-insensitive; defined by a block or a comment)                                          |
| `start_of_extend: Name` … `eoex`                    | new section: the base content followed by the block body                                                               |
| `inline`                                            | keep chords, drop the other text (instrument notes must not be projected)                                              |
| `attention forte piano vamp tag break skip`         | accepted and not shown; `skip` does not remove the section                                                             |
| `sovt`/`eovt` inside a section                      | pass-specific lines: `1st time`, `2nd time`… select by pass, producing variant sections; other labels keep their lines |
| `sbox`/`ebox`                                       | markers dropped, lines kept in the current section; does not split it                                                  |
| `{c: Name, label}`                                  | a heading named `Name`                                                                                                 |
| `{note:}`, `{define:}`                              | ignored, as today                                                                                                      |

A `repeat` of an unknown name is skipped and reported as an import warning.

A `repeat` may name a section defined later in the song, as in Capo.

Sync is incremental, so the upgrade must force one full Capo re-sync.

Tests: one fixture per row, plus round trips of real songs from the user's Capo library.

## Part 2: playback contract

In `crates/core/src/protocol.rs`: a new `Source` role that may only report playback (never
project text or run operator commands), and a `playback` message holding the full state, sent
on connect and on every change:

`hostId, songToken, songId, title, artist, capoSongId?, phase, setlistIndex,
sections[{sectionId, name, type, startBeat, lengthBeats}], sectionIndex, queuedIndex, beat,
bpm, pass`

`pass` increments when a section loops, so the loop is detectable. The contract is documented
as JSON fixtures decoded by tests in both repos. No shared code crate.

Holly Tracks adds a small publisher (new `Packages/ShowLink`, a model beside
`RemoteHostModel.swift`, a settings page with pairing, `_hollyshow._tcp` in `project.yml`).
Its existing phone remote is unchanged.

## Part 3: linking and following

**Song link:** saved `tracksSongId → HollyShow SongId`. First time: match `capoSongId` if
present, else suggest by title and artist and let the operator confirm. A suggestion is never
projected by itself.

**Section link:** `tracksSectionId → SectionId` (not by position), so arrangements may differ.
Suggested by type and number, then name. Each can be set by hand, or to "no lyrics" (hold or
clear; default hold). A link is flagged for review when sections change on either side.
Links are stored outside `Song`, because a Capo re-sync replaces the song.

**States:** Off, Following, Held.

- Following sends `GoTo` only when song, section or pass changes, to the first slide.
- Any manual navigation, Bible, blackout, clear or logo sets Held. Resume is one tap.
- Connection lost: keep the slide, show status, reconnect with backoff.
- Pause, stop, unlinked song, or song not in the active service: keep the slide and say why.

**UI:** link editor and status in the desktop app; status, Hold/Resume and section buttons in
the web remote.

## Later

- v2: auto-advance by beats, `capoSongId` picker in Tracks, setlist import, transport from
  HollyShow, timed lyrics stored as beats relative to the section.
- Suite remote: native app with one adapter per app (RemoteLink, HollyShow WebSocket, OSC to
  the mixer), no central server. Needs the mixer's OSC code extracted into a package.

## Left to the builder

Storage schema, UI layout, reconnect timings, module boundaries within the named crates.
