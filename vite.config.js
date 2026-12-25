import { defineConfig } from 'vite';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { existsSync, readFileSync } from 'fs';

const root = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  // `npm run dev:phone`: HTTPS on the LAN (port 5174) so a real phone can open the site and grant
  // motion access for tilt steering (iOS only offers it on secure pages). Certificate: .cert/README.md
  server: process.env.PHONE && existsSync(resolve(root, '.cert/dev-key.pem'))
    ? { host: '0.0.0.0', port: 5174, strictPort: true, https: { key: readFileSync(resolve(root, '.cert/dev-key.pem')), cert: readFileSync(resolve(root, '.cert/dev-cert.pem')) } }
    : { host: true, port: 5173 },
  preview: { host: true, port: 4173 },
  // Relative base: the built site works from any sub-path, e.g. GitHub Pages /<repo>/
  base: './',
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1600,
    rollupOptions: {
      input: {
        main: resolve(root, 'index.html'),
        resort: resolve(root, 'resort.html'),
        validate: resolve(root, 'validate.html'),
      },
    },
  },
});