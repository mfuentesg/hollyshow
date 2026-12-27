# Connect Holly Tracks by QR

## Intent

Connecting the two apps meant settings on both sides and typing an address and a PIN. It should be:
press a button in HollyShow, scan from the remote panel in Holly Tracks.

## Approaches

- **A. Scan a QR (chosen).** Reuses HollyShow's pairing tokens and Tracks' scanner. Needs a camera.
- **B. Discover over mDNS and approve in HollyShow.** No camera, but a new request/approve flow to protect.
- **C. Move the address and PIN fields to the panel.** Smallest, still typing.

## Design

- HollyShow footer and follow page: "Connect Holly Tracks" opens a QR for the `source` role, whatever
  role the pairing settings have. The QR is the pairing URL plus `&app=tracks`. The dialog turns the
  remote on if asked, says so when HTTPS is on (Tracks cannot use it) or there is no network, and shows
  when Tracks is connected.
- Holly Tracks remote panel (iPad, iPhone): a HollyShow block with "Scan HollyShow's QR", the status
  and a way to disconnect. Scanning redeems the token (`POST /api/pair`), keeps the session token and
  turns the sending on. A code that is not HollyShow's Tracks code says so and keeps scanning.
- Address and PIN in Tracks' settings stay, for the Mac.
