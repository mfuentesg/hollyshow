import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CapoConfig, CapoSyncReport } from "../../api/host";
import i18n from "../../i18n";
import { renderApp } from "../../test-utils";

const report = (o: Partial<CapoSyncReport> = {}): CapoSyncReport => ({
  added: 1,
  updated: 2,
  skipped: 0,
  failed: [],
  warnings: [],
  missing: [],
  ...o,
});
const CONNECTED: CapoConfig = {
  url: "https://capo.example.com",
  connected: true,
  lastSync: new Date(Date.now() - 5 * 60_000).toISOString(),
};

function setup(cfg: CapoConfig = CONNECTED, path = "/operator/songs") {
  const r = renderApp(path);
  vi.spyOn(r.backend.host, "capoGetConfig").mockImplementation(async () => cfg);
  const sync = vi.spyOn(r.backend.host, "capoSync").mockResolvedValue(report());
  return { ...r, sync };
}
const box = () => screen.findByRole("region", { name: "Canciones de Capo" });
const button = async () => within(await box()).findByRole("button", { name: "Sincronizar" });

beforeEach(async () => {
  await i18n.changeLanguage("es");
  window.localStorage.clear();
});

describe("Capo sync on the songs screen", () => {
  it("syncs right there and says when and what changed", async () => {
    const user = userEvent.setup();
    const { sync } = setup();
    expect(within(await box()).queryByText(/Ajustes/)).not.toBeInTheDocument();
    const b = await button();
    expect(await screen.findByText(/hace 5 minutos/)).toBeInTheDocument();
    await user.click(b);
    await waitFor(() => expect(sync).toHaveBeenCalledTimes(1));
    expect(await screen.findByText("1 nueva, 2 actualizadas")).toHaveAttribute("role", "status");
  });

  it("says so when nothing changed", async () => {
    const user = userEvent.setup();
    const { sync } = setup();
    sync.mockResolvedValue(report({ added: 0, updated: 0 }));
    await user.click(await button());
    expect(await screen.findByText("Todo está al día")).toBeInTheDocument();
  });

  it("shows it is working, and keeps the result after leaving the screen", async () => {
    const user = userEvent.setup();
    const { sync } = setup();
    let done!: (r: CapoSyncReport) => void;
    sync.mockReturnValue(new Promise((r) => (done = r)));
    await user.click(await button());
    expect(await screen.findByRole("button", { name: "Sincronizando…" })).toHaveAttribute(
      "aria-busy",
      "true",
    );
    await user.click(screen.getByRole("link", { name: "Culto" }));
    done(report());
    await user.click(screen.getByRole("link", { name: "Canciones" }));
    expect(await screen.findByText("1 nueva, 2 actualizadas")).toBeInTheDocument();
  });

  it("lists the songs to fix in Capo with their reasons", async () => {
    const user = userEvent.setup();
    const { sync } = setup();
    sync.mockResolvedValue(
      report({
        failed: [["Canción rota", "sin secciones"]],
        warnings: [["Canción A", "repetición sin definir"]],
      }),
    );
    await user.click(await button());
    await user.click(await screen.findByRole("button", { name: "Ver 2 por revisar" }));
    const dialog = await screen.findByRole("dialog", { name: "Canciones por revisar en Capo" });
    expect(within(dialog).getByText("Canción rota")).toBeInTheDocument();
    expect(within(dialog).getByText(/repetición sin definir/)).toBeInTheDocument();
  });

  it("explains a failure and leads to the connection when that is the cause", async () => {
    const user = userEvent.setup();
    const { sync } = setup();
    sync.mockRejectedValue({ code: "capo_unauthorized", message: "raw" });
    await user.click(await button());
    expect(await screen.findByRole("alert")).toHaveTextContent("El token no es válido");
    expect(screen.queryByText("raw")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Revisar conexión" }));
    expect(await screen.findByRole("heading", { name: "Capo" })).toBeInTheDocument();
  });

  it("without a connection, says what it is for and leads to connecting", async () => {
    const user = userEvent.setup();
    setup({ url: null, connected: false, lastSync: null });
    const b = await box();
    expect(within(b).queryByRole("button", { name: "Sincronizar" })).not.toBeInTheDocument();
    await user.click(await within(b).findByRole("button", { name: "Conectar Capo" }));
    expect(await screen.findByLabelText("URL de Capo")).toBeInTheDocument();
  });

  it("shows the corrected lyrics of the open song, unless it has unsaved edits", async () => {
    const user = userEvent.setup();
    const { backend, sync } = setup(CONNECTED, "/operator/songs/song-santo");
    const correct = (title: string) => async () => {
      const { song } = await backend.api.query({ kind: "getSong", id: "song-santo" });
      await backend.host.saveSong({ ...song!, title });
      return report();
    };
    sync.mockImplementation(correct("Corregida"));
    await screen.findByLabelText("Título");
    await user.click(await button());
    await waitFor(() => expect(screen.getByLabelText("Título")).toHaveValue("Corregida"));

    await user.type(screen.getByLabelText("Título"), " a mano");
    sync.mockImplementation(correct("Otra"));
    await user.click(await button());
    expect(await screen.findByText("Esta canción cambió en Capo")).toBeInTheDocument();
    expect(screen.getByLabelText("Título")).toHaveValue("Corregida a mano");
  });
});
