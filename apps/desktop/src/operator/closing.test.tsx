import { act, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type * as HostEvents from "../hooks/useHostEvents";
import i18n from "../i18n";
import { renderApp } from "../test-utils";

const events: Record<string, Array<() => void>> = {};
vi.mock("../hooks/useHostEvents", async (original) => ({
  ...(await original<typeof HostEvents>()),
  useHostEvents: (handlers: Record<string, () => void>) => {
    for (const [name, run] of Object.entries(handlers)) events[name] = [run];
  },
}));

beforeEach(async () => {
  await i18n.changeLanguage("es");
});

describe("closing the window with unsaved edits", () => {
  it("tells the host there is something to lose, and asks before quitting", async () => {
    const user = userEvent.setup();
    const { backend } = renderApp("/operator/songs/song-santo");
    const dirty = vi.spyOn(backend.host, "setUnsaved");
    const quit = vi.spyOn(backend.host, "quitApp");

    await user.type(await screen.findByLabelText("Título"), "x");
    expect(dirty).toHaveBeenLastCalledWith(true);

    act(() => events.closeUnsaved!.forEach((run) => run()));
    const dialog = await screen.findByRole("dialog", { name: "Tienes cambios sin guardar" });
    expect(quit).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Descartar" }));
    expect(quit).toHaveBeenCalled();
  });
});
