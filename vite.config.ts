import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isStaticBuild = process.env.VITE_STATIC_MODE === 'true';

/**
 * Copy data/service-usage.json into dist/data/ for static hosting (GitHub Pages)
 * so the repo keeps a single source of truth without duplicating the JSON in public/.
 */
function copyDatasetPlugin(): Plugin {
  return {
    name: 'copy-dataset-for-static-build',
    apply: 'build',
    closeBundle() {
      if (!isStaticBuild) return;
      const src = path.join(__dirname, 'data', 'service-usage.json');
      const destDir = path.join(__dirname, 'dist', 'data');
      fs.mkdirSync(destDir, { recursive: true });
      fs.copyFileSync(src, path.join(destDir, 'service-usage.json'));
      fs.writeFileSync(path.join(__dirname, 'dist', '.nojekyll'), '');
    },
  };
}

export default defineConfig({
  base: process.env.VITE_BASE_PATH || './',
  plugins: [react(), tailwindcss(), copyDatasetPlugin()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
