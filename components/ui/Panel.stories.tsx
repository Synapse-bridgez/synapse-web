import type { Meta, StoryObj } from "@storybook/react";
import { Panel } from "./Panel";

const meta: Meta<typeof Panel> = {
  title: "UI/Panel",
  component: Panel,
  tags: ["autodocs"],
  parameters: {
    docs: {
      description: {
        component:
          "A bordered content container used throughout the dashboard and other tabs. Supports an optional title label and an accent color strip at the top.",
      },
    },
  },
  argTypes: {
    title: {
      control: "text",
      description: "Small all-caps label rendered above the content.",
    },
    accentColor: {
      control: "color",
      description: "Color of the 2px strip drawn at the top of the panel.",
    },
  },
};

export default meta;

type Story = StoryObj<typeof Panel>;

export const Default: Story = {
  args: {
    children: "Panel content goes here.",
  },
};

export const WithTitle: Story = {
  args: {
    title: "SECTION TITLE",
    children: "Panel content with a title label.",
  },
};

export const WithAccentColor: Story = {
  args: {
    title: "HIGHLIGHTED SECTION",
    accentColor: "#FFC107",
    children: "Panel with an amber accent strip.",
  },
};

export const CustomStyle: Story = {
  args: {
    title: "WIDE PANEL",
    children: "Panel with a custom width applied via the style prop.",
    style: { maxWidth: 480 },
  },
};
