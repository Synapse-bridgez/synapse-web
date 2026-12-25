import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LiveRegion } from "@/components/ui/LiveRegion";
import type { ABI_ENDPOINTS } from "@/lib/constants";

const { simulateCall, submitCall } = vi.hoisted(() => ({
  simulateCall: vi.fn(),
  submitCall: vi.fn(),
}));
vi.mock("@/lib/soroban/contract", () => ({ simulateCall, submitCall }));

import { EndpointPlayground } from "./EndpointPlayground";

const endpoint = {
  name: "get_tx",
  sig: "get_tx()",
  access: "public",
  desc: "Read a transaction.",
  params: [],
} as unknown as (typeof ABI_ENDPOINTS)[number];

describe("EndpointPlayground", () => {
  beforeEach(() => {
    simulateCall.mockReset();
    submitCall.mockReset();
  });

  it("replaces the stale response with an announced error when a request fails (#685)", async () => {
    simulateCall
      .mockResolvedValueOnce({ id: "tx-stale" })
      .mockRejectedValueOnce(new Error("Network unreachable"));
    render(
      <>
        <LiveRegion />
        <EndpointPlayground endpoint={endpoint} />
      </>
    );
    const simulate = screen.getByRole("button", { name: "SIMULATE" });

    await userEvent.click(simulate);
    expect(await screen.findByText(/tx-stale/)).toBeInTheDocument();
    expect(screen.queryByText("REQUEST FAILED")).not.toBeInTheDocument();

    await userEvent.click(simulate);
    expect(await screen.findByText("REQUEST FAILED")).toBeInTheDocument();
    expect(screen.getByText("Network unreachable")).toBeVisible();
    expect(screen.queryByText(/tx-stale/)).not.toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Request failed: Network unreachable");
    await waitFor(() => expect(simulate).toBeEnabled());
  });

  it("clears the error once a later request succeeds", async () => {
    simulateCall
      .mockRejectedValueOnce(new Error("Network unreachable"))
      .mockResolvedValueOnce({ id: "tx-fresh" });
    render(<EndpointPlayground endpoint={endpoint} />);
    const simulate = screen.getByRole("button", { name: "SIMULATE" });

    await userEvent.click(simulate);
    expect(await screen.findByText("REQUEST FAILED")).toBeInTheDocument();
    await userEvent.click(simulate);
    expect(await screen.findByText(/tx-fresh/)).toBeInTheDocument();
    expect(screen.queryByText("REQUEST FAILED")).not.toBeInTheDocument();
  });
});
