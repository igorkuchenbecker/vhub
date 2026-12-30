// Ponto de entrada: `npm run server` (desenvolvimento) ou `npm run public` (site pronto + túnel).
// Porta em PORT (padrão 8787). Com --public: serve dist/, desliga a Twitch e confia no túnel.
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { ProfileStore } from "./profiles.ts";
import { RoomStore } from "./room-store.ts";
import { newSecret } from "./room.ts";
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
// Modo público: só quem tem a chave de anfitrião cria salas. VHUB_HOST_KEY fixa a chave; sem ela,
// uma nova é sorteada a cada vez que o servidor sobe.
const hostKey = isPublic ? process.env.VHUB_HOST_KEY?.trim() || newSecret(9) : undefined;
if (hostKey && hostKey.length < 8) {
  console.error("VHUB_HOST_KEY curta demais: use pelo menos 8 caracteres.");
  process.exit(1);
}
// VHUB_XP_RAPIDO=1: o XP de tempo vem a cada 10 s em vez de 5 min, para testar sem esperar.
const xpFast = process.env.VHUB_XP_RAPIDO === "1";
// Perfis que duram (ADR 0011): SQLite em app/data/vhub.db, ou no caminho de VHUB_DB. VHUB_DB=off desliga.
const dbPath = process.env.VHUB_DB?.trim() || fileURLToPath(new URL("../data/vhub.db", import.meta.url));
// Quartos (ADR 0018): cada perfil salvo abre o próprio quarto, sem a chave de anfitrião.
const homesOff = process.env.VHUB_QUARTOS === "off";
const profiles = dbPath === "off" ? undefined : new ProfileStore(dbPath);
// Salas que sobrevivem ao reinício (ADR 0014), no mesmo arquivo. VHUB_SALAS=off desliga.
const rooms = dbPath === "off" || process.env.VHUB_SALAS === "off" ? undefined : new RoomStore(dbPath);
// Versão do site pronto: o index.html muda a cada build (aponta para os arquivos com hash).
const build = isPublic ? createHash("sha256").update(readFileSync(`${dist}/index.html`)).digest("base64url").slice(0, 12) : undefined;
const server = await startServer({
  port,
  host: process.env.HOST ?? "127.0.0.1",
  allowedOrigins,
  ...(isPublic ? { staticDir: dist, disableTwitch: true, behindTunnel: true } : {}),
  ...(youtubeKey ? { searchVideos: youtubeSearch(youtubeKey) } : {}),
  ...(spotifyClientId ? { spotifyClientId } : {}),
  ...(hostKey ? { hostKey } : {}),
  ...(xpFast ? { xpScale: 1 / 30 } : {}),
  ...(profiles ? { profiles } : {}),
  ...(rooms ? { rooms } : {}),
  ...(build ? { build } : {}),
  ...(homesOff ? { disableHomes: true } : {}),
}).catch((err: NodeJS.ErrnoException) => {
  if (err.code !== "EADDRINUSE") throw err;
  console.error(`A porta ${port} já está em uso, provavelmente por um vhub aberto antes. Use \`npm run online\`, que troca o antigo pelo novo.`);
  process.exit(1);
});
console.log(`vhub server em ${server.url} (WebSocket em /ws)`);
console.log(profiles ? `Perfis salvos em ${dbPath}.` : "Perfis desligados (VHUB_DB=off): o perfil fica só no navegador.");
console.log(rooms ? `Salas guardadas no mesmo arquivo: ${server.restored} sala(s) voltaram e esperam as pessoas reconectarem.` : "Salas não são guardadas: reiniciar apaga as salas.");
if (profiles) console.log(homesOff ? "Quartos desligados (VHUB_QUARTOS=off): só cria sala quem tem a chave de anfitrião." : "Quartos ligados: cada perfil salvo pode abrir o próprio quarto (VHUB_QUARTOS=off desliga).");
console.log(youtubeKey ? "Busca do YouTube ligada (YOUTUBE_API_KEY configurada)." : "Busca do YouTube desligada: defina YOUTUBE_API_KEY para ligar (link ou ID continuam funcionando).");
console.log(spotifyClientId ? "Spotify ligado (SPOTIFY_CLIENT_ID configurado)." : "Spotify desligado: defina SPOTIFY_CLIENT_ID para ligar.");
if (xpFast) console.log("XP rápido ligado (VHUB_XP_RAPIDO=1): 5 min de sala viram 10 s.");
if (isPublic) {
  console.log("Modo público: site pronto servido daqui; Twitch desligada.");
  console.log(`Chave de anfitrião (só você precisa dela, para criar salas): ${hostKey}`);
  if (!process.env.VHUB_ONLINE) console.log(`Em outro terminal: cloudflared tunnel --url ${server.url.replace("127.0.0.1", "localhost")}`);
}

// Ctrl+C, fechar a janela do terminal (SIGHUP no Windows) ou Ctrl+Break: guarda as salas e sai.
let closing = false;
for (const sig of ["SIGINT", "SIGTERM", "SIGHUP", "SIGBREAK"] as const) {
  process.on(sig, () => {
    if (closing) return;
    closing = true;
    void server.close().then(() => {
      rooms?.close();
      process.exit(0);
    });
  });
}
