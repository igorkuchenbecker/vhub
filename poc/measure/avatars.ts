// Medição do PoC 3: abre a sala com bots já andando, coleta quadros/s e KB/s
// por DURATION_MS e salva uma captura de tela. Playwright à parte, como em sync.ts.
// Pré-requisitos: server, web e `npm run bots` rodando.
import { mkdirSync, writeFileSync } from "node:fs";

const pwPath = process.env.PLAYWRIGHT_MODULE ?? "playwright";
const { chromium } = (await import(pwPath)) as typeof import("playwright");
const BASE = process.env.BASE_URL ?? "http://localhost:5173";
const DURATION = Number(process.env.DURATION_MS ?? 30_000);

const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL ?? undefined });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto(`${BASE}/03-avatars/?autostart&metrics&name=medidor&species=cat`);
await page.waitForFunction(() => (window as any).__room?.connected);
await new Promise((r) => setTimeout(r, 3000));
// Coloca uma faixa para o medidor virar DJ e os votos valerem.
await page.evaluate(() => {
  const room = (window as any).__room;
  room.send({ type: "enqueue", track: { ...room.catalog[0] } });
  room.send({ type: "enqueue", track: { ...room.catalog[1] } });
});
await new Promise((r) => setTimeout(r, 1000));
await page.click("#woot");
await page.fill("#chat-input", "medindo a sala");
await page.press("#chat-input", "Enter");
await new Promise((r) => setTimeout(r, DURATION));
const log = (await page.evaluate(() => (window as any).__metrics)) as { fps: number; kbps: number; avatars: number }[];
mkdirSync(new URL("./out/", import.meta.url), { recursive: true });
await page.screenshot({ path: new URL("./out/avatars.png", import.meta.url).pathname });
const tail = log.slice(-Math.floor(DURATION / 1000));
const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const min = (xs: number[]) => Math.min(...xs);
const text = [
  `# Medição PoC 3 (${new Date().toISOString()})`,
  "",
  `Personagens na sala: ${tail.at(-1)?.avatars ?? "?"}`,
  `Quadros/s: média ${avg(tail.map((x) => x.fps)).toFixed(1)}, mínimo ${min(tail.map((x) => x.fps)).toFixed(1)}`,
  `Recebido por cliente: média ${avg(tail.map((x) => x.kbps)).toFixed(2)} KB/s, máximo ${Math.max(...tail.map((x) => x.kbps)).toFixed(2)} KB/s`,
].join("\n");
writeFileSync(new URL("./out/avatars-report.md", import.meta.url), text);
console.log(text);
await browser.close();
