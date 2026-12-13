import { defineConfig } from "vite";

// Cliente em web/. /ws e /api vão para o servidor do vhub (npm run server).
export default defineConfig({
  root: "web",
  server: {
    // 127.0.0.1 explícito: o Spotify só aceita redirect URI local em 127.0.0.1 (nunca "localhost").
    host: "127.0.0.1",
    port: 5173,
    proxy: {
      "/ws": { target: "ws://127.0.0.1:8787", ws: true },
      "/api": { target: "http://127.0.0.1:8787" },
    },
  },
  build: { outDir: "../dist", emptyOutDir: true },
});
