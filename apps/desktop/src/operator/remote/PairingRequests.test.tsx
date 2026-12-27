import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import i18n from "../../i18n";
import { renderApp } from "../../test-utils";

const phone = { id: "r1", deviceName: "iPhone de Ana", role: "operator", code: "4821" } as const;

describe("PairingRequests", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("es");
  });

  it("asks before letting a phone take control", async () => {
    const user = userEvent.setup();
    const { backend } = renderApp("/operator", { pairingRequests: [phone] });
    const dialog = await screen.findByRole("dialog", { name: "Un equipo quiere conectarse" });
    expect(dialog).toHaveTextContent("iPhone de Ana");
    expect(dialog).toHaveTextContent("4821");
    expect(dialog).toHaveTextContent("control total");
    await user.click(screen.getByRole("button", { name: "Permitir" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await expect(backend.host.listPairingRequests()).resolves.toEqual([]);
  });

  it("never takes the keyboard from the service", async () => {
    renderApp("/operator", { pairingRequests: [phone] });
    const dialog = await screen.findByRole("dialog", { name: "Un equipo quiere conectarse" });
    expect(dialog).not.toContainElement(document.activeElement as HTMLElement);
  });

  it("says a player is only listened to, and can be refused", async () => {
    const user = userEvent.setup();
    renderApp("/operator", { pairingRequests: [{ ...phone, role: "source" }] });
    const dialog = await screen.findByRole("dialog", { name: "Un equipo quiere conectarse" });
    expect(dialog).not.toHaveTextContent("control total");
    await user.click(screen.getByRole("button", { name: "Rechazar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
});
