import type { Meta, StoryObj } from "@storybook/react";
import { Skeleton } from "./Skeleton";

const meta: Meta<typeof Skeleton> = {
  title: "UI/Skeleton",
  component: Skeleton,
  tags: ["autodocs"],
  parameters: {
    docs: {
      description: {
        component:
          "Animated placeholder shown while content is loading. Available as a block, text, or row variant and can be repeated with the count prop.",
      },
    },
  },
  argTypes: {
    variant: {
      control: "select",
      options: ["block", "text", "row"],
      description: "Controls height and border-radius of the placeholder.",
    },
    width: {
      control: "text",
      description: "CSS width value. Defaults to 100%.",
    },
    height: {
      control: "text",
      description: "CSS height value. Overrides the variant default.",
    },
    count: {
      control: "number",
      description: "Number of skeleton items to render stacked.",
    },
  },
};

export default meta;

type Story = StoryObj<typeof Skeleton>;

export const Block: Story = {
  args: {
    variant: "block",
    width: 200,
    height: 60,
  },
};

export const Text: Story = {
  args: {
    variant: "text",
    width: 300,
  },
};

export const Row: Story = {
  args: {
    variant: "row",
    width: "100%",
  },
};

export const MultipleRows: Story = {
  args: {
    variant: "row",
    count: 5,
  },
  decorators: [
    (Story) => (
      <div style={{ display: "flex", flexDirection: "column", gap: 8, width: 320 }}>
        <Story />
      </div>
    ),
  ],
};
