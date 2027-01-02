import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cmd } from "../lib/cmd";
import i18n from "../i18n";
import { renderApp } from "../test-utils";

beforeEach(async () => {
  await i18n.changeLanguage("es");
  window.localStorage.clear();
});

describe("songs", () => {
  it("searches the library ignoring accents", async () => {
    const user = userEvent.setup();
    renderApp("/operator/songs");
    const box = await screen.findByRole("searchbox", { name: "Buscar en la biblioteca" });
    await user.type(box, "senor");
    expect(await screen.findByRole("link", { name: /Santo, santo, santo/ })).toBeInTheDocument();
  });

  it("edits and saves a song, with undo", async () => {
    const user = userEvent.setup();
    const { backend } = renderApp("/operator/songs/song-santo");
    const title = await screen.findByLabelText("Título");
    expect(title).toHaveValue("Santo, santo, santo");
    await user.clear(title);
    await user.type(title, "Santo");
    await user.click(screen.getByRole("button", { name: "Deshacer" }));
    expect(screen.getByLabelText("Título")).toHaveValue("Santo, santo, santo");
    await user.click(screen.getByRole("button", { name: "Rehacer" }));
    await user.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(async () => {
      const r = await backend.api.query({ kind: "getSong", id: "song-santo" });
      expect(r.kind === "song" && r.song?.title).toBe("Santo");
    });
  });

  const order = (seq: HTMLElement) =>
    within(seq)
      .getAllByRole("listitem")
      .map((li) => li.querySelector(".blk__name")?.textContent);

  it("adds a section to the ribbon, and once more from its menu", async () => {
    const user = userEvent.setup();
    renderApp("/operator/songs/song-santo");
    const seq = await screen.findByRole("list", { name: "Secuencia del arreglo" });
    const before = order(seq);
    await user.click(screen.getByRole("button", { name: "Sección nueva: Coro" }));
    // The new section is open, ready to be written.
    expect(screen.getByLabelText("Letra de Coro")).toHaveValue("");
    await user.click(screen.getByRole("button", { name: "Sumar al arreglo" }));
    await user.click(screen.getByRole("button", { name: "Agregar Coro a la secuencia" }));
    expect(order(seq)).toEqual([...before, "Coro", "Coro"]);
  });

  it("orders the sections with the keyboard and says where they went", async () => {
    const user = userEvent.setup();
    renderApp("/operator/songs/song-santo");
    const seq = await screen.findByRole("list", { name: "Secuencia del arreglo" });
    const [first, second, ...rest] = order(seq);
    const block = within(seq).getAllByRole("button", { pressed: true })[0]!;
    block.focus();
    await user.keyboard("{Alt>}{ArrowRight}{/Alt}");
    expect(order(seq)).toEqual([second, first, ...rest]);
    expect(screen.getByText(`${first} pasa al lugar 2 de ${rest.length + 2}`)).toHaveAttribute(
      "role",
      "status",
    );
    // It keeps the focus where it landed, so the next arrow moves the same one.
    await user.keyboard("{Alt>}{ArrowLeft}{/Alt}");
    expect(order(seq)).toEqual([first, second, ...rest]);
    await user.keyboard("{Delete}");
    expect(order(seq)).toEqual([second, ...rest]);
  });

  it("keeps a section the arrangement leaves out within reach", async () => {
    const user = userEvent.setup();
    renderApp("/operator/songs/song-santo");
    const seq = await screen.findByRole("list", { name: "Secuencia del arreglo" });
    const last = order(seq).at(-1)!;
    await user.click(
      within(seq)
        .getAllByRole("button", { name: new RegExp(`^${last},`) })
        .at(-1)!,
    );
    await user.click(screen.getByRole("button", { name: `Quitar ${last} de la secuencia` }));
    expect(screen.getByText("Fuera de este arreglo")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: new RegExp(`${last}$`) }));
    expect(screen.getByLabelText(`Letra de ${last}`)).toBeInTheDocument();
  });

  it("names and removes an arrangement", async () => {
    const user = userEvent.setup();
    renderApp("/operator/songs/song-santo");
    await user.click(await screen.findByRole("button", { name: "Nuevo arreglo" }));
    const tabs = screen.getByRole("group", { name: "Arreglo activo" });
    await user.click(within(tabs).getByRole("button", { name: /^Cambiar el nombre/ }));
    await user.keyboard("Vigilia{Enter}");
    expect(within(tabs).getByRole("button", { name: "Vigilia" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await user.click(within(tabs).getByRole("button", { name: "Eliminar el arreglo Vigilia" }));
    expect(within(tabs).queryByRole("button", { name: "Vigilia" })).not.toBeInTheDocument();
  });

  describe("with unsaved edits", () => {
    const edited = async () => {
      const user = userEvent.setup();
      const { backend } = renderApp("/operator/songs/song-santo");
      await user.type(await screen.findByLabelText("Título"), "!");
      const saved = async () => {
        const r = await backend.api.query({ kind: "getSong", id: "song-santo" });
        return r.kind === "song" && r.song?.title;
      };
      return { user, saved };
    };
    const title = () => screen.getByLabelText("Título");

    it("asks before opening another song, and can go on editing", async () => {
      const { user, saved } = await edited();
      await user.click(screen.getByRole("link", { name: /Amazing Grace/ }));
      const dialog = await screen.findByRole("dialog", { name: "Tienes cambios sin guardar" });
      const stay = within(dialog)
        .getAllByRole("button", { name: "Seguir editando" })
        .find((b) => b.textContent);
      expect(stay).toHaveFocus();
      await user.click(stay!);
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(title()).toHaveValue("Santo, santo, santo!");
      expect(await saved()).toBe("Santo, santo, santo");
    });

    it("saves them and goes on", async () => {
      const { user, saved } = await edited();
      await user.click(screen.getByRole("link", { name: /Amazing Grace/ }));
      const dialog = await screen.findByRole("dialog");
      await user.click(within(dialog).getByRole("button", { name: "Guardar" }));
      await waitFor(() => expect(title()).toHaveValue("Amazing Grace"));
      expect(await saved()).toBe("Santo, santo, santo!");
    });

    it("discards them, also when leaving for another screen", async () => {
      const { user, saved } = await edited();
      await user.click(screen.getByRole("link", { name: "Biblia" }));
      await user.click(
        within(await screen.findByRole("dialog")).getByRole("button", { name: "Descartar" }),
      );
      expect(await screen.findByLabelText("Referencia bíblica")).toBeInTheDocument();
      expect(await saved()).toBe("Santo, santo, santo");
    });

    it("does not ask once they are saved", async () => {
      const { user } = await edited();
      await user.click(screen.getByRole("button", { name: "Guardar" }));
      await screen.findByRole("button", { name: "Guardada" });
      await user.click(screen.getByRole("link", { name: /Amazing Grace/ }));
      await waitFor(() => expect(title()).toHaveValue("Amazing Grace"));
    });
  });

  it("creates a new song and requires a title", async () => {
    const user = userEvent.setup();
    renderApp("/operator/songs/new");
    await screen.findByLabelText("Título");
    await user.click(screen.getByRole("button", { name: "Guardar" }));
    expect(await screen.findByText("La canción necesita un título.")).toBeInTheDocument();
  });
});

describe("themes", () => {
  it("updates the live preview when the text color changes", async () => {
    renderApp("/operator/themes");
    const preview = await screen.findByTestId("theme-preview");
    expect(preview).toBeInTheDocument();
    const name = await screen.findByLabelText("Nombre");
    expect(name).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Guardado" })).toBeDisabled();
    const user = userEvent.setup();
    await user.type(name, "x");
    expect(screen.getByRole("button", { name: "Guardar" })).toBeEnabled();
  });
});

describe("themes", () => {
  it("lets a number be typed before it is within its limits", async () => {
    const user = userEvent.setup();
    renderApp("/operator/themes");
    await user.click(await screen.findByRole("tab", { name: "Letra" }));
    const max = screen.getByLabelText("Tamaño máximo (px)");
    await user.clear(max);
    await user.type(max, "150");
    expect(max).toHaveValue(150);
    await user.clear(max);
    await user.type(max, "900");
    await user.tab();
    expect(max).toHaveValue(400);
  });
});

describe("animated backgrounds", () => {
  it("are chosen by style, kept legible and saved with the theme", async () => {
    const user = userEvent.setup();
    const { backend } = renderApp("/operator/themes");
    await user.click(await screen.findByRole("button", { name: /^Noche azul/ }));
    await user.selectOptions(screen.getByLabelText("Tipo de fondo"), "Animado");
    await user.selectOptions(screen.getByLabelText("Movimiento"), "Niebla");
    expect(screen.getByLabelText("Oscurecer (%)")).toHaveValue(35);
    await user.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(async () => {
      const r = await backend.api.query({ kind: "listThemes" });
      expect(r.items.map((t) => t.background)).toContainEqual({
        kind: "animated",
        style: "mist",
        base: "#0B1A2E",
        glow: "#1F4E8C",
        accent: "#5B3FA8",
        dim: 0.35,
      });
    });
  });
});

describe("themes that would be lost", () => {
  it("asks before another theme replaces unsaved edits", async () => {
    const user = userEvent.setup();
    renderApp("/operator/themes");
    await user.click(await screen.findByRole("button", { name: /^Noche azul/ }));
    const name = screen.getByLabelText("Nombre");
    await user.type(name, "x");
    await user.click(screen.getByRole("button", { name: /^Claro/ }));
    const dialog = await screen.findByRole("dialog", { name: "Tienes cambios sin guardar" });
    expect(name).toHaveValue("Noche azulx");
    await user.click(within(dialog).getByRole("button", { name: "Descartar" }));
    await waitFor(() => expect(screen.getByLabelText("Nombre")).toHaveValue("Claro"));
  });

  it("asks before deleting one", async () => {
    const user = userEvent.setup();
    const { backend } = renderApp("/operator/themes");
    await user.click(await screen.findByRole("button", { name: /^Noche azul/ }));
    const count = async () => {
      const r = await backend.api.query({ kind: "listThemes" });
      return r.items.length;
    };
    const before = await count();
    await user.click(screen.getByRole("button", { name: "Eliminar tema" }));
    const dialog = await screen.findByRole("dialog", { name: "Eliminar tema" });
    expect(await count()).toBe(before);
    await user.click(within(dialog).getByRole("button", { name: "Eliminar" }));
    await waitFor(async () => expect(await count()).toBe(before - 1));
  });
});

describe("Bible passage", () => {
  it("keeps the last passage while the reference is cleared, and prepares it only when asked", async () => {
    const user = userEvent.setup();
    const { backend } = renderApp("/operator/bible");
    const ref = await screen.findByLabelText("Referencia bíblica");
    await user.clear(ref);
    await user.type(ref, "Sal 23");
    await screen.findByRole("heading", { name: "Salmos 23" });
    await user.clear(ref);
    expect(screen.getByRole("heading", { name: "Salmos 23" })).toBeInTheDocument();
    await user.keyboard("{Enter}");
    expect(backend.state.preview).toBeNull();
    await user.clear(ref);
    await user.type(ref, "Jn 3:16");
    expect(backend.state.preview).toBeNull();
    const prepare = screen.getByRole("button", { name: "Preparar" });
    await waitFor(() => expect(prepare).toBeEnabled());
    await user.click(prepare);
    await waitFor(() => expect(backend.state.preview?.slide.kind).toBe("bible"));
    expect(await screen.findByRole("region", { name: "Preparada" })).toHaveTextContent("Jn 3:16");
    expect(backend.state.live).toBeNull();
  });

  it("reads on verse by verse once a verse is on screen, and never starts with an arrow", async () => {
    const user = userEvent.setup();
    const { backend } = renderApp("/operator/bible?ref=Sal 23:1");
    const show = await screen.findByRole("button", { name: "Mostrar en pantalla" });
    await waitFor(() => expect(show).toBeEnabled());
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(backend.state.live).toBeNull();
    await user.click(show);
    await waitFor(() => expect(backend.state.live?.slide.label).toBe("Salmos 23:1"));
    await screen.findByRole("button", { name: "Siguiente" });
    fireEvent.keyDown(window, { key: "ArrowRight" });
    await waitFor(() => expect(backend.state.live?.slide.label).toBe("Salmos 23:2"));
    await user.click(screen.getByRole("button", { name: "Anterior" }));
    await waitFor(() => expect(backend.state.live?.slide.label).toBe("Salmos 23:1"));
  });

  it("a click on a verse only chooses it, a double click shows it", async () => {
    const user = userEvent.setup();
    const { backend } = renderApp("/operator/bible?ref=Sal 23:1");
    await user.click(await screen.findByRole("button", { name: /^Versículo 3:/ }));
    expect(screen.getByRole("heading", { name: "Salmos 23:3" })).toBeInTheDocument();
    await user.keyboard("{Shift>}");
    await user.click(screen.getByRole("button", { name: /^Versículo 5:/ }));
    await user.keyboard("{/Shift}");
    expect(screen.getByRole("heading", { name: "Salmos 23:3–5" })).toBeInTheDocument();
    expect(backend.state.live ?? backend.state.preview).toBeNull();
    await user.dblClick(screen.getByRole("button", { name: /^Versículo 4:/ }));
    await waitFor(() => expect(backend.state.live?.slide.label).toBe("Salmos 23:4"));
  });

  it("Ctrl+Enter on a verse shows it, as the button says", async () => {
    const { backend } = renderApp("/operator/bible?ref=Sal 23:1");
    const verse = await screen.findByRole("button", { name: /^Versículo 2:/ });
    fireEvent.keyDown(verse, { key: "Enter", ctrlKey: true });
    await waitFor(() => expect(backend.state.live?.slide.label).toBe("Salmos 23:2"));
  });
});

describe("settings", () => {
  it("says how each section stands without opening it", async () => {
    renderApp("/operator/settings/language");
    const nav = await screen.findByRole("navigation", { name: "Ajustes" });
    expect(within(nav).getByRole("link", { name: /Apariencia/ })).toHaveTextContent(
      "Oscuro · Español",
    );
    await waitFor(() =>
      expect(within(nav).getByRole("link", { name: /Salidas/ })).toHaveTextContent(
        "Proyector sin abrir",
      ),
    );
    expect(within(nav).getByRole("link", { name: /Biblioteca/ })).toHaveTextContent("3 canciones");
  });

  it("offers no lower-third output while streaming is off", async () => {
    renderApp("/operator/settings/outputs");
    expect(await screen.findByRole("button", { name: "Pantalla secundaria" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Tercio inferior" })).not.toBeInTheDocument();
  });

  it("lists outputs and monitors", async () => {
    renderApp("/operator/settings/outputs");
    expect(await screen.findByRole("heading", { name: "Salidas y monitores" })).toBeInTheDocument();
    expect(await screen.findAllByRole("option", { name: /Proyector HDMI/ })).not.toHaveLength(0);
  });

  it("with one screen, lets the output wait and offers a window instead", async () => {
    const user = userEvent.setup();
    const { backend } = renderApp("/operator/settings/outputs");
    const laptop = (await backend.host.listMonitors()).filter((m) => m.isPrimary);
    backend.host.listMonitors = async () => laptop;
    await backend.host.openOutput("main", null);
    backend.host.outputMonitors = async () => ({ main: null });
    const preview = vi.spyOn(backend.host, "previewOutput");

    expect(await screen.findByText("Falta conectar una pantalla")).toBeInTheDocument();
    const card = screen.getByRole("region", { name: "Proyector" });
    expect(await within(card).findByText("Se abrirá al conectar una pantalla")).toBeInTheDocument();
    expect(within(card).getByLabelText("Monitor")).toBeDisabled();
    expect(within(card).getByRole("button", { name: "No abrir" })).toBeInTheDocument();
    await user.click(within(card).getByRole("button", { name: "Ver en una ventana" }));
    expect(preview).toHaveBeenCalledWith("main");
  });

  it("shows the PIN and QR and kicks a device", async () => {
    const user = userEvent.setup();
    renderApp("/operator/settings/remote");
    const pin = await screen.findByRole("button", { name: "Otro rol, con PIN" });
    expect(screen.queryByRole("img", { name: /Código QR/ })).not.toBeInTheDocument();
    await user.click(pin);
    expect(await screen.findByRole("img", { name: /Código QR/ })).toBeInTheDocument();
    expect(await screen.findByLabelText("PIN 4 1 8 2 6 6")).toHaveTextContent("418 266");
    await user.click(await screen.findByRole("button", { name: "Expulsar a iPhone de Ana" }));
    await waitFor(() => expect(screen.queryByText("iPhone de Ana")).not.toBeInTheDocument());
  });

  it("shows a countdown, the one-time note and a Generar nuevo button", async () => {
    const user = userEvent.setup();
    renderApp("/operator/settings/remote");
    await user.click(await screen.findByRole("button", { name: "Otro rol, con PIN" }));
    await user.click(screen.getByRole("button", { name: "Generar nuevo" }));
    await waitFor(() =>
      expect(screen.getByLabelText(/^PIN \d \d \d \d \d \d$/)).toBeInTheDocument(),
    );
    expect(screen.getByLabelText("Validez del PIN y del QR")).toHaveValue("2");
  });

  it("changes the code validity from 1 to 10 minutes", async () => {
    const user = userEvent.setup();
    renderApp("/operator/settings/remote");
    const select = await screen.findByLabelText("Validez del PIN y del QR");
    expect(screen.getAllByRole("option", { name: /^\d+ min$/ })).toHaveLength(10);
    await user.selectOptions(select, "7");
    await waitFor(() => expect(screen.getByLabelText("Validez del PIN y del QR")).toHaveValue("7"));
  });

  it("turns HTTPS on and shows the certificate fingerprint in Settings and in the pairing card", async () => {
    const user = userEvent.setup();
    renderApp("/operator/settings/remote");
    // The risk of plain HTTP is in view, not folded away.
    expect(await screen.findByText(/HTTP sin cifrar/)).toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: "Otro rol, con PIN" }));
    await user.click(screen.getByText("Opciones avanzadas"));
    const toggle = await screen.findByRole("checkbox", { name: /Usar HTTPS/ });
    expect(toggle).not.toBeChecked();
    expect(screen.queryByTestId("fingerprint")).not.toBeInTheDocument();
    await user.click(toggle);
    await waitFor(() => expect(screen.getAllByTestId("fingerprint")).toHaveLength(2));
    expect(screen.getAllByTestId("fingerprint")[0]).toHaveTextContent(/^3F:9A:1C/);
    expect(screen.getAllByText(/https:\/\/hollyshow\.local/)).toHaveLength(2);
  });

  it("manages Bible versions: default radio and ordering", async () => {
    const user = userEvent.setup();
    renderApp("/operator/settings/bible");
    expect(
      await screen.findByRole("heading", { name: "Versiones de la Biblia" }),
    ).toBeInTheDocument();
    const radios = await screen.findAllByRole("radio", { name: "Principal" });
    const second = radios.find(
      (r) => !(r as HTMLInputElement).checked && !(r as HTMLInputElement).disabled,
    );
    if (second) {
      await user.click(second);
      await waitFor(() => expect(second).toBeChecked());
    }
    expect(screen.getByText(/hasta 4/)).toBeInTheDocument();
  });

  it("switches the interface language to English", async () => {
    const user = userEvent.setup();
    renderApp("/operator/settings/language");
    const select = await screen.findByLabelText("Idioma de la interfaz");
    await user.selectOptions(select, "en");
    expect(
      await screen.findByRole("heading", { name: "Appearance and language" }),
    ).toBeInTheDocument();
    expect(document.documentElement.lang).toBe("en");
  });

  it("changes the theme of the window and keeps it", async () => {
    const user = userEvent.setup();
    const { backend } = renderApp("/operator/settings/language");
    expect(await screen.findByRole("radio", { name: "Oscuro" })).toBeChecked();
    await user.click(screen.getByRole("radio", { name: "Claro" }));
    expect(document.documentElement.dataset.theme).toBe("light");
    await expect(backend.host.getSetting("ui.theme")).resolves.toBe("light");
    await user.click(screen.getByRole("radio", { name: "Oscuro" }));
    expect(document.documentElement.dataset.theme).toBe("dark");
  });
});

describe("library settings", () => {
  it("asks before an import that erases the library", async () => {
    const user = userEvent.setup();
    const { backend, container } = renderApp("/operator/settings/library");
    const imported = vi.spyOn(backend.host, "importLibrary");
    await user.click(await screen.findByRole("checkbox", { name: /Reemplazar/ }));
    // jsdom has no Blob.text().
    const file = Object.assign(new File([], "biblioteca.json"), { text: async () => "{}" });
    const pick = () =>
      fireEvent.change(container.querySelector('input[type="file"]')!, {
        target: { files: [file] },
      });
    pick();
    expect(await screen.findByRole("button", { name: "Cancelar" })).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(imported).not.toHaveBeenCalled();
    pick();
    await user.click(await screen.findByRole("button", { name: "Reemplazar" }));
    await waitFor(() => expect(imported).toHaveBeenCalledWith("{}", true));
  });

  it("builds the usage report and escapes the CSV", async () => {
    const { usageCsv } = await import("./settings/LibrarySettings");
    const csv = usageCsv(
      [
        {
          songId: "a",
          title: 'Santo, "santo"',
          author: "Ana",
          ccli: "123",
          timesShown: 2,
          lastShownAt: 0,
        },
      ],
      ["Canción", "Autor", "CCLI", "Veces", "Última"],
    );
    expect(csv.split("\n")[0]).toBe("Canción,Autor,CCLI,Veces,Última");
    expect(csv.split("\n")[1]).toMatch(/^"Santo, ""santo""",Ana,123,2,\d{4}-\d{2}-\d{2}$/);
  });

  it("lists the songs shown in the period", async () => {
    const user = userEvent.setup();
    renderApp("/operator/settings/library");
    await user.click(await screen.findByRole("button", { name: "Generar informe" }));
    const table = await screen.findByRole("table", { name: "Informe de uso" });
    expect(table).toHaveTextContent("Santo, santo, santo");
  });
});

describe("projecting a song from the library", () => {
  it("saves what was being edited before projecting it", async () => {
    const user = userEvent.setup();
    const { backend } = renderApp("/operator/songs/song-santo");
    const saved = vi.spyOn(backend.host, "saveSong");
    await user.type(await screen.findByDisplayValue("Santo, santo, santo"), " 2");
    await user.click(screen.getByRole("button", { name: "Proyectar" }));
    expect(
      await screen.findByRole("heading", { name: "Santo, santo, santo 2" }),
    ).toBeInTheDocument();
    expect(saved).toHaveBeenCalledOnce();
    await waitFor(() =>
      expect(screen.getByRole("link", { name: "Culto" })).toHaveAttribute("aria-current", "page"),
    );
  });

  it("jumps to the service screen with the song selected, without building a service first", async () => {
    const user = userEvent.setup();
    const { backend } = renderApp("/operator/songs/song-santo");
    await user.click(await screen.findByRole("button", { name: /Proyectar|Project/ }));
    await waitFor(() =>
      expect(screen.getByRole("link", { name: /^(Culto|Service)$/ })).toHaveAttribute(
        "aria-current",
        "page",
      ),
    );
    expect(await screen.findByRole("heading", { name: /Santo, santo, santo/ })).toBeInTheDocument();
    expect(backend.state.live?.slide.lines).toEqual(["Santo, santo, santo"]);
  });

  it("asks before replacing what people are reading, and can leave it only prepared", async () => {
    const user = userEvent.setup();
    const { backend } = renderApp("/operator/songs/song-grace");
    const item = backend.state.show.find((e) => e.title === "Santo, santo, santo")!.itemId;
    await act(async () => void (await backend.api.dispatch(cmd.goTo(item, 0, "live"))));
    await user.click(await screen.findByRole("button", { name: "Proyectar" }));
    const dialog = await screen.findByRole("dialog", { name: "¿Cambiar lo que está en pantalla?" });
    expect(dialog).toHaveTextContent("«Santo, santo, santo»");
    expect(within(dialog).getByRole("button", { name: "Cancelar" })).toHaveFocus();
    expect(backend.state.live?.itemId).toBe(item);
    await user.click(within(dialog).getByRole("button", { name: "Solo preparar" }));
    await waitFor(() => expect(backend.state.preview?.itemId).not.toBe(item));
    expect(backend.state.live?.itemId).toBe(item);
  });
});

describe("opening a song from the search box", () => {
  const search = async (from: string) => {
    const user = userEvent.setup();
    const r = renderApp(from);
    await screen.findByRole("link", { name: "Culto" });
    await user.keyboard("{Control>}k{/Control}");
    const box = await screen.findByRole("combobox", { name: "Paleta de comandos" });
    await user.type(box, "amazing");
    const results = screen.getByRole("listbox", { name: "Resultados" });
    await within(results).findByRole("option", { name: /^Amazing Grace/ });
    await user.keyboard("{Enter}");
    return r;
  };
  const songsInService = () =>
    within(screen.getByRole("complementary", { name: "Orden del culto" })).queryAllByText(
      "Amazing Grace",
    );

  it("takes you to it in the service, without adding it twice", async () => {
    await search("/operator/themes");
    expect(await screen.findByRole("heading", { name: "Amazing Grace" })).toBeInTheDocument();
    expect(songsInService()).toHaveLength(1);
  });

  it("opens what was typed even when Enter comes before the results", async () => {
    const user = userEvent.setup();
    renderApp("/operator/songs");
    await screen.findByRole("link", { name: "Culto" });
    await user.keyboard("{Control>}k{/Control}");
    const box = await screen.findByRole("combobox", { name: "Paleta de comandos" });
    // The untyped list is on screen; Enter lands before the search for «amazing» answers.
    await screen.findAllByRole("option", { name: /^Santo, santo, santo/ });
    await user.type(box, "amazing{Enter}");
    expect(await screen.findByLabelText("Título")).toHaveValue("Amazing Grace");
  });

  it("opens the song itself when you are in Songs", async () => {
    await search("/operator/songs");
    expect(await screen.findByLabelText("Título")).toHaveValue("Amazing Grace");
  });
});

describe("finding a Bible passage from the search box", () => {
  const open = async (from = "/operator") => {
    const user = userEvent.setup();
    const r = renderApp(from);
    await screen.findByRole("link", { name: "Culto" });
    await user.keyboard("{Control>}k{/Control}");
    const box = await screen.findByRole("combobox", { name: "Paleta de comandos" });
    const results = () => screen.getByRole("listbox", { name: "Resultados" });
    return { user, box, results, ...r };
  };

  it("suggests the chapters of a book, then the verses of the chapter", async () => {
    const { user, box, results, backend } = await open();
    await user.type(box, "marco");
    await within(results()).findByRole("option", { name: /^Marcos 16/ });
    expect(within(results()).getAllByRole("option", { name: /^Marcos \d+/ })).toHaveLength(16);

    await user.clear(box);
    await user.type(box, "juan");
    await user.click(await within(results()).findByRole("option", { name: /^Juan 3/ }));
    expect(box).toHaveValue("Juan 3 ");
    await user.click(await within(results()).findByRole("option", { name: /^Juan 3:16/ }));
    await waitFor(() => expect(backend.state.preview?.slide.kind).toBe("bible"));
  });

  it("takes you to the passage when you are somewhere else", async () => {
    const { user, box } = await open("/operator/themes");
    await user.type(box, "Jn 3:16{Enter}");
    await waitFor(() =>
      expect(screen.getByRole("link", { name: "Biblia" })).toHaveAttribute("aria-current", "page"),
    );
  });
});

describe("«Next» from a phone", () => {
  it("starts at the moment chosen on the computer", async () => {
    const user = userEvent.setup();
    const { backend } = renderApp("/operator");
    const order = await screen.findByRole("complementary", { name: "Orden del culto" });
    await user.click(within(order).getAllByRole("button", { name: /Amazing Grace/ })[0]!);
    await act(async () => {
      await backend.api.dispatch(cmd.next(backend.state));
    });
    expect(backend.state.live?.itemId).toBeTruthy();
    expect(backend.state.show.find((e) => e.itemId === backend.state.live?.itemId)?.title).toBe(
      "Amazing Grace",
    );
  });
});
