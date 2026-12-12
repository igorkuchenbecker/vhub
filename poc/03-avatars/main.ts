import { RoomConnection } from "../shared/client/connection.ts";
import { ACCESSORIES, SPECIES, type Accessory, type Member, type ServerMessage, type Species } from "../shared/protocol.ts";
import { DEFAULT_BOUNDS, clampDestination, positionAt } from "../shared/space.ts";
import { createCharacter } from "./characters.ts";

const $ = <T extends Element>(id: string) => document.getElementById(id) as unknown as T;
const NS = "http://www.w3.org/2000/svg";
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
const COLORS = ["#c9a7ff", "#ff7a6b", "#4ef0a0", "#ffd36b", "#6bc7ff", "#ff9bd2"];
const SPECIES_PT: Record<Species, string> = { octopus: "polvo", cat: "gato", skull: "caveira", mushroom: "cogumelo", crow: "corvo", kid: "pessoa" };

// ---------- Entrada: escolher personagem ----------
const params = new URLSearchParams(location.search);
let pick = {
  species: (params.get("species") as Species) ?? SPECIES[Math.floor(Math.random() * SPECIES.length)]!,
  color: COLORS[Math.floor(Math.random() * COLORS.length)]!,
};

function miniSvg(species: Species, color: string, acc: Accessory = "none", size = 64): SVGSVGElement {
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "-32 -70 64 76");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("aria-hidden", "true");
  svg.append(createCharacter(species, color, acc));
  return svg;
}

function renderGate(): void {
  $<HTMLElement>("g-species").replaceChildren(
    ...SPECIES.map((s) => {
      const b = document.createElement("button");
      b.type = "button";
      b.setAttribute("aria-pressed", String(s === pick.species));
      b.setAttribute("aria-label", SPECIES_PT[s]);
      b.append(miniSvg(s, pick.color));
      b.onclick = () => { pick.species = s; renderGate(); };
      return b;
    }),
  );
  $<HTMLElement>("g-colors").replaceChildren(
    ...COLORS.map((c) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "swatch";
      b.style.background = c;
      b.setAttribute("aria-label", `cor ${c}`);
      b.setAttribute("aria-pressed", String(c === pick.color));
      b.onclick = () => { pick.color = c; renderGate(); };
      return b;
    }),
  );
}
$<HTMLInputElement>("g-name").value = params.get("name") ?? "";
renderGate();

// ---------- Sala ----------
interface Avatar {
  member: Member;
  from: { x: number; y: number };
  to: { x: number; y: number };
  /** t0 no relógio do servidor. */
  t0: number;
  node: SVGGElement;
  y: number;
}
const avatars = new Map<string, Avatar>();
let room: RoomConnection;
let votes = { woot: new Set<string>(), meh: new Set<string>() };
const metrics = { frames: 0, fps: 0, bytesPrev: 0, kbps: 0, lastSample: performance.now(), frameTimes: [] as number[] };

function regionName(x: number, y: number): string {
  if (y < 170 && x > 300 && x < 660) return "perto do palco";
  if (y > 420 && x < 330) return "perto do sofá";
  return "na pista";
}

function buildAvatar(m: Member): Avatar {
  const node = document.createElementNS(NS, "g") as SVGGElement;
  node.append(createCharacter(m.species, m.color, m.accessory));
  const label = document.createElementNS(NS, "text");
  label.setAttribute("class", "name-label");
  label.setAttribute("y", "20");
  label.setAttribute("text-anchor", "middle");
  label.textContent = m.name; // sempre texto, nunca HTML
  node.append(label);
  return { member: m, from: { x: m.x, y: m.y }, to: { x: m.x, y: m.y }, t0: 0, node, y: m.y };
}

