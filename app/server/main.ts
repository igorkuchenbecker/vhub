// Ponto de entrada: `npm run server` (desenvolvimento) ou `npm run public` (site pronto + túnel).
// Porta em PORT (padrão 8787). Com --public: serve dist/, desliga a Twitch e confia no túnel.
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { startServer } from "./server.ts";
import { youtubeSearch } from "./youtube-search.ts";

const isPublic = process.argv.includes("--public");
const dist = fileURLToPath(new URL("../dist", import.meta.url));
if (isPublic && !existsSync(dist)) {
  console.error("Falta o site pronto: rode `npm run build` antes.");
  process.exit(1);
}

const port = Number(process.env.PORT ?? 8787);
const allowedOrigins = (process.env.ALLOWED_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const youtubeKey = process.env.YOUTUBE_API_KEY?.trim();
const spotifyClientId = process.env.SPOTIFY_CLIENT_ID?.trim();
if (spotifyClientId && !/^[A-Za-z0-9]{32}$/.test(spotifyClientId)) {
  console.error("SPOTIFY_CLIENT_ID inválido: copie o Client ID (32 caracteres) do Spotify Developer Dashboard.");
  process.exit(1);
}
const server = await startServer({
  port,
  host: process.env.HOST ?? "127.0.0.1",
  allowedOrigins,
  ...(isPublic ? { staticDir: dist, disableTwitch: true, behindTunnel: true } : {}),
  ...(youtubeKey ? { searchVideos: youtubeSearch(youtubeKey) } : {}),
  ...(spotifyClientId ? { spotifyClientId } : {}),
});
console.log(`vhub server em ${server.url} (WebSocket em /ws)`);
console.log(spotifyClientId ? "Spotify ligado (SPOTIFY_CLIENT_ID configurado)." : "Spotify desligado: defina SPOTIFY_CLIENT_ID para ligar.");
if (isPublic) {
  console.log("Modo público: site pronto servido daqui; Twitch desligada.");
  console.log(`Em outro terminal: cloudflared tunnel --url ${server.url.replace("127.0.0.1", "localhost")}`);
}

for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => void server.close().then(() => process.exit(0)));
}
