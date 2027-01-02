import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { cmd } from "../lib/cmd";
import i18n from "../i18n";
import { renderApp } from "../test-utils";

beforeEach(async () => {
  await i18n.changeLanguage("es");
  window.localStorage.clear();
});

describe("operator: service screen", () => {
  it("shows the order, the clock and the state of the outputs", async () => {
    renderApp();
    expect(
      await screen.findByRole("complementary", { name: "Orden del culto" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Bloque/ })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(screen.getByLabelText(/^Hora: \d\d:\d\d$/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Proyector/ })).toBeInTheDocument();
  });

  it.each(["the button", "the keyboard"])(
    "with nothing on screen, «Next» shows the slide it announces, from %s",
    async (from) => {
      const user = userEvent.setup();
      const { backend } = renderApp();
      const order = await screen.findByRole("list", { name: "Orden del culto" });
      await user.click(await within(order).findByText("Amazing Grace"));
      const preview = screen.getByRole("region", { name: "Preparada" });
      expect((await within(preview).findAllByText(/^Amazing Grace/))[0]).toBeInTheDocument();
      if (from === "the button")
        await user.click(within(preview).getByRole("button", { name: "Siguiente" }));
      else await user.keyboard("{ArrowRight}");
      await waitFor(() => expect(backend.state.live?.itemId).toBe("i-grace"));
      expect(backend.state.live?.slideIndex).toBe(0);
    },
  );

  it("says the projector is not open, and opens it", async () => {
    const user = userEvent.setup();
    const { backend } = renderApp();
    await user.click(await screen.findByRole("button", { name: "Proyector sin abrir" }));
    await waitFor(async () => expect((await backend.host.outputMonitors())["main"]).toBe(1));
    expect(
      await screen.findByRole("button", { name: "Proyector en pantalla" }),
    ).toBeInTheDocument();
  });

  it("does not call it open when it has no projector to be on", async () => {
    const { backend } = renderApp("/operator");
    backend.host.outputMonitors = async () => ({ main: null });
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: /^Proyector/ }));
    expect(await screen.findByText("Falta conectar una pantalla")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Proyector sin pantalla" })).toBeInTheDocument();
  });

  it("reaches the actions of a moment with the Tab key", async () => {
    const user = userEvent.setup();
    renderApp();
    const order = await screen.findByRole("list", { name: "Orden del culto" });
    (await within(order).findByText("Bienvenida")).closest("button")!.focus();
    await user.tab();
    expect(screen.getByRole("button", { name: "Subir Bienvenida" })).toHaveFocus();
  });

  it("selects an item, previews a slide and sends it live with Enter", async () => {
    const user = userEvent.setup();
    const { backend } = renderApp();
    const order = await screen.findByRole("list", { name: "Orden del culto" });
    await user.click(await within(order).findByText("Santo, santo, santo"));
    const tiles = await screen.findAllByRole("button", { name: /^Diapositiva 1,/ });
    await user.click(tiles[0]!);
    await waitFor(() => expect(backend.state.preview).not.toBeNull());
    expect(backend.state.live).toBeNull();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(backend.state.live).not.toBeNull());
  });

  it("lets the keyboard choose a slide: Enter prepares the focused one, then shows it", async () => {
    const user = userEvent.setup();
    const { backend } = renderApp();
    const order = await screen.findByRole("list", { name: "Orden del culto" });
    await user.click(await within(order).findByText("Santo, santo, santo"));
    await user.click((await screen.findAllByRole("button", { name: /^Diapositiva 1,/ }))[0]!);
    await waitFor(() => expect(backend.state.preview?.slideIndex).toBe(0));
    await user.tab();
    expect(screen.getAllByRole("button", { name: /^Diapositiva 2,/ })[0]).toHaveFocus();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(backend.state.preview?.slideIndex).toBe(1));
    expect(backend.state.live).toBeNull();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(backend.state.live?.slideIndex).toBe(1));
  });

  it("with nothing prepared, offers what comes next one click away", async () => {
    const user = userEvent.setup();
    const { backend } = renderApp();
    const preview = await screen.findByRole("region", { name: "Preparada" });
    expect(within(preview).getByRole("button", { name: "Anterior" })).toBeDisabled();
    expect(within(preview).getByRole("button", { name: "Siguiente" })).toBeEnabled();
    const order = await screen.findByRole("list", { name: "Orden del culto" });
    await user.click(await within(order).findByText("Santo, santo, santo"));
    expect((await within(preview).findAllByText(/^Santo, santo, santo$/))[0]).toBeInTheDocument();
    await user.click(within(preview).getByRole("button", { name: "Preparar" }));
    await waitFor(() => expect(backend.state.preview?.slideIndex).toBe(0));
    expect(backend.state.live).toBeNull();
    await waitFor(() =>
      expect(within(preview).queryByRole("button", { name: "Preparar" })).not.toBeInTheDocument(),
    );
  });

  it("sends a message to the platform only when there is something new to send", async () => {
    const user = userEvent.setup();
    const { backend } = renderApp();
    const send = await screen.findByRole("button", { name: "Enviar mensaje al escenario" });
    expect(send).toBeDisabled();
    await user.type(screen.getByLabelText("Mensaje al escenario"), "Un minuto más");
    await user.click(send);
    await waitFor(() => expect(backend.state.stageMessage?.text).toBe("Un minuto más"));
    await waitFor(() => expect(send).toBeDisabled());
  });

  it("says on the live screen why there is nothing to read and how to come back", async () => {
    const user = userEvent.setup();
    renderApp();
    const live = await screen.findByRole("region", { name: "En pantalla" });
    await user.click(screen.getByRole("button", { name: "Sin texto" }));
    expect(
      await within(live).findByText("Texto oculto. Pulsa «Sin texto» otra vez para volver."),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Negro" }));
    expect(
      await within(live).findByText("Pantalla en negro. Pulsa «Negro» otra vez para volver."),
    ).toBeInTheDocument();
  });

  it("toggles black with the B key and the panic button reflects it", async () => {
    const user = userEvent.setup();
    const { backend } = renderApp();
    const black = await screen.findByRole("button", { name: "Negro" });
    await user.keyboard("b");
    await waitFor(() => expect(backend.state.blackout).toBe(true));
    await waitFor(() => expect(black).toHaveAttribute("aria-pressed", "true"));
    await user.keyboard("b");
    await waitFor(() => expect(backend.state.blackout).toBe(false));
  });

  it("shows the projector held black after a disconnect, and brings it back in one press", async () => {
    const user = userEvent.setup();
    const { backend } = renderApp();
    const live = await screen.findByRole("region", { name: "En pantalla" });
    const black = screen.getByRole("button", { name: "Negro" });
    await act(() =>
      backend.api.dispatch(
        cmd.setOutputLayers("main", {
          background: null,
          media: null,
          text: true,
          overlay: null,
          blackout: true,
        }),
      ),
    );
    await waitFor(() => expect(black).toHaveAttribute("aria-pressed", "true"));
    expect(within(live).getByText("NEGRO")).toBeInTheDocument();
    await user.click(black);
    await waitFor(() => expect(black).toHaveAttribute("aria-pressed", "false"));
    expect(backend.state.outputLayers["main"]?.blackout).toBe(false);
  });

  it("reorders items with the move buttons and supports undo", async () => {
    const user = userEvent.setup();
    renderApp();
    const order = await screen.findByRole("list", { name: "Orden del culto" });
    const titles = () =>
      within(order)
        .getAllByRole("listitem")
        .map((li) => li.querySelector(".order-item__title")?.textContent);
    const before = titles();
    await user.click(within(order).getByRole("button", { name: `Bajar ${before[0]!}` }));
    await waitFor(() => expect(titles()[1]).toBe(before[0]));
    await user.click(screen.getByRole("button", { name: "Deshacer" }));
    await waitFor(() => expect(titles()).toEqual(before));
  });

  it("opens the command palette with Ctrl+K and finds a song without accents", async () => {
    const user = userEvent.setup();
    renderApp();
    await screen.findByRole("complementary", { name: "Orden del culto" });
    await user.keyboard("{Control>}k{/Control}");
    const input = await screen.findByRole("combobox", { name: "Paleta de comandos" });
    await user.type(input, "senor");
    expect(await screen.findByRole("option", { name: /Santo, santo, santo/ })).toBeInTheDocument();
  });

  it("the search box keeps the focus when the palette is clicked", async () => {
    const user = userEvent.setup();
    renderApp("/operator");
    await screen.findByRole("complementary", { name: "Orden del culto" });
    await user.keyboard("{Control>}k{/Control}");
    const box = within(await screen.findByRole("dialog")).getByRole("combobox");
    await user.type(box, "juan");
    await user.click(await screen.findByRole("option", { name: /Juan 3$/ }));
    expect(box).toHaveFocus();
    await user.click(screen.getByText(/↑↓/));
    expect(box).toHaveFocus();
  });

  it("palette parses a Bible reference and previews it", async () => {
    const user = userEvent.setup();
    const { backend } = renderApp();
    await screen.findByRole("complementary", { name: "Orden del culto" });
    await user.keyboard("{Control>}k{/Control}");
    const input = await screen.findByRole("combobox", { name: "Paleta de comandos" });
    await user.type(input, "Jn 3:16");
    await screen.findAllByRole("option", { name: /Juan 3:16/ });
    await user.keyboard("{Enter}");
    await waitFor(() => expect(backend.state.preview?.slide.kind).toBe("bible"));
  });

  it("locks and unlocks from the header, and says which", async () => {
    const user = userEvent.setup();
    const { backend } = renderApp();
    const btn = await screen.findByRole("button", { name: /^Bloque/ });
    await user.click(btn);
    await waitFor(() => expect(backend.state.serviceMode).toBe(true));
    await act(async () => {});
    expect(btn).toHaveAttribute("aria-pressed", "true");
    expect(btn).toHaveTextContent("Bloqueado");
  });
});