function syncAvatars(): void {
  for (const [id, m] of room.members) {
    let a = avatars.get(id);
    if (!a) {
      a = buildAvatar(m);
      avatars.set(id, a);
      $<SVGGElement>("crowd").append(a.node);
    }
    a.member = m;
  }
  for (const [id, a] of avatars) {
    if (!room.members.has(id)) {
      a.node.remove();
      avatars.delete(id);
    }
  }
  $<HTMLElement>("count").textContent = String(room.members.size);
  renderSrMembers();
  renderDj();
}

function renderSrMembers(): void {
  const status: Record<Member["status"], string> = { listening: "ouvindo", away: "caiu, voltando", "cant-play": "não consegue tocar" };
  $<HTMLElement>("sr-members").replaceChildren(
    ...[...avatars.values()].map((a) => {
      const li = document.createElement("li");
      const vote = votes.woot.has(a.member.id) ? ", curtindo" : votes.meh.has(a.member.id) ? ", achou meh" : "";
      li.textContent = `${a.member.name} (${SPECIES_PT[a.member.species]}), ${regionName(a.to.x, a.to.y)}, ${status[a.member.status]}${vote}`;
      return li;
    }),
  );
}

let djId: string | null = null;
function renderDj(): void {
  const s = room.state;
  const id = s.current?.addedBy ?? null;
  $<HTMLElement>("now-title").textContent = s.current ? s.current.title : "Nada tocando";
  document.querySelector(".viz")?.classList.toggle("paused", !s.current || s.paused);
  const q = $<HTMLElement>("queue");
  q.replaceChildren(
    ...s.queue.map((t) => {
      const li = document.createElement("li");
      li.textContent = `${t.title} · por ${room.members.get(t.addedBy)?.name ?? "alguém"}`;
      return li;
    }),
  );
  $<HTMLElement>("queue-n").textContent = String(s.queue.length);
  if (id === djId) return;
  djId = id;
  const slot = $<SVGGElement>("dj-slot");
  slot.replaceChildren();
  const dj = id ? room.members.get(id) : undefined;
  $<SVGTextElement>("dj-name").textContent = dj ? `DJ ${dj.name}` : s.current ? "DJ" : "";
  if (dj) {
    const c = createCharacter(dj.species, dj.color, dj.accessory);
    c.setAttribute("transform", "translate(480 52) scale(1.1)");
    c.classList.add("dancing");
    slot.append(c);
  }
}

function renderVotes(): void {
  $<HTMLElement>("woot-n").textContent = String(votes.woot.size);
  $<HTMLElement>("meh-n").textContent = String(votes.meh.size);
  const me = room.memberId ?? "";
  $<HTMLElement>("woot").setAttribute("aria-pressed", String(votes.woot.has(me)));
  $<HTMLElement>("meh").setAttribute("aria-pressed", String(votes.meh.has(me)));
  renderSrMembers();
}

function chatLine(m: Member | undefined, text: string, system = false): void {
  const li = document.createElement("li");
  if (system || !m) {
    li.className = "system";
    li.textContent = text;
  } else {
    const who = document.createElement("span");
    who.className = "who";
    who.textContent = m.name;
    const bubble = document.createElement("span");
    bubble.className = "bubble";
    bubble.textContent = text; // XSS: nunca innerHTML com texto de usuário
    const box = document.createElement("div");
    box.append(who, bubble);
    li.append(miniSvg(m.species, m.color, m.accessory, 36), box);
  }
  const log = $<HTMLElement>("chat-log");
  log.append(li);
  while (log.children.length > 200) log.firstElementChild?.remove();
  log.scrollTop = log.scrollHeight;
}

function showReaction(memberId: string, emoji: string): void {
  const a = avatars.get(memberId);
  if (!a) return;
  const t = document.createElementNS(NS, "text");
  t.setAttribute("class", "reaction");
  t.setAttribute("text-anchor", "middle");
  t.setAttribute("y", "-70");
  t.textContent = emoji;
  a.node.append(t);
  setTimeout(() => t.remove(), 2500);
}

