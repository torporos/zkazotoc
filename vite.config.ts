import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// Set VITE_BASE_PATH (e.g. "/scrolltext/") for GitHub Pages project sites,
// or leave default "./" for relative hosting on any subpath.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');
  return {
    plugins: [react()],
    base: env.VITE_BASE_PATH || './',
  };
});
