import { defineConfig } from 'vite'
export default defineConfig(({ mode }) => ({
  base: './',
  optimizeDeps: { include: ['elkjs/lib/elk-api.js'], exclude: ['@yowasp/yosys', 'iverilog-wasm'] },
  worker: { format: mode === 'viewer' ? 'iife' : 'es' },
  build:
    mode === 'viewer'
      ? {
          outDir: '.local/viewer',
          emptyOutDir: true,
          rolldownOptions: { input: 'viewer.html' },
        }
      : { chunkSizeWarningLimit: 1800 },
}))
