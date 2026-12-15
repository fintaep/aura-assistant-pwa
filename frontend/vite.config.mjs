import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import {fileURLToPath} from 'node:url';

export default defineConfig({
  plugins: [react()],
  define: {'process.env.NODE_ENV': JSON.stringify('production')},
  build: {
    outDir: '../site',
    emptyOutDir: false,
    lib: {
      entry: fileURLToPath(new URL('./src/workspace.jsx', import.meta.url)),
      name: 'KairozWorkspace',
      formats: ['iife'],
      fileName: () => 'kairoz-workspace.js'
    }
  }
});
