// Medição automatizada do PoC 1 com navegadores headless.
// Playwright NÃO é dependência do projeto: instale à parte (npm i -g playwright)
// e, se preciso, aponte PLAYWRIGHT_MODULE para o caminho do pacote.
// Pré-requisitos: `npm run server` e `npm run web` rodando.
//
// Cenários (três abas na mesma sala):
//   A: rede local          B: atraso 200 ms + jitter 50 ms        C: rede local, com queda de 10 s
import { mkdirSync, writeFileSync } from "node:fs";

const pwPath = process.env.PLAYWRIGHT_MODULE ?? "playwright";
const { chromium } = (await import(pwPath)) as typeof import("playwright");
const BASE = process.env.BASE_URL ?? "http://localhost:5173";
const DURATION = Number(process.env.DURATION_MS ?? 45_000);

interface Sample { serverNow: number; drift: number; action: string; trackId: string }
interface Mark { serverNow: number; event: string }

function pct(values: number[], p: number): number {
  if (!values.length) return NaN;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1))]!;
}

const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL ?? undefined,
  args: ["--autoplay-policy=no-user-gesture-required"],
});
const scenarios = [
  { name: "A-local", query: "name=A" },
  { name: "B-200ms-jitter50", query: "name=B&delay=200&jitter=50" },
  { name: "C-queda-10s", query: "name=C" },
];
const pages = [];
for (const sc of scenarios) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto(`${BASE}/01-sync-local/?${sc.query}`);
  await page.click("#enter");
  pages.push({ sc, page });
}
// Espera todos conectarem e a sala ter faixa.
await pages[0]!.page.waitForFunction(() => (window as any).__room?.connected);
await new Promise((r) => setTimeout(r, 1500));
await pages[0]!.page.evaluate(() => {
  const room = (window as any).__room;
  if (!room.state.current) {
    room.send({ type: "enqueue", track: { ...room.catalog[0] } });
    room.send({ type: "enqueue", track: { ...room.catalog[1] } });
  }
});

// Queda de 10 s no cliente C aos 15 s.
setTimeout(() => void pages[2]!.page.click("#drop"), 15_000);

// Teste de concorrência: A e B clicam "pular" no mesmo instante aos 30 s.
let skipResult = "";
setTimeout(async () => {
  const before = await pages[0]!.page.evaluate(() => (window as any).__room.state.current?.id);
  await Promise.all([pages[0]!.page.click("#skip"), pages[1]!.page.click("#skip")]);
  await new Promise((r) => setTimeout(r, 1500));
  const after = await pages[0]!.page.evaluate(() => (window as any).__room.state);
  skipResult = `antes: ${before}; depois: ${after.current?.id ?? "nada"}; fila restante: ${after.queue.length}`;
}, 30_000);

await new Promise((r) => setTimeout(r, DURATION));

mkdirSync(new URL("./out/", import.meta.url), { recursive: true });
const report: string[] = [`# Medição PoC 1 (${new Date().toISOString()})`, "", `Duração: ${DURATION / 1000} s`, ""];
report.push("| Cliente | Amostras | p50 abs (ms) | p95 abs (ms) | p95 regime (ms) | máx abs (ms) | saltos |", "| --- | --- | --- | --- | --- | --- | --- |");
for (const { sc, page } of pages) {
  const data = (await page.evaluate(() => ({ samples: (window as any).__vhub.samples, events: (window as any).__vhub.events }))) as { samples: Sample[]; events: Mark[] };
  const abs = data.samples.map((s) => Math.abs(s.drift));
  // "Regime": ignora os 3 s depois de cada troca de faixa, para separar o transitório de início.
  const steady: number[] = [];
  let prevTrack = "", t0 = 0;
  for (const s of data.samples) {
    if (s.trackId !== prevTrack) { prevTrack = s.trackId; t0 = s.serverNow; }
    if (s.serverNow - t0 > 3000) steady.push(Math.abs(s.drift));
  }
  const seeks = data.samples.filter((s) => s.action === "seek").length;
  report.push(`| ${sc.name} | ${abs.length} | ${pct(abs, 50).toFixed(1)} | ${pct(abs, 95).toFixed(1)} | ${pct(steady, 95).toFixed(1)} | ${Math.max(...abs).toFixed(1)} | ${seeks} |`);
  writeFileSync(new URL(`./out/${sc.name}.json`, import.meta.url), JSON.stringify(data));
  if (sc.name.startsWith("C")) {
    const reconnected = data.events.find((e) => e.event === "connected" && e.serverNow > (data.events.find((x) => x.event === "drop-start")?.serverNow ?? Infinity));
    if (reconnected) {
      const after = data.samples.filter((s) => s.serverNow > reconnected.serverNow);
      const firstGood = after.find((s, i) => after.slice(i, i + 5).every((x) => Math.abs(x.drift) <= 50));
      report.push("", `Queda de 10 s no cliente C: voltou à meta (5 amostras seguidas ≤ 50 ms) ${firstGood ? ((firstGood.serverNow - reconnected.serverNow) / 1000).toFixed(2) + " s depois de reconectar" : "não voltou à meta no período"}.`);
    }
  }
}
report.push("", `Dois "pular" simultâneos: ${skipResult}`);
const text = report.join("\n");
writeFileSync(new URL("./out/sync-report.md", import.meta.url), text);
console.log(text);
await browser.close();
