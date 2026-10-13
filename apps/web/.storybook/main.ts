import type { StorybookConfig } from '@storybook/react-vite';
import { fileURLToPath } from 'node:url';
import { mergeConfig } from 'vite';

const config: StorybookConfig = {
  stories: ['../src/stories/**/*.stories.ts'],
  staticDirs: ['../public'],
  framework: '@storybook/react-vite',
  addons: [],
  viteFinal: (config) => mergeConfig(config, {
    oxc: { jsx: { runtime: 'automatic' } },
    resolve: { alias: [{ find: 'next/image', replacement: fileURLToPath(new URL('./next-image.ts', import.meta.url)) }] },
  }),
};

export default config;