function onMessage(msg: ServerMessage): void {
  switch (msg.type) {
    case "welcome":
      for (const m of msg.members) {
        const a = avatars.get(m.id);
        if (a) { a.from = a.to = { x: m.x, y: m.y }; a.t0 = 0; }
      }
      break;
    case "moved": {
      const a = avatars.get(msg.memberId);
      if (!a) break;
      a.from = { x: msg.fromX, y: msg.fromY };
      a.to = { x: msg.x, y: msg.y };
      a.t0 = msg.t0;
      break;
    }
    case "member-joined":
      chatLine(undefined, `${msg.member.name} chegou`, true);
      break;
    case "chat":
      chatLine(room.members.get(msg.memberId), msg.text);
      break;
    case "votes":
      votes = { woot: new Set(msg.woot), meh: new Set(msg.meh) };
      renderVotes();
      break;
    case "react":
      showReaction(msg.memberId, msg.emoji);
      break;
  }
}

// Laço de desenho: posição interpolada, profundidade por y, estados visuais.
function frame(now: number): void {
  const serverNow = room.serverNow();
  let reorder = false;
  for (const a of avatars.values()) {
    const p = reducedMotion ? a.to : positionAt(a.from, a.to, a.t0, serverNow);
    const scale = 0.8 + 0.45 * (p.y / DEFAULT_BOUNDS.height); // perspectiva simples
    a.node.setAttribute("transform", `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)}) scale(${scale.toFixed(3)})`);
    if (Math.round(p.y) !== Math.round(a.y)) reorder = true;
    a.y = p.y;
    const id = a.member.id;
    a.node.setAttribute(
      "class",
      [id === room.memberId ? "me" : "", a.member.status === "away" ? "away" : "", votes.woot.has(id) ? "dancing" : "", votes.meh.has(id) ? "meh" : ""].join(" ").trim(),
    );
  }
  if (reorder) {
    // Quem está mais embaixo na tela é desenhado por cima.
    const crowd = $<SVGGElement>("crowd");
    [...avatars.values()].sort((x, y) => x.y - y.y).forEach((a) => crowd.append(a.node));
  }
  metrics.frames++;
  metrics.frameTimes.push(now);
  if (now - metrics.lastSample >= 1000) {
    const dt = (now - metrics.lastSample) / 1000;
    metrics.fps = metrics.frames / dt;
    metrics.kbps = (room.bytesIn - metrics.bytesPrev) / 1024 / dt;
    metrics.bytesPrev = room.bytesIn;
    metrics.frames = 0;
    metrics.lastSample = now;
    $<HTMLElement>("metrics").textContent =
      `quadros/s  ${metrics.fps.toFixed(0)}\nrecebido   ${metrics.kbps.toFixed(2)} KB/s\npersonagens ${avatars.size}`;
    metricsLog.push({ t: Date.now(), fps: metrics.fps, kbps: metrics.kbps, avatars: avatars.size });
  }
  requestAnimationFrame(frame);
}
const metricsLog: { t: number; fps: number; kbps: number; avatars: number }[] = [];

function moveTo(x: number, y: number): void {
  const d = clampDestination(x, y);
  if (d) room.raw({ type: "move", x: d.x, y: d.y });
}

function scenePoint(ev: MouseEvent): { x: number; y: number } {
  const svg = $<SVGSVGElement>("scene");
  const pt = svg.createSVGPoint();
  pt.x = ev.clientX;
  pt.y = ev.clientY;
  const p = pt.matrixTransform(svg.getScreenCTM()!.inverse());
  return { x: p.x, y: p.y };
}

