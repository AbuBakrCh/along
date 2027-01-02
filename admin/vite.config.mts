import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const folder = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  root: folder('.'),
  // The same settings as the app's, which say which server to use.
  envDir: folder('..'),
  envPrefix: 'EXPO_PUBLIC_',
  resolve: { alias: { '@': folder('../src') } },
  server: { port: 5180, strictPort: true },
});
