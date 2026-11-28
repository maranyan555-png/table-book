// React front end (client/), built by Vite into dist/, which server.js serves.
//   npm run dev    → http://localhost:5173 with hot reload; /api goes to the server on :3000 (start it with npm run serve)
//   npm run build  → dist/
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const API = process.env.API_URL || 'http://localhost:3000';

export default defineConfig({
  plugins: [react()],
  build: { outDir: 'dist', emptyOutDir: true },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: API,
        changeOrigin: true,
        // The server accepts writes only from its own origin: present the request as coming from it
        configure: (proxy) => proxy.on('proxyReq', (req) => { if (req.getHeader('origin')) req.setHeader('origin', API); }),
      },
    },
  },
});
