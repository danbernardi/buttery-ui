import type { Meta, StoryObj } from '@storybook/react-vite';
// import { fn } from 'storybook/test';
import { Button } from './Button';

// More on how to set up stories at: https://storybook.js.org/docs/writing-stories#default-export
const meta = {
  title: 'components/Button',
  component: Button,
  parameters: {
    // Optional parameter to center the component in the Canvas. More info: https://storybook.js.org/docs/configure/story-layout
    layout: 'centered',
  },
  // This component will have an automatically generated Autodocs entry: https://storybook.js.org/docs/writing-docs/autodocs
  // tags: ['autodocs'],
  // More on argTypes: https://storybook.js.org/docs/api/argtypes
  // argTypes: {
  //   backgroundColor: { control: 'color' },
  // },
  // Use `fn` to spy on the onClick arg, which will appear in the actions panel once invoked: https://storybook.js.org/docs/essentials/actions#action-args
  // args: { onClick: fn() },
  argTypes: {
    onClick: { action: 'onClick' },
  }
} satisfies Meta<typeof Button>;

export default meta;
type Story = StoryObj<typeof meta>;

// More on writing stories with args: https://storybook.js.org/docs/writing-stories/args
export const Primary: Story = {
  args: {
    children: 'Primary variant'
  },
};

export const Secondary: Story = {
  args: {
    children: 'Secondary variant',
    variant: 'secondary'
  },
};

export const Outline: Story = {
  args: {
    children: 'Outline variant',
    variant: 'outline'
  },
};

export const Ghost: Story = {
  args: {
    children: 'Ghost variant',
    variant: 'ghost'
  },
};

export const AsChild: Story = {
  args: {
    children: <input type="submit" value="Submit" />, 
    asChild: true
  },
};
