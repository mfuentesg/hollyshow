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
  missing: [],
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
  const disconnect = vi.spyOn(host, "capoDisconnect").mockImplementation(async () => {
    cfg = { url: null, connected: false, lastSync: null };
  });
  return { ...r, connect, disconnect };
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
    expect(await screen.findByText("3 nuevas, 2 actualizadas")).toBeInTheDocument();
    expect(screen.getByText("https://capo.example.com")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Desconectar" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Token de acceso")).not.toBeInTheDocument();
    expect(document.body.textContent).not.toContain("secret-token");
    expect(document.querySelector("input[type=password]")).toBeNull();
  });

  it("shows url and last sync when connected, and leads to the songs screen to sync", async () => {
    const user = userEvent.setup();
    setup({
      url: "https://capo.example.com",
      connected: true,
      lastSync: "2026-10-13T12:00:00Z",
    });
    expect(await screen.findByText("https://capo.example.com")).toBeInTheDocument();
    expect(screen.getByText(/Última sincronización/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Ir a Canciones" }));
    expect(await screen.findByRole("button", { name: "Sincronizar" })).toBeInTheDocument();
  });

  it("lists what the first import could not bring, song by song", async () => {
    const user = userEvent.setup();
    const { connect } = setup();
    connect.mockResolvedValue(
      report({
        failed: [["Canción rota", "sin secciones"]],
        warnings: [["Canción A", "repetición sin definir"]],
      }),
    );
    await fill(user);
    await user.click(screen.getByRole("button", { name: "Conectar" }));
    expect(await screen.findByText(/Canción rota/)).toBeInTheDocument();
    expect(screen.getByText(/sin secciones/)).toBeInTheDocument();
    expect(screen.getByText("Avisos (1)")).toBeInTheDocument();
    expect(screen.getByText(/repetición sin definir/)).toBeInTheDocument();
  });

  it("names the songs Capo no longer sends", async () => {
    const user = userEvent.setup();
    const { connect } = setup();
    connect.mockResolvedValue(report({ missing: ["Canción borrada"] }));
    await fill(user);
    await user.click(screen.getByRole("button", { name: "Conectar" }));
    expect(await screen.findByText("Canción borrada")).toBeInTheDocument();
    expect(screen.getByText("1 que Capo ya no envía")).toBeInTheDocument();
  });

  it.each([
    ["capo_unauthorized", "El token no es válido o fue revocado."],
    ["capo_not_connected", "Capo no está conectado."],
    [
      "locked",
      "Esta acción está apagada para evitar cambios por accidente. Pulsa «Bloqueado» en la barra superior para hacerla.",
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