function start(name: string, acc: Accessory): void {
  room = new RoomConnection({ name, color: pick.color, species: pick.species, accessory: acc }, {
    onMembers: syncAvatars,
    onState: renderDj,
    onMessage,
  });
  room.connect();
  $<HTMLElement>("gate").hidden = true;
  $<HTMLElement>("app").hidden = false;
  const viz = document.querySelector(".viz")!;
  for (let i = 0; i < 24; i++) {
    const bar = document.createElement("i");
    bar.style.animationDelay = `${(i * 137) % 900}ms`;
    bar.style.animationDuration = `${600 + ((i * 89) % 700)}ms`;
    viz.append(bar);
  }
  const screen = $<SVGGElement>("screen");
  for (let i = 0; i < 18; i++) {
    const r = document.createElementNS(NS, "rect");
    r.setAttribute("x", String(345 + i * 15.5));
    r.setAttribute("y", String(4 + ((i * 7) % 18)));
    r.setAttribute("width", "10");
    r.setAttribute("height", String(22 - ((i * 7) % 18)));
    r.setAttribute("fill", i % 3 ? "#4ef0a0" : "#ff6b6b");
    screen.append(r);
  }

  const scene = $<SVGSVGElement>("scene");
  scene.addEventListener("click", (ev) => {
    const p = scenePoint(ev);
    moveTo(p.x, p.y);
  });
  scene.addEventListener("keydown", (ev) => {
    const me = room.memberId ? avatars.get(room.memberId) : undefined;
    if (!me) return;
    const step = 40;
    const delta: Record<string, [number, number]> = { ArrowUp: [0, -step], ArrowDown: [0, step], ArrowLeft: [-step, 0], ArrowRight: [step, 0] };
    const d = delta[ev.key];
    if (!d) return;
    ev.preventDefault();
    moveTo(me.to.x + d[0], me.to.y + d[1]);
  });
  $<HTMLElement>("woot").onclick = () => room.raw({ type: "vote", vote: "woot" });
  $<HTMLElement>("meh").onclick = () => room.raw({ type: "vote", vote: "meh" });
  $<HTMLElement>("reacts").replaceChildren(
    ...["❤️", "🔥", "👏", "🎵", "😂", "👀"].map((e) => {
      const b = document.createElement("button");
      b.textContent = e;
      b.setAttribute("aria-label", `reagir com ${e}`);
      b.onclick = () => room.raw({ type: "react", emoji: e });
      return b;
    }),
  );
  $<HTMLFormElement>("chat-form").onsubmit = (ev) => {
    ev.preventDefault();
    const input = $<HTMLInputElement>("chat-input");
    if (input.value.trim()) room.raw({ type: "chat", text: input.value });
    input.value = "";
  };
  $<HTMLElement>("add").onclick = () => {
    const t = room.catalog.find((x) => x.id === $<HTMLSelectElement>("track").value);
    if (t) room.send({ type: "enqueue", track: { ...t } });
  };
  $<HTMLElement>("skip").onclick = () => room.send({ type: "skip" });
  const fillCatalog = setInterval(() => {
    const sel = $<HTMLSelectElement>("track");
    if (room.catalog.length && sel.options.length === 0) {
      for (const t of room.catalog) sel.add(new Option(t.title, t.id));
      clearInterval(fillCatalog);
    }
  }, 300);
  const toggle = $<HTMLButtonElement>("toggle-metrics");
  const showMetrics = params.has("metrics");
  $<HTMLElement>("metrics").hidden = !showMetrics;
  toggle.setAttribute("aria-pressed", String(showMetrics));
  toggle.onclick = () => {
    const m = $<HTMLElement>("metrics");
    m.hidden = !m.hidden;
    toggle.setAttribute("aria-pressed", String(!m.hidden));
  };
  requestAnimationFrame(frame);
  (window as unknown as Record<string, unknown>).__room = room;
  (window as unknown as Record<string, unknown>).__metrics = metricsLog;
}

$<HTMLFormElement>("gate-form").onsubmit = (ev) => {
  ev.preventDefault();
  const acc = $<HTMLSelectElement>("g-acc").value as Accessory;
  start($<HTMLInputElement>("g-name").value.trim() || "anônimo", (ACCESSORIES as readonly string[]).includes(acc) ? acc : "none");
};
if (params.has("autostart")) {
  start(params.get("name") ?? "visitante", "none");
}
