import { useState } from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Transaction as ReceiptTransaction } from "@/lib/soroban/types";
import { TxDetailModal } from "./TxDetailModal";
import TxReceiptPrintView from "./TxReceiptPrintView";

const tx = { hash: "tx-1", callbackUrl: "https://example.com/callback" };
const receiptTx = { hash: "tx-1", status: "COMPLETED" } as unknown as ReceiptTransaction;

function Harness({ withReceipt = false }: { withReceipt?: boolean }) {
  const [open, setOpen] = useState(false);
  const [, setTick] = useState(0);
  return (
    <div>
      <button onClick={() => setOpen(true)}>open row</button>
      {open && (
        <div onKeyDown={(e) => e.key === "r" && setTick((n) => n + 1)}>
          {/* Inline onClose: a new function identity on every render. */}
          <TxDetailModal tx={tx} onClose={() => setOpen(false)} />
        </div>
      )}
      {open && withReceipt && <TxReceiptPrintView transaction={receiptTx} onClose={vi.fn()} />}
    </div>
  );
}

async function openModal(withReceipt = false) {
  const user = userEvent.setup();
  render(<Harness withReceipt={withReceipt} />);
  await user.click(screen.getByText("open row"));
  return { user, close: screen.getByLabelText("Close") };
}

describe("TxDetailModal focus management (#704)", () => {
  it("focuses the close button on open", async () => {
    const { close } = await openModal();
    expect(close).toHaveFocus();
  });

  it("cycles Tab and Shift+Tab inside the dialog", async () => {
    const { user, close } = await openModal();
    const link = screen.getByRole("link");

    await user.tab();
    expect(link).toHaveFocus();
    await user.tab();
    expect(close).toHaveFocus();
    await user.tab({ shift: true });
    expect(link).toHaveFocus();
  });

  it("returns focus to the close button when it has moved into the receipt view", async () => {
    const { user, close } = await openModal(true);

    screen.getByText("Print / Save as PDF").focus();
    expect(close).not.toHaveFocus();
    await user.tab();

    expect(close).toHaveFocus();
  });

  it("closes on Escape and returns focus to the opener", async () => {
    const { user } = await openModal();
    await user.keyboard("{Escape}");

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText("open row")).toHaveFocus();
  });

  it("does not move focus when the parent re-renders", async () => {
    const { user } = await openModal();
    await user.tab();
    await user.keyboard("r");

    expect(screen.getByRole("link")).toHaveFocus();
  });
});
