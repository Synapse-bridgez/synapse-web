import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NotificationProvider } from "@/lib/notifications/NotificationStore";
import type { NormalizedSorobanEvent } from "@/lib/soroban/events";
import { NotificationCenter } from "./NotificationCenter";
import { NotificationItem } from "./NotificationItem";

let events: NormalizedSorobanEvent[] = [];
vi.mock("@/lib/soroban/SorobanProvider", () => ({
  useSorobanEvents: () => events,
}));

function makeEvent(id: string): NormalizedSorobanEvent {
  return {
    id,
    type: "StatusChanged",
    txId: `tx-${id}`,
    fromStatus: "PENDING",
    toStatus: "COMPLETED",
    timestamp: Date.now(),
    ledger: 1000,
    raw: {} as NormalizedSorobanEvent["raw"],
  };
}

// The function React calls each time a memoized row actually renders.
const memoized = NotificationItem as unknown as {
  type: (props: { notification: { id: string } }) => React.ReactNode;
};

const tree = () => (
  <NotificationProvider>
    <NotificationCenter />
  </NotificationProvider>
);

describe("NotificationCenter row re-renders (#660)", () => {
  const spyOnRow = () => vi.spyOn(memoized, "type");
  let renderSpy: ReturnType<typeof spyOnRow>;
  const renderedIds = () => renderSpy.mock.calls.map(([props]) => props.notification.id);

  function openWith(ids: string[]) {
    events = ids.map(makeEvent);
    const view = render(tree());
    fireEvent.click(screen.getByRole("button", { name: /^Notifications/ }));
    expect(new Set(renderedIds())).toEqual(new Set(ids));
    renderSpy.mockClear();
    return {
      push(id: string) {
        events = [...events, makeEvent(id)];
        view.rerender(tree());
      },
    };
  }

  beforeEach(() => {
    window.localStorage.clear();
    renderSpy = spyOnRow();
  });

  afterEach(() => {
    renderSpy.mockRestore();
  });

  it("renders only the new row when a notification arrives", () => {
    const { push } = openWith(["a", "b", "c"]);
    push("d");
    expect(screen.getAllByTestId("notification-item")).toHaveLength(4);
    expect(renderedIds()).toEqual(["d"]);
  });

  it("does not render the remaining rows when one is dismissed", () => {
    openWith(["a", "b", "c"]);
    fireEvent.click(screen.getAllByRole("button", { name: "Dismiss notification" })[0]!);
    expect(screen.getAllByTestId("notification-item")).toHaveLength(2);
    expect(renderedIds()).toEqual([]);
  });

  it("renders only previously unread rows when marking all read", () => {
    const { push } = openWith(["a", "b"]);
    const markAllRead = () =>
      fireEvent.click(screen.getByRole("button", { name: "Mark all read" }));
    act(markAllRead);
    push("c");
    renderSpy.mockClear();
    act(markAllRead);
    expect(renderedIds()).toEqual(["c"]);
  });
});
