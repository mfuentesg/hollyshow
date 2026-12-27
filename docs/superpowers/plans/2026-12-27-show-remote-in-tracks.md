# HollyShow remote inside Holly Tracks Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Run a HollyShow service from a "Show" tab in the Holly Tracks remote on iPhone.

**Architecture:** HollyShow's WebSocket protocol is unchanged. Rust generates wire fixtures; a new Swift package `ShowRemote` (types, client, session) is tested against them; AppUI adds the tab and screens drawn on the board `PhoneShowRemote`.

**Tech Stack:** Rust (core), React/Tauri (desktop button), Swift 6.2 / SwiftUI (iOS 18, macOS 15).

**Spec:** `docs/superpowers/specs/2026-12-27-show-remote-in-tracks-design.md`

## Global Constraints

- Holly Tracks: Lucide icons only, English and Spanish strings, canvas boards updated in the same task, `make design-check` clean.
- Holly Tracks work happens in the worktree `../holly-tracks-hollyshow-qr`; never switch branches in `../holly-tracks`.
- The operator token is stored in the Keychain.
- Nothing is queued or replayed across a dropped link.

## Review Focus

- "Next" tapped twice before the state arrives: one slide, not two (`expectedVersion` + `epoch`).
- HollyShow restarts: the old version number must not be accepted (epoch).
- A song of many slides makes a snapshot above 1 MiB: it still arrives.
- A newer HollyShow sends unknown messages or fields: ignored, not fatal.
- A code for another role (Tracks, pastor) is refused and its token not kept.

---

### Task 1: Connect phone (HollyShow)

**Files:** `apps/desktop/src-tauri/src/{remote.rs,host.rs,lib.rs}`, `build.rs`, `capabilities/default.json`, `apps/desktop/src/{api/*,operator/ConnectTracks.tsx,operator/Footer.tsx,i18n/*}`, `docs/USER_GUIDE.md`

**Interfaces:** Produces the command `get_phone_pairing() -> PairingInfo` whose `qr_url` ends `&app=remote` and grants `operator`.

- [ ] Rust test `the_phone_code_pairs_an_operator` (red), then `Remote::phone_pairing` with its own offer cache.
- [ ] Web test: button "Conectar celular" opens a dialog that says it gives full control; then the component.
- [ ] Suites green; commit.

### Task 2: Wire fixtures (HollyShow)

**Files:** `crates/core/tests/show_remote_fixtures.rs`, `crates/core/tests/fixtures/show/*.json`

**Interfaces:** Produces `welcome`, `snapshot`, `state`, `ack`, `follow`, `reject` (server) and `hello`, `next`, `prev`, `goTo`, `showItem`, `blackout`, `setFollow`, `getFollow`, `resync`, `ping` (client) as JSON.

- [ ] Test serialises the Rust values and compares with the files (`UPDATE_FIXTURES=1` writes them); client files must deserialise into the same `ClientMsg`.
- [ ] Commit.

### Task 3: Package ShowRemote (Holly Tracks)

**Files:** `Packages/ShowRemote/{Package.swift,Sources/ShowRemote/{Wire,ShowClient,ShowTokenStore}.swift,Tests/ShowRemoteTests/…}`, `Makefile`, `project.yml`; `RemoteLink/HollyShow.swift` (socket public, 8 MiB limit), `HollyShowInvite.swift` (`app`, `role`).

**Interfaces:**

- `ShowInvite(scanned:)` accepts `app=remote` and the settings QR (no `app`), not `app=tracks`; `redeem(...)` requires role `operator`.
- `@MainActor @Observable final class ShowSession`: `status: ShowStatus` (`idle, connecting, connected, lost, refused(String)`), `view: ShowView?`, `entries: [ShowEntry]`, `follow: ShowFollow?`, `serverName`, `pair(scanned:) async`, `start()`, `stop()`, `forget()`, `next()`, `previous()`, `goTo(item:slide:)`, `showItem(_:)`, `setBlackout(_:)`, `setFollow(_:)`.

- [ ] Tests (red) with the copied fixtures and a fake socket: decode every server fixture; encode every client one; hello with token; snapshot then state; a `showRevision` change asks `resync`; `next` carries version and epoch; commands dropped while lost; unknown message ignored; refusal stops.
- [ ] Implement; `swift test`; commit.

### Task 4: The Show tab (Holly Tracks)

**Files:** `AppUI/RemoteControl/{ShowRemoteView,ShowRemoteModel}.swift`, `RemoteDevicesView.swift`, `Remote.xcstrings`, `AppUI/Package.swift`, `docs/design-map.json`, `docs/DESIGN_SYNC.md`, `docs/PLAN.md`, camera usage text.

**Interfaces:** Consumes `ShowSession`. `ShowRemoteModel` derives: current slide, next slide, live entry, chips (label → first slide index), overlay (`black`, `hidden`, `logo`), follow line.

- [ ] Tests (red) for the derivations and for both languages of every key; then model and view matching the board.
- [ ] `[Tracks | Show]` picker on the remote screen (touch devices), last choice kept.
- [ ] `make test-packages lint-icons lint-platform build design-check`; update the board if the screen differs; commit.

### Task 5: Check and install

- [ ] Whole suites in both repos; push branches; rebuild and install on the iPad and iPhone; relaunch the HollyShow test instance.
