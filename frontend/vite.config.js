// React front end (client/), built by Vite into frontend/dist/, which backend/server.js serves.
//   npm run dev    → http://localhost:5173 with hot reload; /api goes to the server on :3000 (npm start in backend/)
//   npm run build  → dist/
// client/shared.js imports the translations and API routes from ../backend/js (shared with the server).
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const API = process.env.API_URL || 'http://localhost:3000';

export default defineConfig({
  plugins: [react()],
  build: { outDir: 'dist', emptyOutDir: true },
  server: {
    fs: { allow: ['..'] }, // ../backend/js (shared files)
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
