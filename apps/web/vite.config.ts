import { defineConfig } from 'vite';

export default defineConfig({
  preview: { allowedHosts: ['host.docker.internal'] },
});
