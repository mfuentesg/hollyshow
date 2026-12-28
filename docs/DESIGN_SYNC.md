# Diseño y código, siempre iguales

El diseño vigente está en el canvas <https://claude.ai/artifact/JWVyxh1t9a8eJkZCeuYnDe> («HollyShow — Toda la app», Claude
Design, privado). El código manda sobre lo construido. **Los dos deben describir la misma app**: un cambio en una pantalla del mapa
actualiza su tablero en el mismo trabajo, en la **misma URL**, sin crear otro canvas.

El lenguaje visual («Console») es el de Holly Tracks y Holly Mixer; se resume en `docs/design/README.md`. Los mockups `docs/design/*.dc.html`
son anteriores y quedan como historia.

## Pantalla y tablero

| Pantalla                                           | Código                                                                                                          | Tablero                                                                                                                                          |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Tokens, botones y sus estados, tipografía, radios  | `packages/ui/src/tokens.css`, `components.css`                                                                  | `System`                                                                                                                                         |
| Operador: orden, diapositivas, preparada y en vivo | `apps/desktop/src/operator/` (`TopBar`, `ServiceOrderPanel`, `Stage`, `ribbon/`, `TimersPanel`), `operator.css` | `Main`, `Main1204`, `OperatorServiceMode`, `OperatorBrowse`, `OperatorTake`, `OperatorItems`, `OperatorEmpty`, `OperatorTimers`, `OutputWarning` |
| Seguir a Holly Tracks                              | `operator/follow/`                                                                                              | `FollowStates`, `OperatorHeld`, `LightHeld`                                                                                                      |
| Negro, Sin texto y Logo: cómo volver               | `Stage.tsx`                                                                                                     | `OperatorBlack`                                                                                                                                  |
| Sincronizar con Capo                               | `operator/capo/`, `songs/SongsPage.tsx`, `settings/CapoSettings.tsx`                                            | `CapoSyncStates`, `Songs`, `SongsSynced`, `SettingsCapo`, `SettingsCapoConnected`, `CapoError`                                                   |
| Búsqueda, agregar y plantillas                     | `operator/` (paleta y diálogos)                                                                                 | `Palette`, `AddItem`, `Templates`                                                                                                                |
| Canciones y editor                                 | `operator/songs/`                                                                                               | `Songs`, `SongEditor`, `SongEditorStates`, `SongNew`, `Projected`, `NoService`                                                                   |
| Biblia                                             | `operator/BiblePage.tsx`                                                                                        | `Bible`                                                                                                                                          |
| Temas                                              | `operator/themes/ThemesPage.tsx`                                                                                | `Themes`                                                                                                                                         |
| Resto de Ajustes                                   | `operator/settings/`, `operator/update/UpdateUi.tsx`                                                            | `SettingsOutputs`, `SettingsBible`, `SettingsTracks`, `SettingsLibrary`, `SettingsCapo`, `SettingsLanguage` (tema e idioma), `SettingsUpdates`   |
| Tema claro                                         | `tokens.css` (`[data-theme="light"]`), `lib/appearance.ts`, `apps/remote/src/lib/theme.ts`                      | `LightMain`, `LightSongEditor`, `LightBible`, `LightSettings`, `LightPhone`, `LightPhonePair`                                                    |
| Avisos, errores y confirmación                     | `hooks/useToasts.tsx`, `lib/errors.ts`, `operator/ConfirmDialog.tsx`, `Notice` en `packages/ui`                 | `Toasts`, `ToastsLight`, `ToastError`, `CapoError`, `Confirm`                                                                                    |
| Ayuda de atajos                                    | `operator/ShortcutsHelp.tsx`                                                                                    | `Shortcuts`                                                                                                                                      |
| Pantalla de escenario                              | `windows/stage/Stage.tsx`                                                                                       | `Stage`                                                                                                                                          |
| Botón Remoto y sus estados                         | `operator/remote/RemoteButton.tsx`                                                                              | `RemoteButton`                                                                                                                                   |
| Panel de conexión                                  | `operator/remote/RemotePanel.tsx`, `DeviceRow.tsx`                                                              | `OperatorPanel`, `PanelOff`, `PanelConnected`                                                                                                    |
| Códigos QR                                         | `operator/remote/Connect.tsx`                                                                                   | `PanelPhoneCode`, `PanelTracksCode`                                                                                                              |
| Solicitud Permitir / Rechazar                      | `operator/remote/PairingRequests.tsx`                                                                           | `OperatorRequest`, `PanelRequest`                                                                                                                |
| Ajustes > Control remoto                           | `operator/settings/RemoteSettings.tsx`                                                                          | `SettingsRemoteOff`, `SettingsRemote`, `SettingsRemotePin`, `SettingsRemoteAdvanced`                                                             |
| Remoto del celular: operador                       | `apps/remote/src/`                                                                                              | `PhonePair`, `PhoneOperator`, `PhoneService`, `PhoneBible`, `PhoneMessages`                                                                      |
| Celular: otros roles                               | `apps/remote/src/ui/`                                                                                           | `PhoneMusician`, `PhonePastor`, `PhoneStage`, `PhoneCongregation`                                                                                |

La fila «Propuestas» del canvas guarda las tres direcciones de diciembre de 2026: se construyó la A («La cinta»); B y C quedaron descartadas y no describen la app.

Sin tablero: diálogos de medios, importación y elección de letras para Holly Tracks, y el resto de pantallas en tema claro (los mismos componentes con los otros tokens). El canvas es fijo: el movimiento se describe en `System`; siguen los mismos componentes.

## Reglas

1. Los tableros usan solo los datos de ejemplo del backend de demostración: ningún PIN, código, dirección ni nombre de equipo real.
2. Un token cambia a la vez, en los dos temas, en `tokens.css` (o en `components.css`, si es de densidad: `--hs-control*`) y en `System`. Como la densidad se ve en todas las pantallas, obliga a actualizar todos los tableros de escritorio.
3. El servidor de red sigue apagado hasta que el usuario lo enciende; que el botón esté a la vista no lo cambia.
4. La solicitud de conexión no toma el foco ni es modal.
5. La salida al proyector no depende de este lenguaje visual: un cambio de diseño no debe alterarla.
