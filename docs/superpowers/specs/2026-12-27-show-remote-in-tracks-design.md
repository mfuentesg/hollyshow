# Control HollyShow from Holly Tracks

## Intent

One app on the phone for playing and for projecting. The web remote works, but it is a browser tab and a
second thing to set up.

## Goals

- From the Holly Tracks remote on iPhone (and iPad), run a service on HollyShow: see what is on screen and
  what comes next, move between slides and sections, black out, and hold or resume following Tracks.
- Pair by scanning one code, without opening settings in either app.
- Keep the HollyShow control code usable by a future Holly Suite remote app.

## Non-goals (first version)

Bible, song search, editing the service, stage messages, timers, the pastor and musician roles, and the
Mac. The web remote stays and keeps all of those.

## Approaches

- **A. Inside Holly Tracks (chosen).** One installed app; reuses the scanner and the connection work.
- **B. A new "Holly Remote" app.** Cleaner for people who never use Tracks, but one more app to sign and
  ship, and Tracks' remote would have to move into it. The package below leaves this open.

## Design

**Where.** The "control another device" screen gets two tabs, **Tracks** and **Show**. Each has its own
connection; either works without the other. The last tab used opens again.

**Pairing.** HollyShow's status bar gets **Connect phone**: a QR for the `operator` role
(`&app=remote`). The dialog says it gives full control. The QR on the settings screen also works when its
role is operator. Another role is refused with words saying which code to use. The session token is kept
in the Keychain; "Forget" removes it.

**Screen (portrait).**

- Header: HollyShow's name, connection state, forget.
- What is on screen: section label and lines, or Black / Text hidden / Logo. Under it, the next slide.
- Follow bar, when Tracks is following: state, hold or resume.
- Section chips of the live item; its slides, the live one marked; tap to show.
- Service list to open another item.
- Fixed dock: Previous, Next, Black.

**Code.** A new Swift package `ShowRemote`: the wire types, the WebSocket client (welcome, snapshot,
state, acks, ping, reconnect) and an observable session. No UI. The screens live in AppUI.
The wire types are checked against JSON fixtures produced by HollyShow's Rust types, as `playback.json`
is today. HollyShow's protocol does not change.

**When the link drops.** The last screen stays, dimmed, and the buttons are off. Nothing is queued or
replayed: a late "Next" in a service is worse than none. On return the app asks for a fresh snapshot.

**Both apps out of step.** A protocol HollyShow no longer accepts shows "Update Holly Tracks or
HollyShow" rather than retrying.

## Left to the builder

Exact layout within the design canvas, which gets new boards for these screens.
