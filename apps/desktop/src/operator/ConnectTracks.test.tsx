import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import i18n from "../i18n";
import { renderApp } from "../test-utils";

async function open(setup?: (r: ReturnType<typeof renderApp>) => Promise<unknown> | unknown) {
  const user = userEvent.setup();
  const r = renderApp("/operator/settings/tracks");
  await setup?.(r);
  const buttons = await screen.findAllByRole("button", { name: "Conectar Holly Tracks" });
  await user.click(buttons[0]!);
  return { ...r, user };
}

describe("ConnectTracks", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("es");
  });

  it("shows the code to scan, whatever role the pairing settings have", async () => {
    await open();
    const dialog = await screen.findByRole("dialog", { name: "Conectar Holly Tracks" });
    expect(dialog).toHaveTextContent("Escanea este código");
    expect(screen.getByRole("img", { name: "Código para Holly Tracks" })).toBeInTheDocument();
  });

  it("offers to turn the remote on first", async () => {
    const { user } = await open((r) => r.backend.host.setRemoteEnabled(false));
    await user.click(await screen.findByRole("button", { name: "Activar control remoto" }));
    expect(
      await screen.findByRole("img", { name: "Código para Holly Tracks" }),
    ).toBeInTheDocument();
  });

  it("says HTTPS has to be off", async () => {
    await open((r) => r.backend.host.setRemoteHttps(true));
    expect(await screen.findByText(/desactiva HTTPS/i)).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: "Código para Holly Tracks" })).not.toBeInTheDocument();
  });

  it("says when Holly Tracks is connected", async () => {
    const { backend } = await open();
    backend.follow.connected = true;
    expect(
      await screen.findByText("Holly Tracks conectado", undefined, { timeout: 3000 }),
    ).toBeInTheDocument();
  });
});
