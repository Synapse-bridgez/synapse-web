import type { Meta, StoryObj } from "@storybook/react";
import { ActionButton } from "./ActionButton";

const meta: Meta<typeof ActionButton> = {
  title: "UI/ActionButton",
  component: ActionButton,
  tags: ["autodocs"],
  parameters: {
    docs: {
      description: {
        component:
          "A styled button used throughout the shell for primary and secondary actions. Supports disabled and busy (loading) states.",
      },
    },
  },
  argTypes: {
    label: {
      control: "text",
      description: "Button text; also used as the accessible label when ariaLabel is not provided.",
    },
    color: {
      control: "color",
      description: "Accent color applied to the border and text.",
    },
    disabled: {
      control: "boolean",
      description: "Prevents interaction and reduces opacity.",
    },
    busy: {
      control: "boolean",
      description:
        'Shows a "SUBMITTING…" label and disables the button while a request is in flight.',
    },
    fullWidth: {
      control: "boolean",
      description: "Stretches the button to fill its container.",
    },
  },
};

export default meta;

type Story = StoryObj<typeof ActionButton>;

export const Default: Story = {
  args: {
    label: "CONFIRM",
    color: "#FFC107",
    onClick: () => {},
  },
};

export const Disabled: Story = {
  args: {
    label: "DISABLED",
    color: "#FFC107",
    disabled: true,
    onClick: () => {},
  },
};

export const Busy: Story = {
  args: {
    label: "SUBMIT",
    color: "#66BB6A",
    busy: true,
    onClick: () => {},
  },
};

export const FullWidth: Story = {
  args: {
    label: "FULL WIDTH ACTION",
    color: "#4FC3F7",
    fullWidth: true,
    onClick: () => {},
  },
  decorators: [
    (Story) => (
      <div style={{ width: 320 }}>
        <Story />
      </div>
    ),
  ],
};
