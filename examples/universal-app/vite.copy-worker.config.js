import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';
import { chunkSizeGuard, engineDefines } from './build-chunks.js';
import { workerBuildDir } from './offline-worker.js';

// This private 6503 kB input is split by offline-worker.js before deployment.
// Bound its growth separately. The final build still enforces 500 kB per chunk.
const workerLimitKb = 7000;

// Produce a self-contained module before bundling the page. Separate
// builds keep Vite from holding the extra worker graph in memory while
// it bundles the app and the other workers.
export default defineConfig({
  define: engineDefines,
  publicDir: false,
  plugins: [chunkSizeGuard(workerLimitKb)],
  worker: { format: 'es' },
  build: {
    outDir: workerBuildDir,
    emptyOutDir: true,
    reportCompressedSize: false,
    chunkSizeWarningLimit: workerLimitKb,
    rollupOptions: {
      input: fileURLToPath(
        new URL('./src/engine/session-worker.js', import.meta.url)
      ),
      output: {
        entryFileNames: 'session-worker.js',
        inlineDynamicImports: true,
      },
    },
  },
});
