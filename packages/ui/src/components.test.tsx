import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  Button,
  ButtonGroup,
  Chip,
  EmptyState,
  IconButton,
  Modal,
  SwitchRow,
  useStrayEscape,
} from "./index";

describe("ui components", () => {
  it("Button forwards clicks and variants", () => {
    const onClick = vi.fn();
    render(
      <Button variant="primary" onClick={onClick}>
        Go
      </Button>,
    );
    const b = screen.getByRole("button", { name: "Go" });
    expect(b).toHaveClass("hs-btn", "hs-btn--primary");
    fireEvent.click(b);
    expect(onClick).toHaveBeenCalledOnce();
  });

  it("ButtonGroup names what its keys do together", () => {
    render(
      <ButtonGroup label="Move">
        <Button>Back</Button>
        <IconButton aria-label="On" variant="ghost" size="sm" />
      </ButtonGroup>,
    );
    expect(screen.getByRole("group", { name: "Move" })).toHaveClass("hs-group");
    expect(screen.getByRole("button", { name: "On" })).toHaveClass(
      "hs-iconbtn",
      "hs-btn--ghost",
      "hs-iconbtn--sm",
    );
  });

  it("EmptyState offers the way out", () => {
    render(
      <EmptyState row icon={null} action={<Button>Add</Button>}>
        Nothing yet
      </EmptyState>,
    );
    expect(screen.getByText("Nothing yet")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add" })).toBeInTheDocument();
  });

  it("Chip exposes aria-pressed", () => {
    render(<Chip pressed>KJV</Chip>);
    expect(screen.getByRole("button", { name: "KJV" })).toHaveAttribute("aria-pressed", "true");
  });

  it("SwitchRow reports the new value", () => {
    const onChange = vi.fn();
    render(<SwitchRow label="Copyright" checked={false} onChange={onChange} />);
    fireEvent.click(screen.getByLabelText("Copyright"));
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it("Escape closes the dialog on top even when the focus has left it", () => {
    const under = vi.fn();
    const over = vi.fn();
    render(
      <>
        <button type="button">Aviso</button>
        <Modal title="Uno" onClose={under} closeLabel="Cerrar">
          a
        </Modal>
        <Modal title="Dos" onClose={over} closeLabel="Cerrar">
          b
        </Modal>
      </>,
    );
    screen.getByRole("button", { name: "Aviso" }).focus();
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(over).toHaveBeenCalledOnce();
    expect(under).not.toHaveBeenCalled();
  });

  it("a popup closes on Escape while the focus is outside it", () => {
    const onClose = vi.fn();
    function Popup({ open }: { open: boolean }) {
      useStrayEscape(open, onClose);
      return <div role="dialog">x</div>;
    }
    const r = render(<Popup open />);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(onClose).toHaveBeenCalledOnce();
    r.rerender(<Popup open={false} />);
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("Modal closes on Escape and traps Tab", () => {
    const onClose = vi.fn();
    render(
      <Modal title="Dialogo" onClose={onClose} closeLabel="Cerrar">
        <button>uno</button>
        <button>dos</button>
      </Modal>,
    );
    const dlg = screen.getByRole("dialog", { name: "Dialogo" });
    const last = screen.getByRole("button", { name: "dos" });
    last.focus();
    fireEvent.keyDown(dlg, { key: "Tab" });
    expect(screen.getByRole("button", { name: "Cerrar" })).toHaveFocus();
    fireEvent.keyDown(dlg, { key: "Escape" });
    expect(onClose).toHaveBeenCalled();
  });
});
