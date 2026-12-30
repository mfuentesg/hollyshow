# Park streaming; keep HollyShow for the room

Date: 2026-12-29. Status: **«Turning it off» approved 2026-12-29**; wording («En pantalla») approved the same day; FreeShow ideas not approved. Proposed with the designer (Opus).
Closed 2026-12-29: streaming is off; the owner left the FreeShow ideas for later.

## Intent

The owner does not stream and does not want streaming capabilities. Streaming stays dormant, to be
revisited later. The projector, stage display, phone remote and Wi-Fi TVs (`/output/<id>`) stay.

## Approaches

| Approach                                          | Trade-off                                                                                                 |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Hide the button only                              | About an hour, but `/output/full` and `/output/lower-third` still answer without a PIN while Remote is on |
| **Off in code, no visible setting** (recommended) | About half a day; can be turned back on later                                                             |
| A «streaming» setting, off by default             | About a day; adds a switch for something unwanted                                                         |
| Remove the code                                   | 1 to 2 days, touches the protocol, rebuilt from scratch later                                             |

## Turning it off

- Remove «Tercio inferior» from «Añadir salida» (`OutputsSettings.tsx`).
- New `ServerConfig` flag, default off: the two transparent pages return 404 and the anonymous
  `output` client is refused.
- Keep `LowerThird`, the transparent background and the renderer's transparency, unused.
- Leave `/output/<id>` and `congregation_open` as they are.
- Move OBS, NDI and lower thirds in `docs/PLAN.md` to a parked «Transmisión» section.

## Wording

«En vivo / Live» means «on the projector» today, which reads like streaming.

| Today                    | es                   | en                 |
| ------------------------ | -------------------- | ------------------ |
| En vivo / Live           | En pantalla          | On screen          |
| Pedir en vivo            | Pedir que se muestre | Ask to show        |
| Ir a Culto en vivo       | Ir a Culto           | Go to Service      |
| En vivo · sigue el culto | Sigue el culto       | Follow the service |
| Sin contenido en vivo    | Nada en pantalla     | Nothing on screen  |

The future feature is called «Transmisión / Streaming». Code names (`Target::Live`) stay.

## Ideas from FreeShow (later, separate work)

FreeShow is GPL-3.0: ideas only, no code or UI copied. Sizes are the designer's estimates, and the
gaps are their reading of the code, not yet checked.

1. Notice over the slide with a timeout (1 to 2 days).
2. A countdown that actually runs on the projector (2 days).
3. Remember extra outputs and allow removing them (1 to 2 days).
4. Announcement loop (3 days; much more if a lobby screen needs its own content).
5. Small per-screen thumbnails (2 days).

## Design boards

- Turning off: `SettingsOutputs`, `SettingsOutputsNoScreen`.
- Wording: `Main`, `Bible`, `BibleLive`, `Projected`, `Shortcuts`, `PhoneOperator`,
  `PhoneLandscape`, `PhonePastor`, `PhoneCongregation`, `LightPhone`, `System`, `OutputClosed`,
  and a search of the other `Operator*`, `Output*` and `Light*` boards.

## Order

Turning off and wording first, after `feat/follow-capo-parts` is merged (both touch the i18n
files).
