import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { subscribeAnnouncements } from "@/lib/a11y/announce";
import { CommandPalette, type Command } from "./CommandPalette";

const actions = { dashboard: vi.fn(), docs: vi.fn(), wallet: vi.fn() };
const commands: Command[] = [
  { id: "dashboard", label: "Go to Dashboard", keywords: ["home"], action: actions.dashboard },
  { id: "docs", label: "Go to Docs", keywords: ["abi"], action: actions.docs },
  { id: "wallet", label: "Connect wallet", keywords: [], action: actions.wallet },
];

let messages: string[];
let unsubscribe: () => void;

function open() {
  render(<CommandPalette open onOpen={vi.fn()} onClose={vi.fn()} commands={commands} />);
  return screen.getByRole("textbox", { name: "Search commands" });
}
const settle = () => act(() => vi.advanceTimersByTime(1000));
const selected = () => screen.getAllByRole("option", { selected: true }).map((o) => o.textContent);

describe("CommandPalette accessibility", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    messages = [];
    unsubscribe = subscribeAnnouncements((a) => messages.push(a.message));
  });
  afterEach(() => {
    unsubscribe();
    vi.useRealTimers();
  });

  it("exposes the results as a labelled listbox of options", () => {
    open();
    expect(screen.getByRole("listbox", { name: "Commands" })).toBeInTheDocument();
    expect(screen.getAllByRole("option")).toHaveLength(3);
  });

  it("marks the option Enter will run as selected", () => {
    const input = open();
    expect(selected()).toEqual(["Go to Dashboard"]);
    act(() => screen.getByRole("option", { name: "Go to Docs" }).focus());
    expect(selected()).toEqual(["Go to Docs"]);
    act(() => input.focus());
    fireEvent.change(input, { target: { value: "wallet" } });
    expect(selected()).toEqual(["Connect wallet"]);
    fireEvent.submit(input.closest("form")!);
    expect(actions.wallet).toHaveBeenCalledTimes(1);
  });

  it("announces the result count once after typing settles", () => {
    const input = open();
    settle();
    messages.length = 0;
    for (const value of ["g", "go", "go ", "go t", "go to"]) {
      fireEvent.change(input, { target: { value } });
      act(() => vi.advanceTimersByTime(100));
    }
    expect(messages).toEqual([]);
    settle();
    expect(messages).toEqual(["2 commands found for go to"]);
  });

  it("announces when nothing matches and drops the empty listbox", () => {
    const input = open();
    fireEvent.change(input, { target: { value: "zzz" } });
    settle();
    expect(messages).toEqual(["0 commands found for zzz"]);
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(screen.getByText("No matching commands")).toBeInTheDocument();
  });

  it("does not announce while closed", () => {
    render(<CommandPalette open={false} onOpen={vi.fn()} onClose={vi.fn()} commands={commands} />);
    settle();
    expect(messages).toEqual([]);
  });
});
