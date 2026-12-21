import type { Meta, StoryObj } from "@storybook/react";
import { ToastProvider, useToast } from "./Toast";
import type { ToastType } from "@/lib/toast/toastQueue";

const meta: Meta = {
  title: "UI/Toast",
  tags: ["autodocs"],
  parameters: {
    docs: {
      description: {
        component:
          "A fixed-position notification system. Toasts are enqueued via the useToast hook inside a ToastProvider. Supports success, error, info, and warning types with an optional action button.",
      },
    },
  },
  decorators: [
    (Story) => (
      <ToastProvider>
        <Story />
      </ToastProvider>
    ),
  ],
};

export default meta;

type Story = StoryObj;

function ToastTrigger({
  type,
  message,
  actionLabel,
}: {
  type: ToastType;
  message: string;
  actionLabel?: string;
}) {
  const { toast } = useToast();
  return (
    <button
      style={{
        padding: "8px 16px",
        fontFamily: "monospace",
        fontSize: 11,
        cursor: "pointer",
        border: "1px solid #666",
        background: "transparent",
        color: "#eee",
      }}
      onClick={() =>
        toast(
          message,
          type,
          actionLabel ? { action: { label: actionLabel, onClick: () => {} } } : undefined
        )
      }
    >
      Show {type} toast
    </button>
  );
}

export const Success: Story = {
  render: () => <ToastTrigger type="success" message="Transaction confirmed successfully." />,
};

export const Error: Story = {
  render: () => <ToastTrigger type="error" message="Transaction failed: insufficient balance." />,
};

export const Info: Story = {
  render: () => <ToastTrigger type="info" message="Connecting to RPC endpoint…" />,
};

export const WithAction: Story = {
  render: () => (
    <ToastTrigger type="success" message="Wallet disconnected." actionLabel="Reconnect" />
  ),
};
