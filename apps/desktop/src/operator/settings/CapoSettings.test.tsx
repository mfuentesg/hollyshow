import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CapoConfig, CapoSyncReport } from "../../api/host";
import i18n from "../../i18n";
import { renderApp } from "../../test-utils";

const report = (o: Partial<CapoSyncReport> = {}): CapoSyncReport => ({
  added: 3,
  updated: 2,
  skipped: 1,
  failed: [],
  warnings: [],
  ...o,
});

function setup(initial?: CapoConfig) {
  const r = renderApp("/operator/settings/capo");
  const { host } = r.backend;
  let cfg: CapoConfig = initial ?? { url: null, connected: false, lastSync: null };
  vi.spyOn(host, "capoGetConfig").mockImplementation(async () => cfg);
  const connect = vi.spyOn(host, "capoConnect").mockImplementation(async (url) => {
    cfg = { url, connected: true, lastSync: "2026-10-13T12:00:00Z" };
    return report();
  });
  const sync = vi.spyOn(host, "capoSync").mockResolvedValue(report({ added: 1, updated: 0 }));
  const disconnect = vi.spyOn(host, "capoDisconnect").mockImplementation(async () => {
    cfg = { url: null, connected: false, lastSync: null };
  });
  return { ...r, connect, sync, disconnect };
}

const fill = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.type(await screen.findByLabelText("URL de Capo"), "https://capo.example.com");
  await user.type(screen.getByLabelText("Token de acceso"), "secret-token");
};

beforeEach(async () => {
  await i18n.changeLanguage("es");
  window.localStorage.clear();
});

describe("CapoSettings", () => {
  it("keeps Connect disabled until URL and token are filled; token is a password field", async () => {
    const user = userEvent.setup();
    setup();
    const url = await screen.findByLabelText("URL de Capo");
    const token = screen.getByLabelText("Token de acceso");
    expect(token).toHaveAttribute("type", "password");
    expect(token).toHaveAttribute("autocomplete", "off");
    const btn = screen.getByRole("button", { name: "Conectar" });
    expect(btn).toBeDisabled();
    await user.type(url, "https://capo.example.com");
    expect(btn).toBeDisabled();
    await user.type(token, "x");
    expect(btn).toBeEnabled();
  });

  it("connects, shows the summary and switches to the connected view without a token", async () => {
    const user = userEvent.setup();
    const { connect } = setup();
    await fill(user);
    await user.click(screen.getByRole("button", { name: "Conectar" }));
    await waitFor(() =>
      expect(connect).toHaveBeenCalledWith("https://capo.example.com", "secret-token"),
    );
    expect(await screen.findByText(/3 agregadas, 2 actualizadas, 1 omitidas/)).toBeInTheDocument();
    expect(screen.getByText("https://capo.example.com")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sincronizar ahora" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Desconectar" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Token de acceso")).not.toBeInTheDocument();
    expect(document.body.textContent).not.toContain("secret-token");
    expect(document.querySelector("input[type=password]")).toBeNull();
  });

  it("shows url and last sync when already connected; Sync now shows the summary", async () => {
    const user = userEvent.setup();
    const { sync } = setup({
      url: "https://capo.example.com",
      connected: true,
      lastSync: "2026-10-13T12:00:00Z",
    });
    expect(await screen.findByText("https://capo.example.com")).toBeInTheDocument();
    expect(screen.getByText(/Última sincronización/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Sincronizar ahora" }));
    await waitFor(() => expect(sync).toHaveBeenCalled());
    expect(await screen.findByText(/1 agregadas, 0 actualizadas/)).toBeInTheDocument();
  });

  it("lists failed songs with their reasons", async () => {
    const user = userEvent.setup();
    const { sync } = setup({ url: "https://c.example", connected: true, lastSync: null });
    sync.mockResolvedValue(report({ failed: [["Canción rota", "sin secciones"]] }));
    await user.click(await screen.findByRole("button", { name: "Sincronizar ahora" }));
    expect(await screen.findByText(/Canción rota/)).toBeInTheDocument();
    expect(screen.getByText(/sin secciones/)).toBeInTheDocument();
  });

  it("lists import warnings per song", async () => {
    const user = userEvent.setup();
    const { sync } = setup({ url: "https://c.example", connected: true, lastSync: null });
    sync.mockResolvedValue(report({ warnings: [["Canción A", "repetición sin definir"]] }));
    await user.click(await screen.findByRole("button", { name: "Sincronizar ahora" }));
    expect(await screen.findByText("Avisos (1)")).toBeInTheDocument();
    expect(screen.getByText(/repetición sin definir/)).toBeInTheDocument();
  });

  it.each([
    ["capo_unauthorized", "El token no es válido o fue revocado."],
    ["capo_not_connected", "Capo no está conectado."],
    [
      "locked",
      "Esta acción está bloqueada. Desactiva el modo culto en la barra superior para hacerla.",
    ],
    ["capo_network", "No se pudo contactar con Capo. Revisa la URL y tu conexión."],
  ])("localizes the %s error", async (code, text) => {
    const user = userEvent.setup();
    const { connect } = setup();
    connect.mockRejectedValue({ code, message: "raw backend message" });
    await fill(user);
    await user.click(screen.getByRole("button", { name: "Conectar" }));
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("No se pudo conectar con Capo");
    expect(screen.queryByText("raw backend message")).not.toBeInTheDocument();
    // A failed attempt keeps the token (hidden, in memory only) to retry without pasting it again.
    expect(screen.getByLabelText("Token de acceso")).toHaveValue("secret-token");
  });

  it("disconnects and returns to the form", async () => {
    const user = userEvent.setup();
    const { disconnect } = setup({ url: "https://c.example", connected: true, lastSync: null });
    await user.click(await screen.findByRole("button", { name: "Desconectar" }));
    await waitFor(() => expect(disconnect).toHaveBeenCalled());
    expect(await screen.findByLabelText("URL de Capo")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Conectar" })).toBeDisabled();
  });
});