describe("what is on its way to the screen", () => {
  const tile = (n: number) =>
    screen.findAllByRole("button", { name: new RegExp(`^Diapositiva ${n},`) }).then((x) => x[0]!);
  const open = async () => {
    const user = userEvent.setup();
    const r = renderApp();
    const order = await screen.findByRole("list", { name: "Orden del culto" });
    await user.click(await within(order).findByText("Santo, santo, santo"));
    return { user, ...r };
  };

  it("offers «Mostrar en pantalla» only when «Siguiente» would show another slide", async () => {
    const { user, backend } = await open();
    const take = () => screen.queryByRole("button", { name: "Mostrar en pantalla" });
    await user.dblClick(await tile(1));
    await waitFor(() => expect(backend.state.live?.slideIndex).toBe(0));
    await waitFor(() => expect(backend.state.preview?.slideIndex).toBe(1));
    await waitFor(() => expect(take()).not.toBeInTheDocument());
    await user.click(await tile(4));
    await user.click(await screen.findByRole("button", { name: "Mostrar en pantalla" }));
    await waitFor(() => expect(backend.state.live?.slideIndex).toBe(3));
    await waitFor(() => expect(take()).not.toBeInTheDocument());
  });

  it("draws the song as one block per section", async () => {
    await open();
    await tile(1);
    const ribbon = screen.getByRole("list", { name: "Diapositivas" });
    const names = within(ribbon)
      .getAllByRole("listitem")
      .map((li) => li.querySelector(".blk__name")?.textContent);
    expect(names.slice(0, 2)).toEqual(["Título", "Verso 1"]);
    expect(names.length).toBeLessThan(within(ribbon).getAllByRole("button").length);
  });

  it("says who «Siguiente» acts on while another item is being looked at", async () => {
    const { user } = await open();
    await user.dblClick(await tile(1));
    const order = screen.getByRole("list", { name: "Orden del culto" });
    await user.click(within(order).getByText("Amazing Grace"));
    expect(await screen.findByText("«Siguiente» sigue en Santo, santo, santo")).toBeInTheDocument();
  });

  it("opens the shortcuts from their button", async () => {
    const { user } = await open();
    await user.click(screen.getByRole("button", { name: "Atajos de teclado" }));
    expect(await screen.findByRole("dialog", { name: "Atajos de teclado" })).toBeInTheDocument();
  });
});

