// Ponto de entrada: `npm run server`. Porta em PORT (padrão 8787).
import { startServer } from "./server.ts";

const port = Number(process.env.PORT ?? 8787);
const allowedOrigins = (process.env.ALLOWED_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const server = await startServer({ port, host: process.env.HOST ?? "127.0.0.1", allowedOrigins });
console.log(`vhub server em ${server.url} (WebSocket em /ws)`);

for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => void server.close().then(() => process.exit(0)));
}
