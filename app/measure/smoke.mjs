// Teste de fumaça no navegador (Playwright instalado à parte, não é dependência).
// Uso: com `npm run dev` rodando, `node measure/smoke.mjs [url-base] [pasta-de-saída]`.
// Defina PLAYWRIGHT_MODULE com o caminho do index.mjs se o Playwright for global.
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? "playwright");

const base = process.argv[2] ?? "http://localhost:5173";
const outDir = process.argv[3] ?? "measure/out";
const browser = await chromium.launch();
const errors = [];
const ctx = () => browser.newContext({ viewport: { width: 1280, height: 860 } });

async function page(c, name) {
  const p = await c.newPage();
  p.on("console", (m) => m.type() === "error" && errors.push(`${name}: ${m.text()}`));
  p.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
  return p;
}

async function enter(p, name, species) {
  await p.fill("#g-name", name);
  await p.click(`#g-species button[aria-label="${species}"]`);
  await p.click("#gate-form button[type=submit]");
  await p.waitForFunction(() => window.__vhub?.connected);
}

// Dono cria a sala de música
const cOwner = await ctx();
const owner = await page(cOwner, "dona");
await owner.goto(base);
await owner.click("#create-music");
await owner.waitForURL(/\/r\//);
await enter(owner, "Dona", "polvo");
const link = owner.url();

// Mais duas pessoas pelo link, em contextos separados (como pessoas diferentes)
const ana = await page(await ctx(), "ana");
await ana.goto(link);
await enter(ana, "Ana", "gato");
const bia = await page(await ctx(), "bia");
await bia.goto(link);
await enter(bia, "Bia", "corvo");

// Ana monta a lista e entra na cabine; Bia vota, reage e fala
await ana.selectOption("#catalog", "click-60");
await ana.click("#add-track");
await ana.waitForFunction(() => window.__vhub.playlist.length === 1);
await ana.click("#dj-join");
await bia.waitForFunction(() => window.__vhub.room?.playback?.track?.source === "click-60");
await bia.click("#woot");
await bia.click('#reacts button[aria-label="reagir com 🔥"]');
await bia.fill("#chat-input", "<b>oi</b> que som");
await bia.press("#chat-input", "Enter");
await owner.waitForFunction(() => [...document.querySelectorAll(".bubble")].some((b) => b.textContent === "<b>oi</b> que som"));

// Bia anda pela pista
const box = await bia.locator("#scene").boundingBox();
await bia.mouse.click(box.x + box.width * 0.8, box.y + box.height * 0.7);
await owner.waitForTimeout(1500);

const checks = await owner.evaluate(() => ({
  members: window.__vhub.members.size,
  djName: document.getElementById("dj-name").textContent,
  woot: document.getElementById("woot-n").textContent,
  nowTitle: document.getElementById("now-title").textContent,
  boldInjected: document.querySelector(".chat-log b") !== null,
}));
await owner.screenshot({ path: `${outDir}/sala-dona.png` });
await ana.screenshot({ path: `${outDir}/sala-ana.png` });

// Moderação: dona silencia a Bia
await owner.click("#people-panel summary");
await owner.locator("#people li", { hasText: "Bia" }).getByRole("button", { name: "silenciar" }).click();
await bia.waitForFunction(() => window.__vhub.me()?.muted === true);
await bia.fill("#chat-input", "posso falar?");
await bia.press("#chat-input", "Enter");
await bia.waitForFunction(() => [...document.querySelectorAll(".chat-log .system")].some((l) => l.textContent.includes("silenciado")));

// Vídeo do YouTube entra na lista com duração provisória
await ana.fill("#yt-input", "https://youtu.be/dQw4w9WgXcQ");
await ana.press("#yt-input", "Enter");
await ana.waitForFunction(() => window.__vhub.playlist.some((t) => t.provider === "youtube" && !t.durationKnown));
const ytListed = await ana.evaluate(() => document.getElementById("my-list").textContent.includes("duração ao tocar"));

// Queda e volta: Ana recarrega a página e volta como a mesma pessoa, ainda DJ
const anaId = await ana.evaluate(() => window.__vhub.memberId);
await ana.reload();
await ana.waitForFunction(() => window.__vhub?.connected);
const anaBack = await ana.evaluate(() => ({ id: window.__vhub.memberId, dj: window.__vhub.room.playback?.djId }));

console.log(JSON.stringify({ checks, ytListed, sameIdentityAfterReload: anaBack.id === anaId, stillDj: anaBack.dj === anaId, errors }, null, 2));
await browser.close();
