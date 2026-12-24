import { act, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { LazyTxDetailModal } from "./LazyTxDetailModal";

const chunk = vi.hoisted(() => {
  let release!: () => void;
  const ready = new Promise<void>((resolve) => (release = resolve));
  return { ready, release, requested: vi.fn() };
});

vi.mock("./TxDetailModal", async () => {
  chunk.requested();
  await chunk.ready;
  return {
    TxDetailModal: ({ tx, onClose }: { tx: { hash: string }; onClose: () => void }) => (
      <div role="dialog">
        <button onClick={onClose}>{tx.hash}</button>
      </div>
    ),
  };
});

it("fetches the modal on first render, showing a skeleton until it arrives", async () => {
  expect(chunk.requested).not.toHaveBeenCalled();

  const onClose = vi.fn();
  render(<LazyTxDetailModal tx={{ hash: "abc" }} onClose={onClose} />);

  expect(screen.getByRole("status", { name: "Loading transaction details" })).toBeInTheDocument();
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  await vi.waitFor(() => expect(chunk.requested).toHaveBeenCalledTimes(1));

  await act(async () => chunk.release());

  (await screen.findByRole("button", { name: "abc" })).click();
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
});
