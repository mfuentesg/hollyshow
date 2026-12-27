import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "../../i18n";
import type { PairingRequest } from "../../api/host";
import { renderApp } from "../../test-utils";

async function open(seed: Parameters<typeof renderApp>[1] = {}) {
  const user = userEvent.setup();
  const r = renderApp("/operator", seed);
  await user.click(await screen.findByRole("button", { name: /^Control remoto: / }));
  return { ...r, user, panel: await screen.findByRole("dialog", { name: "Control remoto" }) };
}

const allow = () => screen.getByRole("checkbox", { name: /Permitir el control remoto/ });
const phoneCode = () => screen.queryByRole("img", { name: "Código para el celular" });

describe("Remote control panel", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("es");
  });

  it("is in the top bar on every screen without starting the server", async () => {
    const user = userEvent.setup();
    const { backend } = renderApp("/operator/songs", { remoteEnabled: false });
    const started = vi.spyOn(backend.host, "setRemoteEnabled");
    const button = await screen.findByRole("button", { name: /^Control remoto: / });
    await user.click(button);
    expect(await screen.findByText(/no abre nada en la red/)).toBeInTheDocument();
    expect(allow()).not.toBeChecked();
    expect(screen.queryByRole("button", { name: "Conectar celular" })).not.toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(button).toHaveFocus();
    expect(started).not.toHaveBeenCalled();
  });

  it("turns the server on and off with its switch", async () => {
    const { backend, user } = await open({ remoteEnabled: false });
    await user.click(allow());
    expect(await screen.findByRole("button", { name: "Conectar celular" })).toBeInTheDocument();
    await expect(backend.host.getPairing()).resolves.toMatchObject({ enabled: true });
    await user.click(allow());
    expect(await screen.findByText(/no abre nada en la red/)).toBeInTheDocument();
    await expect(backend.host.getPairing()).resolves.toMatchObject({ enabled: false });
  });

  it("shows the phone code, which gives full control, only when asked for", async () => {
    const { backend, user, panel } = await open();
    const asked = vi.spyOn(backend.host, "getPhonePairing");
    expect(phoneCode()).not.toBeInTheDocument();
    expect(asked).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Conectar celular" }));
    expect(await screen.findByRole("img", { name: "Código para el celular" })).toBeInTheDocument();
    expect(panel).toHaveTextContent("control total");
    await user.click(screen.getByRole("button", { name: "Conectar Holly Tracks" }));
    expect(
      await screen.findByRole("img", { name: "Código para Holly Tracks" }),
    ).toBeInTheDocument();
    expect(phoneCode()).not.toBeInTheDocument();
  });

  it("opens on the Holly Tracks code from its settings and says when it is connected", async () => {
    const user = userEvent.setup();
    const { backend } = renderApp("/operator/settings/tracks");
    await user.click(await screen.findByRole("button", { name: "Conectar Holly Tracks" }));
    const panel = await screen.findByRole("dialog", { name: "Control remoto" });
    expect(
      await within(panel).findByRole("img", { name: "Código para Holly Tracks" }),
    ).toBeVisible();
    expect(panel).toHaveTextContent("Escanea este código");
    backend.follow.connected = true;
    expect(
      await within(panel).findByText("Holly Tracks conectado", undefined, { timeout: 3000 }),
    ).toBeInTheDocument();
  });

  it("says HTTPS has to be off", async () => {
    const { backend, user } = await open();
    await backend.host.setRemoteHttps(true);
    await user.click(screen.getByRole("button", { name: "Conectar Holly Tracks" }));
    expect(await screen.findByText(/desactiva HTTPS/i)).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: "Código para Holly Tracks" })).not.toBeInTheDocument();
  });

  it("lists the devices connected and removes one", async () => {
    const { user, panel } = await open();
    expect(await within(panel).findByText("2 equipos conectados")).toBeInTheDocument();
    expect(within(panel).queryByText("iPad escenario")).not.toBeInTheDocument();
    await user.click(within(panel).getByRole("button", { name: "Expulsar a iPhone de Ana" }));
    expect(await within(panel).findByText("1 equipo conectado")).toBeInTheDocument();
  });

  it("closes on its own once the device that was being paired connects", async () => {
    const { backend, user } = await open();
    await user.click(screen.getByRole("button", { name: "Conectar celular" }));
    await screen.findByRole("img", { name: "Código para el celular" });
    const devices = await backend.host.listDevices();
    vi.spyOn(backend.host, "listDevices").mockResolvedValue([
      ...devices,
      { ...devices[0]!, id: "new", name: "iPhone nuevo", connected: true },
    ]);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument(), {
      timeout: 2500,
    });
    expect(screen.getByText("iPhone nuevo conectado")).toBeInTheDocument();
  });

  it("shows a request that arrives while it is open, and Space never allows it", async () => {
    const requests: PairingRequest[] = [];
    const { backend, user, panel } = await open({ pairingRequests: requests });
    const answered = vi.spyOn(backend.host, "answerPairingRequest");
    // The focus is on a button the request replaces: the worst case.
    screen.getByRole("button", { name: "Conectar celular" }).focus();
    requests.push({ id: "r1", deviceName: "iPhone de Ana", role: "operator", code: "4821" });
    const yes = await within(panel).findByRole("button", { name: "Permitir" }, { timeout: 3000 });
    expect(screen.getAllByRole("button", { name: "Permitir" })).toHaveLength(1);
    expect(yes).not.toHaveFocus();
    expect(panel).toHaveFocus();
    await user.keyboard(" {Enter}");
    expect(answered).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: "Control remoto: un equipo quiere conectarse" }),
    ).toBeInTheDocument();
    await user.click(yes);
    expect(answered).toHaveBeenCalledWith("r1", true);
    await waitFor(() => expect(yes).not.toBeInTheDocument());
  });
});
