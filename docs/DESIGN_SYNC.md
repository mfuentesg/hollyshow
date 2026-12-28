# Diseño y código, siempre iguales

El diseño vigente está en el canvas <https://claude.ai/artifact/JWVyxh1t9a8eJkZCeuYnDe> («HollyShow — Toda la app», Claude
Design, privado). El código manda sobre lo construido. **Los dos deben describir la misma app**: un cambio en una pantalla del mapa
actualiza su tablero en el mismo trabajo, en la **misma URL**, sin crear otro canvas.

El lenguaje visual («Console») es el de Holly Tracks y Holly Mixer; se resume en `docs/design/README.md`. Los mockups `docs/design/*.dc.html`
son anteriores y quedan como historia.

## Pantalla y tablero

| Pantalla                                         | Código                                                                                                                               | Tablero                                                                                                                        |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| Tokens, tipografía, controles, radios            | `packages/ui/src/tokens.css`, `components.css`                                                                                       | `System`                                                                                                                       |
| Operador: orden, diapositivas, preview y en vivo | `apps/desktop/src/operator/` (`TopBar`, `ServiceOrderPanel`, `SlideGrid`, `MonitorsColumn`, `TimersPanel`, `Footer`), `operator.css` | `Main`, `OperatorServiceMode`, `OperatorBrowse`                                                                                |
| Búsqueda, agregar y plantillas                   | `operator/` (paleta y diálogos)                                                                                                      | `Palette`, `AddItem`, `Templates`                                                                                              |
| Canciones y editor                               | `operator/songs/`                                                                                                                    | `Songs`, `SongEditor`                                                                                                          |
| Biblia                                           | `operator/BiblePage.tsx`                                                                                                             | `Bible`                                                                                                                        |
| Temas                                            | `operator/themes/ThemesPage.tsx`                                                                                                     | `Themes`                                                                                                                       |
| Resto de Ajustes                                 | `operator/settings/`, `operator/update/UpdateUi.tsx`                                                                                 | `SettingsOutputs`, `SettingsBible`, `SettingsTracks`, `SettingsLibrary`, `SettingsCapo`, `SettingsLanguage`, `SettingsUpdates` |
| Pantalla de escenario                            | `windows/stage/Stage.tsx`                                                                                                            | `Stage`                                                                                                                        |
| Botón Remoto y sus estados                       | `operator/remote/RemoteButton.tsx`                                                                                                   | `RemoteButton`                                                                                                                 |
| Panel de conexión                                | `operator/remote/RemotePanel.tsx`, `DeviceRow.tsx`                                                                                   | `OperatorPanel`, `PanelOff`, `PanelConnected`                                                                                  |
| Códigos QR                                       | `operator/remote/Connect.tsx`                                                                                                        | `PanelPhoneCode`, `PanelTracksCode`                                                                                            |
| Solicitud Permitir / Rechazar                    | `operator/remote/PairingRequests.tsx`                                                                                                | `OperatorRequest`, `PanelRequest`                                                                                              |
| Ajustes > Control remoto                         | `operator/settings/RemoteSettings.tsx`                                                                                               | `SettingsRemoteOff`, `SettingsRemote`, `SettingsRemotePin`, `SettingsRemoteAdvanced`                                           |
| Remoto del celular: operador                     | `apps/remote/src/`                                                                                                                   | `PhonePair`, `PhoneOperator`, `PhoneService`, `PhoneBible`, `PhoneMessages`                                                    |
| Celular: otros roles                             | `apps/remote/src/ui/`                                                                                                                | `PhoneMusician`, `PhonePastor`, `PhoneStage`, `PhoneCongregation`                                                              |

Sin tablero: diálogos de medios, importación, vínculo con Holly Tracks y ayuda de atajos; siguen los mismos componentes.

## Reglas

1. Los tableros usan solo los datos de ejemplo del backend de demostración: ningún PIN, código, dirección ni nombre de equipo real.
2. Un token cambia a la vez en `tokens.css` (o en `components.css`, si es de densidad: `--hs-control*`) y en `System`. Como la densidad se ve en todas las pantallas, obliga a actualizar todos los tableros de escritorio.
3. El servidor de red sigue apagado hasta que el usuario lo enciende; que el botón esté a la vista no lo cambia.
4. La solicitud de conexión no toma el foco ni es modal.
5. La salida al proyector no depende de este lenguaje visual: un cambio de diseño no debe alterarla.
