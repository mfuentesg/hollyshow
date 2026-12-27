import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import i18n from "../i18n";
import { renderApp } from "../test-utils";

describe("ConnectPhone", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("es");
  });

  it("shows a code and says it gives full control", async () => {
    const user = userEvent.setup();
    renderApp("/operator");
    await user.click(await screen.findByRole("button", { name: "Conectar celular" }));
    const dialog = await screen.findByRole("dialog", { name: "Conectar celular" });
    expect(dialog).toHaveTextContent("control total");
    expect(await screen.findByRole("img", { name: "Código para el celular" })).toBeInTheDocument();
  });
});
