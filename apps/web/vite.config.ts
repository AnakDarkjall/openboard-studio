import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const backendTarget = process.env.VITE_API_PROXY_TARGET ?? 'http://localhost:4000';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': {
        target: backendTarget,
        changeOrigin: true,
      },
      '/ws': {
        target: backendTarget.replace(/^http/, 'ws'),
        ws: true,
        changeOrigin: true,
      },
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('konva')) return 'konva-vendor';
          if (id.includes('yjs') || id.includes('y-websocket') || id.includes('y-protocols') || id.includes('lib0')) {
            return 'yjs-vendor';
          }
          if (id.includes('jspdf') || id.includes('html2canvas') || id.includes('canvg')) {
            return 'pdf-export-vendor';
          }
          if (id.includes('lucide-react')) return 'icons-vendor';
          if (id.includes('react') || id.includes('scheduler') || id.includes('zustand')) {
            return 'react-vendor';
          }
          return undefined;
        },
      },
    },
  },
  optimizeDeps: {
    include: [
      'konva',
      'react-konva',
      'zustand',
      'lucide-react',
      'yjs',
      'y-websocket',
    ],
  },
});
