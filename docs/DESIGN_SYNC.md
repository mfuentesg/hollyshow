# Diseño y código, siempre iguales

El diseño vigente está en el canvas <https://claude.ai/artifact/JWVyxh1t9a8eJkZCeuYnDe> («HollyShow — Control remoto y operador», Claude
Design, privado). El código manda sobre lo construido. **Los dos deben describir la misma app**: un cambio en una pantalla del mapa
actualiza su tablero en el mismo trabajo, en la **misma URL**, sin crear otro canvas.

El lenguaje visual («Console») es el de Holly Tracks y Holly Mixer; se resume en `docs/design/README.md`. Los mockups `docs/design/*.dc.html`
son anteriores: sirven para la estructura de las pantallas que aún no tienen tablero, no para colores ni fuentes.

## Pantalla y tablero

| Pantalla                                         | Código                                                                                              | Tablero                                                                              |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Tokens, tipografía, controles, radios            | `packages/ui/src/tokens.css`, `components.css`                                                      | `System`                                                                             |
| Operador: orden, diapositivas, preview y en vivo | `apps/desktop/src/operator/` (`TopBar`, `ServiceOrderPanel`, `SlideGrid`, `Footer`), `operator.css` | `Main`                                                                               |
| Botón Remoto y sus estados                       | `operator/remote/RemoteButton.tsx`                                                                  | `RemoteButton`, `Main`                                                               |
| Panel de conexión                                | `operator/remote/RemotePanel.tsx`, `DeviceRow.tsx`                                                  | `OperatorPanel`, `PanelOff`, `PanelConnected`                                        |
| Códigos QR                                       | `operator/remote/Connect.tsx`                                                                       | `PanelPhoneCode`, `PanelTracksCode`                                                  |
| Solicitud Permitir / Rechazar                    | `operator/remote/PairingRequests.tsx`                                                               | `OperatorRequest`, `PanelRequest`                                                    |
| Ajustes > Control remoto                         | `operator/settings/RemoteSettings.tsx`                                                              | `SettingsRemoteOff`, `SettingsRemote`, `SettingsRemotePin`, `SettingsRemoteAdvanced` |
| Remoto del celular                               | `apps/remote/src/`                                                                                  | `PhoneOperator`, `PhonePair`                                                         |

Sin tablero todavía: Canciones, Biblia, Temas, el resto de Ajustes, y las vistas de músico, pastor, escenario y congregación.

## Reglas

1. Los tableros usan solo los datos de ejemplo del backend de demostración: ningún PIN, código, dirección ni nombre de equipo real.
2. Un token cambia a la vez en `tokens.css` y en `System`.
3. El servidor de red sigue apagado hasta que el usuario lo enciende; que el botón esté a la vista no lo cambia.
4. La solicitud de conexión no toma el foco ni es modal.
5. La salida al proyector no depende de este lenguaje visual: un cambio de diseño no debe alterarla.
