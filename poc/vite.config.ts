import { defineConfig } from "vite";
import { resolve } from "node:path";

// Um único servidor de desenvolvimento para as três páginas.
// /ws é repassado ao servidor WebSocket (npm run server).
export default defineConfig({
  root: ".",
  publicDir: "public",
  server: {
    port: 5173,
    host: true,
    proxy: { "/ws": { target: "ws://localhost:8787", ws: true } },
  },
  build: {
    rollupOptions: {
      input: {
        index: resolve(import.meta.dirname, "index.html"),
        sync: resolve(import.meta.dirname, "01-sync-local/index.html"),
        youtube: resolve(import.meta.dirname, "02-youtube/index.html"),
        avatars: resolve(import.meta.dirname, "03-avatars/index.html"),
      },
    },
  },
});