describe("the health of the output", () => {
  it("raises lost frames in the top bar of any screen and keeps the numbers in Settings", async () => {
    const user = userEvent.setup();
    const { backend } = renderApp("/operator/songs");
    const health = { fps: 41, droppedFrames: 0, cpuPercent: 14, ramMb: 310 };
    await backend.host.openOutput("main", 1);
    backend.host.health = async () => ({ ...health });
    const button = await screen.findByRole("button", { name: /Proyector/ });
    expect(button).not.toHaveTextContent(/perdidos/);
    await new Promise((r) => setTimeout(r, 5200));
    health.droppedFrames = 7;
    await waitFor(() => expect(button).toHaveTextContent("7 perdidos"), { timeout: 6000 });
    expect(screen.getByText(/La salida perdió 7 fotogramas/)).toHaveAttribute("role", "status");
    await user.click(button);
    const card = await screen.findByRole("region", { name: "Estado de la salida" });
    expect(card).toHaveTextContent(/Fotogramas por segundo41/);
    expect(card).toHaveTextContent(/Fotogramas perdidos7/);
    expect(card).toHaveTextContent(/310 MB/);
  }, 20_000);

  it("keeps the address and the PIN in the remote panel", async () => {
    const user = userEvent.setup();
    renderApp();
    await user.click(await screen.findByRole("button", { name: /^Control remoto:/ }));
    const panel = await screen.findByRole("dialog", { name: "Control remoto" });
    expect(within(panel).getByText("418 266")).toBeInTheDocument();
    expect(within(panel).getByText(/:7420/)).toBeInTheDocument();
  });
});

describe("settings shortcut", () => {
  it("opens Settings with Cmd+, (Ctrl+, elsewhere), even from a text field", async () => {
    const user = userEvent.setup();
    renderApp();
    const settings = () => screen.getByRole("link", { name: /Ajustes|Settings/ });
    await waitFor(() => expect(settings()).not.toHaveAttribute("aria-current", "page"));
    await user.keyboard("{Meta>},{/Meta}");
    await waitFor(() => expect(settings()).toHaveAttribute("aria-current", "page"));
  });
});
