# Holly Tracks publisher (plan 3)

Spec: `2026-12-27-holly-tracks-follow-design.md`, Part 2. Repo: `holly-tracks`, branch `feat/hollyshow-publisher`.
The wire contract is `crates/core/tests/fixtures/playback.json`; its copy in RemoteLink's tests must stay identical.

## Task 1: contract and client (`Packages/RemoteLink/Sources/RemoteLink/HollyShow.swift`)

- `HollyShowPlayback: Codable` (+ `Section`, `Phase`), `HollyShowEndpoint.url(from: String) -> URL?` (`ws://host:port/ws`).
- `HollyShowClient`: `connect(url:, pin:, token:)`, `send(_:)`, `disconnect()`, `status`, `onToken`, socket and sleep injected.
- Tests: fixture round trip; address forms; hello with PIN, welcome stores the token and sends the latest state;
  dropped link reconnects with the token and resends; fatal reject (`invalid_pin`, `invalid_token`, `locked`, `unauthorized`) stops.

## Task 2: model (`Packages/AppUI/Sources/AppUI/RemoteControl/HollyShowModel.swift`)

- Persisted on/address/token; builds the state from `PlayerModel`; `HollyShowPass` counts loops.
- Tests: state of a loaded song; nothing loaded sends empty `songId`; pass increments only when a section restarts.

## Task 3: settings section, strings, Info.plist, design board, docs

- A "HollyShow" section on Settings › Remote control (en/es, Lucide icons).
- `NSAllowsLocalNetworking`; update the `RemoteSettings` board and run `make design-check`.

## Out of scope (v1)

Bonjour discovery of HollyShow, scanning its QR, HTTPS with its self-signed certificate.
