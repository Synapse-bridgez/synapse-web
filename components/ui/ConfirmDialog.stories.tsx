import type { Meta, StoryObj } from "@storybook/react";
import { useState } from "react";
import { ConfirmDialog } from "./ConfirmDialog";

const meta: Meta<typeof ConfirmDialog> = {
  title: "UI/ConfirmDialog",
  component: ConfirmDialog,
  tags: ["autodocs"],
  parameters: {
    docs: {
      description: {
        component:
          "A modal confirmation dialog rendered via a React portal. Traps focus while open and can require the user to retype a value before the confirm button is enabled.",
      },
    },
  },
  argTypes: {
    title: {
      control: "text",
      description: "Heading shown at the top of the dialog.",
    },
    message: {
      control: "text",
      description: "Descriptive body text.",
    },
    retypeValue: {
      control: "text",
      description: "If set, the user must retype this exact string before confirming.",
    },
    accentColor: {
      control: "color",
      description: "Color of the accent strip and confirm button.",
    },
  },
};

export default meta;

type Story = StoryObj<typeof ConfirmDialog>;

function DialogWrapper(props: Partial<React.ComponentProps<typeof ConfirmDialog>>) {
  const [open, setOpen] = useState(false);
  return (
    <>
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
        onClick={() => setOpen(true)}
      >
        Open dialog
      </button>
      {open && (
        <ConfirmDialog
          title={props.title ?? "Confirm action"}
          message={props.message ?? "Are you sure you want to proceed?"}
          accentColor={props.accentColor}
          retypeValue={props.retypeValue}
          retypePlaceholder={props.retypePlaceholder}
          onConfirm={() => setOpen(false)}
          onCancel={() => setOpen(false)}
        />
      )}
    </>
  );
}

export const Open: Story = {
  render: () => (
    <DialogWrapper
      title="Delete contract"
      message="This action cannot be undone. The contract and all its data will be permanently removed."
    />
  ),
};

export const WithRetypeConfirmation: Story = {
  render: () => (
    <DialogWrapper
      title="Transfer funds"
      message="Retype the destination address to confirm the transfer."
      retypeValue="GBHUZ5VHDZK7JMDNZ7QIXTPUDCGGDP3UAER3YJXBQWL4HHCQ2QGJLZ"
      retypePlaceholder="Paste address here"
      accentColor="#EF5350"
    />
  ),
};

export const CustomAccentColor: Story = {
  render: () => (
    <DialogWrapper
      title="Revoke permissions"
      message="This will revoke all delegated signing permissions for this session."
      accentColor="#FF9800"
    />
  ),
};
