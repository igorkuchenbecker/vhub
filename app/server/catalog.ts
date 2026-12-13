// Catálogo de faixas locais. No protótipo só há faixas geradas pelo próprio vhub
// (sem questão de licença). Faixas de terceiros só entram com a licença registrada
// em web/public/audio/LICENSES.md.
import type { LocalTrackInfo } from "./room.ts";

export const LOCAL_CATALOG: ReadonlyMap<string, LocalTrackInfo> = new Map([
  ["click-60", { title: "Cliques de teste (60 s)", duration: 60_000 }],
  ["tones-45", { title: "Arpejo de teste (45 s)", duration: 45_000 }],
]);
