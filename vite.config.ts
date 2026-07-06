import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    host: true,
    // Forward API calls to the backend during local dev (no CORS needed).
    proxy: {
      '/api': 'http://localhost:8080',
    },
  },
});
