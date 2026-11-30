import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Ένα αυτόνομο index.html: δουλεύει σε GitHub Pages σε οποιοδήποτε path.
export default defineConfig({
  base: './',
  plugins: [react(), viteSingleFile()],
  test: { environment: 'node' },
});
