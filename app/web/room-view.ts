// A sala na tela: cena com personagens, cabine, votos, reações, painéis e chat.
import { REACTIONS, type Member, type Profile, type RoomKind, type ServerMessage, type Status } from "../shared/protocol.ts";
import { clampDestination, DEFAULT_BOUNDS, positionAt, separate } from "../shared/space.ts";
import { createCharacter } from "./characters.ts";
import { RoomConnection } from "./connection.ts";
import { buildScene, createSofa } from "./scene-art.ts";
import { parseVideoId } from "./youtube.ts";
import { button, fatal, formatDuration, miniSvg, NS, REJECT_PT, SPECIES_PT } from "./ui.ts";

const $ = <T extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as T;
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
const STATUS_PT: Record<Status, string> = { listening: "ouvindo", away: "caiu, voltando", "cant-play": "não consegue tocar" };

const TABS = ["chat", "dj", "live", "people"] as const;
type Tab = (typeof TABS)[number];

interface Avatar {
  id: string;
  node: SVGGElement;
  /** Grupo espelhado quando o personagem anda para a esquerda. */
  flip: SVGGElement;
  key: string;
  /** Posição desenhada (já afastada dos vizinhos e suavizada). */
  x: number;
  y: number;
  facing: 1 | -1;
}

/** Hooks para os PRs seguintes (player de música e de live) reagirem à sala. */
export interface RoomHooks {
  onRoomChange?(conn: RoomConnection): void;
}
const hooks: RoomHooks[] = [];
export function addRoomHooks(h: RoomHooks): void {
  hooks.push(h);
}

export function openRoom(roomId: string, code: string, kind: RoomKind, profile: Profile): RoomConnection {
  const avatars = new Map<string, Avatar>();
  let djShown: string | null | undefined;
  let needSort = true;
  let catalog: { id: string; title: string; duration: number }[] = [];

  const conn = new RoomConnection(roomId, code, profile, {
    onMessage,
    onConnection(ok) {
      $("conn").textContent = ok ? "" : "Reconectando…";
    },
    onFatal: fatal,
  });

  const sceneSvg = $<SVGSVGElement>("scene");
  buildScene(sceneSvg);
  const sofa = createSofa();
  $<SVGGElement>("crowd").append(sofa);

  document.title = kind === "live" ? "vhub · sala de live" : "vhub · sala de música";
  $("app").classList.toggle("live", kind === "live");
  $("now-label").textContent = kind === "live" ? "No telão" : "Tocando agora";
  const idle = $("screen-idle");
  idle.replaceChildren(
    ...Array.from({ length: 16 }, (_, i) => {
      const bar = document.createElement("i");
      bar.style.animationDelay = `${(i * 137) % 900}ms`;
      bar.style.animationDuration = `${600 + ((i * 89) % 700)}ms`;
      return bar;
    }),
  );

  // ---------- render ----------
  function name(id: string | undefined): string {
    return (id && conn.members.get(id)?.name) || "alguém";
  }

  function renderAll(): void {
    renderAvatars();
    renderTop();
    renderDj();
    renderVotes();
    renderPanels();
    renderSr();
    for (const h of hooks) h.onRoomChange?.(conn);
  }

  function renderTop(): void {
    const r = conn.room;
    let title = kind === "live" ? "Nenhuma live no telão" : "Nada tocando";
    if (r?.playback) title = `${r.playback.track.title} · DJ ${name(r.playback.djId)}`;
    if (r?.live) title = `${r.live.provider === "twitch" ? "Twitch" : "YouTube"}: ${r.live.channel}`;
    $("now-title").textContent = title;
    $("app").classList.toggle("playing", Boolean(r?.playback));
    $("screen-idle").classList.toggle("paused", !r?.playback && !r?.live);
    $("count").textContent = String(conn.members.size);
    $("owner-tools").hidden = conn.role !== "owner";
    renderCta();
  }

  /** Telão vazio: diz o que fazer e leva ao painel certo. */
  function renderCta(): void {
    const r = conn.room;
    const empty = kind === "music" ? !r?.playback : !r?.live;
    const cta = $("screen-cta");
    if (!empty || !r) {
      cta.hidden = true;
      return;
    }
    const inQueue = r.djQueue.includes(conn.memberId ?? "");
    let text = "Nada tocando. Que tal pôr uma música?";
    let label = "Tocar algo";
    if (kind === "live") {
      text = conn.isMod() ? "Nenhuma live no telão." : "Esperando a moderação escolher uma live.";
      label = conn.isMod() ? "Escolher uma live" : "";
    } else if (inQueue) {
      text = "Você está na fila, mas sua lista está vazia.";
      label = "Adicionar faixas";
    }
    $("screen-cta-text").textContent = text;
    const btn = $<HTMLButtonElement>("screen-cta-btn");
    btn.textContent = label;
    btn.hidden = !label;
    cta.hidden = false;
  }

  function renderAvatars(): void {
    const crowd = $<SVGGElement>("crowd");
    for (const m of conn.members.values()) {
      const key = `${m.species}|${m.color}|${m.accessory}|${m.name}`;
      let a = avatars.get(m.id);
      if (!a || a.key !== key) {
        a?.node.remove();
        const node = document.createElementNS(NS, "g") as SVGGElement;
        const flip = document.createElementNS(NS, "g") as SVGGElement;
        flip.append(createCharacter(m.species, m.color, m.accessory));
        node.append(flip);
        // Nome numa plaquinha; largura aproximada pelo número de letras (evita medir o texto a cada quadro).
        const w = Math.max(28, [...m.name].length * 7 + 14);
        const pill = document.createElementNS(NS, "rect");
        pill.setAttribute("class", "name-pill");
        pill.setAttribute("x", String(-w / 2));
        pill.setAttribute("y", "8");
        pill.setAttribute("width", String(w));
        pill.setAttribute("height", "16");
        pill.setAttribute("rx", "8");
        node.append(pill);
        const label = document.createElementNS(NS, "text");
        label.setAttribute("class", "name-label");
        label.setAttribute("y", "20");
        label.setAttribute("text-anchor", "middle");
        label.textContent = m.name; // sempre texto, nunca HTML
        node.append(label);
        a = { id: m.id, node, flip, key, x: m.x, y: m.y, facing: 1 };
        avatars.set(m.id, a);
        crowd.append(node);
        needSort = true;
      }
    }
    for (const [id, a] of avatars) {
      if (!conn.members.has(id)) {
        a.node.remove();
        avatars.delete(id);
      }
    }
  }

  function renderDj(): void {
    const djId = conn.room?.playback?.djId ?? null;
    if (djId === djShown) return;
    djShown = djId;
    const slot = $<SVGGElement>("dj-slot");
    slot.replaceChildren();
    const dj = djId ? conn.members.get(djId) : undefined;
    $<SVGTextElement>("dj-name").textContent = dj ? `DJ ${dj.name}` : "";
    if (dj) {
      const c = createCharacter(dj.species, dj.color, dj.accessory);
      c.setAttribute("transform", "translate(480 98) scale(1.25)"); // atrás da mesa: aparecem cabeça, fones e tronco
      c.classList.add("dancing");
      slot.append(c);
    }
  }

  function renderVotes(): void {
    const v = conn.room?.votes ?? { woot: [], meh: [] };
    const me = conn.memberId ?? "";
    $("woot-n").textContent = String(v.woot.length);
    $("meh-n").textContent = String(v.meh.length);
    $("woot").setAttribute("aria-pressed", String(v.woot.includes(me)));
    $("meh").setAttribute("aria-pressed", String(v.meh.includes(me)));
    const hasTrack = Boolean(conn.room?.playback);
    $<HTMLButtonElement>("woot").disabled = !hasTrack;
    $<HTMLButtonElement>("meh").disabled = !hasTrack;
    $("woot").hidden = $("meh").hidden = kind === "live";
  }

  function renderPanels(): void {
    const r = conn.room;
    const me = conn.memberId;
    // Fila de DJs
    const queue = r?.djQueue ?? [];
    $("djq-n").textContent = String(queue.length);
    const items: HTMLLIElement[] = [];
    if (r?.playback) {
      const li = document.createElement("li");
      li.textContent = `🎧 ${name(r.playback.djId)}: ${r.playback.track.title}`;
      items.push(li);
    }
    for (const id of queue) {
      const li = document.createElement("li");
      li.textContent = name(id) + (id === me ? " (você)" : "");
      if (conn.isMod() && id !== me) li.append(button("tirar", () => conn.act({ type: "remove-dj", memberId: id }), `tirar ${name(id)} da fila`));
      items.push(li);
    }
    $("djq").replaceChildren(...items);
    const inBooth = queue.includes(me ?? "") || r?.playback?.djId === me;
    $("dj-join").hidden = inBooth;
    $("dj-leave").hidden = !inBooth;
    $<HTMLButtonElement>("dj-join").disabled = conn.playlist.length === 0;
    $("dj-join").title = conn.playlist.length === 0 ? "Adicione faixas à sua lista primeiro" : "";
    $("skip").hidden = !(r?.playback && (r.playback.djId === me || conn.isMod()));

    // Minha lista
    $("my-list").replaceChildren(
      ...conn.playlist.map((t, i) => {
        const li = document.createElement("li");
        li.textContent = `${t.provider === "youtube" ? "▶ " : ""}${t.title} (${t.durationKnown ? formatDuration(t.duration) : "duração ao tocar"})`;
        li.append(
          button("remover", () => sendPlaylist(conn.playlist.filter((_, j) => j !== i)), `remover ${t.title}`),
        );
        return li;
      }),
    );

    // Pessoas
    const people = [...conn.members.values()];
    $("people-n").textContent = String(people.length);
    $("people").replaceChildren(
      ...people.map((m) => {
        const li = document.createElement("li");
        li.append(miniSvg(m.species, m.color, m.accessory, 28));
        const label = document.createElement("span");
        label.textContent = `${m.name}${m.id === me ? " (você)" : ""}`;
        li.append(label);
        for (const tag of [m.role === "owner" ? "dono" : m.role === "mod" ? "moderação" : "", m.muted ? "silenciado" : "", m.status !== "listening" ? STATUS_PT[m.status] : ""]) {
          if (!tag) continue;
          const t = document.createElement("span");
          t.className = "tag";
          t.textContent = tag;
          li.append(t);
        }
        const canModerate = m.id !== me && m.role !== "owner" && (conn.role === "owner" || (conn.role === "mod" && m.role === "member"));
        if (canModerate) {
          li.append(button(m.muted ? "liberar fala" : "silenciar", () => conn.act({ type: "mute", memberId: m.id, muted: !m.muted })));
          if (conn.role === "owner") {
            li.append(button(m.role === "mod" ? "tirar moderação" : "tornar moderação", () => conn.act({ type: "set-role", memberId: m.id, role: m.role === "mod" ? "member" : "mod" })));
          }
          li.append(button("expulsar", () => {
            if (confirmKick(m)) conn.act({ type: "kick", memberId: m.id });
          }));
        }
        return li;
      }),
    );
  }

  function confirmKick(m: Member): boolean {
    // Confirmação simples na própria interface: segundo clique em até 3 s.
    const now = Date.now();
    if (pendingKick?.id === m.id && now - pendingKick.at < 3000) {
      pendingKick = null;
      return true;
    }
    pendingKick = { id: m.id, at: now };
    systemLine(`Clique de novo em "expulsar" para remover ${m.name}.`);
    return false;
  }
  let pendingKick: { id: string; at: number } | null = null;

  function renderSr(): void {
    const v = conn.room?.votes ?? { woot: [], meh: [] };
    $("sr-members").replaceChildren(
      ...[...conn.members.values()].map((m) => {
        const li = document.createElement("li");
        const vote = v.woot.includes(m.id) ? ", curtindo" : v.meh.includes(m.id) ? ", achou meh" : "";
        const dj = conn.room?.playback?.djId === m.id ? ", está na cabine de DJ" : "";
        li.textContent = `${m.name} (${SPECIES_PT[m.species]}), ${regionName(m.x, m.y)}, ${STATUS_PT[m.status]}${vote}${dj}`;
        return li;
      }),
    );
  }

  function regionName(x: number, y: number): string {
    if (y < 150 && x > 300 && x < 660) return "perto da cabine";
    if (y > 300 && x < 300) return "perto do sofá";
    return "na pista";
  }

  function chatLine(m: Member | undefined, text: string): void {
    const li = document.createElement("li");
    const who = document.createElement("span");
    who.className = "who";
    who.textContent = m?.name ?? "alguém";
    const bubble = document.createElement("span");
    bubble.className = "bubble";
    bubble.textContent = text; // XSS: nunca innerHTML com texto de usuário
    const box = document.createElement("div");
    box.append(who, bubble);
    if (m) li.append(miniSvg(m.species, m.color, m.accessory, 36));
    li.append(box);
    appendLog(li);
    markUnread();
  }

  function selectTab(tab: Tab): void {
    for (const t of TABS) {
      const on = t === tab;
      $(`tab-${t}`).setAttribute("aria-selected", String(on));
      $(t === "chat" ? "chat-panel" : `${t}-panel`).hidden = !on;
    }
    if (tab === "chat") $("tab-chat").querySelector(".badge")?.remove();
  }

  function markUnread(): void {
    const tab = $("tab-chat");
    if (tab.getAttribute("aria-selected") === "true" || tab.querySelector(".badge")) return;
    const dot = document.createElement("span");
    dot.className = "badge";
    dot.setAttribute("aria-label", "mensagens novas");
    tab.append(dot);
  }

  function systemLine(text: string): void {
    const li = document.createElement("li");
    li.className = "system";
    li.textContent = text;
    appendLog(li);
  }

  function appendLog(li: HTMLLIElement): void {
    const log = $("chat-log");
    const atBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 40;
    log.append(li);
    while (log.children.length > 200) log.firstElementChild?.remove();
    if (atBottom) log.scrollTop = log.scrollHeight;
  }

  function showReaction(memberId: string, emoji: string): void {
    const inBooth = conn.room?.playback?.djId === memberId;
    const target = inBooth ? $<SVGGElement>("dj-slot").firstElementChild : avatars.get(memberId)?.node;
    if (!target) return;
    const t = document.createElementNS(NS, "text");
    t.setAttribute("class", "reaction");
    t.setAttribute("text-anchor", "middle");
    t.setAttribute("y", "-70");
    t.textContent = emoji;
    target.append(t);
    setTimeout(() => t.remove(), 2500);
  }

  function onMessage(msg: ServerMessage): void {
    switch (msg.type) {
      case "welcome":
        systemLine(kind === "live" ? "Você entrou na sala de live." : "Você entrou na sala de música.");
        if (conn.role === "owner") systemLine("Você é o dono desta sala. Copie o link e mande para quem quiser.");
        break;
      case "member-joined":
        systemLine(`${msg.member.name} chegou`);
        break;
      case "member-left":
        systemLine("Alguém saiu da sala");
        break;
      case "chat":
        chatLine(conn.members.get(msg.memberId), msg.text);
        return;
      case "react":
        showReaction(msg.memberId, msg.emoji);
        return;
      case "moved":
      case "pong":
        return;
      case "rejected": {
        const text = REJECT_PT[msg.reason];
        if (text) systemLine(text);
        return;
      }
      case "link":
        history.replaceState(null, "", `/r/${msg.code}`);
        systemLine("Link novo gerado. O antigo não funciona mais.");
        break;
      case "kicked":
        return;
      case "error":
        systemLine(`Erro: ${msg.message}`);
        return;
    }
    renderAll();
  }

  // ---------- laço de desenho ----------
  function frame(): void {
    const serverNow = conn.serverNow();
    const v = conn.room?.votes ?? { woot: [], meh: [] };
    const djId = conn.room?.playback?.djId ?? null;
    // 1) onde cada um está pela regra do servidor; 2) afasta quem se sobrepõe; 3) suaviza.
    const raw: { id: string; x: number; y: number }[] = [];
    const moving = new Map<string, number>();
    for (const a of avatars.values()) {
      const m = conn.members.get(a.id);
      if (!m) continue;
      // Quem está tocando aparece só na cabine; volta para a pista quando a faixa acaba.
      const display = a.id === djId ? "none" : "";
      if (a.node.style.display !== display) a.node.style.display = display;
      if (display) continue;
      const p = reducedMotion ? { x: m.x, y: m.y } : positionAt({ x: m.fromX, y: m.fromY }, m, m.t0, serverNow);
      raw.push({ id: a.id, ...p });
      if (Math.hypot(m.x - p.x, m.y - p.y) > 0.5) moving.set(a.id, m.x - m.fromX);
    }
    const spread = separate(raw);
    let reorder = false;
    for (const r of raw) {
      const a = avatars.get(r.id)!;
      const m = conn.members.get(r.id)!;
      const t = spread.get(r.id)!;
      const k = reducedMotion ? 1 : 0.25;
      const prevY = a.y;
      a.x += (t.x - a.x) * k;
      a.y += (t.y - a.y) * k;
      if (Math.abs(t.x - a.x) < 0.05) a.x = t.x;
      if (Math.abs(t.y - a.y) < 0.05) a.y = t.y;
      const scale = 1.25 + 0.55 * (a.y / DEFAULT_BOUNDS.height); // perspectiva simples
      a.node.setAttribute("transform", `translate(${a.x.toFixed(2)} ${a.y.toFixed(2)}) scale(${scale.toFixed(3)})`);
      if (Math.round(prevY) !== Math.round(a.y)) reorder = true;
      const dx = moving.get(r.id);
      if (dx !== undefined && Math.abs(dx) > 2) {
        const facing = dx < 0 ? -1 : 1;
        if (facing !== a.facing) {
          a.facing = facing;
          a.flip.setAttribute("transform", facing < 0 ? "scale(-1 1)" : "");
        }
      }
      const cls = [
        a.id === conn.memberId ? "me" : "",
        m.status === "away" ? "away" : "",
        dx !== undefined ? "walking" : v.woot.includes(a.id) ? "dancing" : "",
        v.meh.includes(a.id) ? "meh" : "",
      ].join(" ").trim();
      if (a.node.getAttribute("class") !== cls) a.node.setAttribute("class", cls);
    }
    if (reorder || needSort) {
      needSort = false;
      // Quem está mais embaixo na tela é desenhado por cima; o sofá entra na mesma ordem.
      const crowd = $<SVGGElement>("crowd");
      const items: { y: number; node: SVGGElement }[] = [...avatars.values()].map((a) => ({ y: a.y, node: a.node }));
      items.push({ y: Number(sofa.getAttribute("data-y")), node: sofa });
      items.sort((x, y) => x.y - y.y).forEach((it) => crowd.append(it.node));
    }
    requestAnimationFrame(frame);
  }

  // ---------- controles ----------
  function moveTo(x: number, y: number): void {
    const d = clampDestination(x, y);
    if (!d) return;
    conn.act({ type: "move", x: d.x, y: d.y });
    if (reducedMotion) return;
    // Marca no chão mostrando para onde você vai.
    const mark = document.createElementNS(NS, "ellipse");
    mark.setAttribute("class", "move-mark");
    mark.setAttribute("cx", String(d.x));
    mark.setAttribute("cy", String(d.y));
    mark.setAttribute("rx", "22");
    mark.setAttribute("ry", "8");
    $<SVGGElement>("marks").append(mark);
    setTimeout(() => mark.remove(), 700);
  }

  function sendPlaylist(tracks: { title?: string; duration?: number; durationKnown?: boolean; provider: "local" | "youtube"; source: string }[]): void {
    // Duração provisória não volta ao servidor como se fosse real.
    conn.act({
      type: "set-playlist",
      tracks: tracks.map((t) => ({ provider: t.provider, source: t.source, ...(t.title ? { title: t.title } : {}), ...(t.durationKnown !== false && t.duration ? { duration: t.duration } : {}) })),
    });
  }

  const scene = sceneSvg;
  scene.addEventListener("click", (ev) => {
    const pt = scene.createSVGPoint(); // clique fora da pista vai para a borda mais próxima
    pt.x = ev.clientX;
    pt.y = ev.clientY;
    const p = pt.matrixTransform(scene.getScreenCTM()!.inverse());
    moveTo(p.x, p.y);
  });
  scene.addEventListener("keydown", (ev) => {
    const me = conn.me();
    if (!me) return;
    const step = 40;
    const delta: Record<string, [number, number]> = { ArrowUp: [0, -step], ArrowDown: [0, step], ArrowLeft: [-step, 0], ArrowRight: [step, 0] };
    const d = delta[ev.key];
    if (!d) return;
    ev.preventDefault();
    moveTo(me.x + d[0], me.y + d[1]);
  });
  $("woot").onclick = () => conn.act({ type: "vote", vote: "woot" });
  $("meh").onclick = () => conn.act({ type: "vote", vote: "meh" });
  $("reacts").replaceChildren(...REACTIONS.map((e) => button(e, () => conn.act({ type: "react", emoji: e }), `reagir com ${e}`)));
  $<HTMLFormElement>("chat-form").onsubmit = (ev) => {
    ev.preventDefault();
    const input = $<HTMLInputElement>("chat-input");
    if (input.value.trim()) conn.act({ type: "chat", text: input.value });
    input.value = "";
  };
  $("dj-join").onclick = () => conn.act({ type: "join-djs" });
  $("dj-leave").onclick = () => conn.act({ type: "leave-djs" });
  $("skip").onclick = () => conn.act({ type: "skip" });
  $("new-link").onclick = () => conn.act({ type: "new-link" });
  $("screen-cta-btn").onclick = () => {
    selectTab(kind === "live" ? "live" : "dj");
    $<HTMLElement>(kind === "live" ? "live-input" : "catalog").focus();
  };
  for (const t of TABS) $(`tab-${t}`).onclick = () => selectTab(t);
  $("share").onclick = async () => {
    const link = `${location.origin}/r/${conn.code}`;
    try {
      await navigator.clipboard.writeText(link);
      systemLine(`Link copiado: ${link}`);
    } catch {
      systemLine(`Link da sala: ${link}`);
    }
  };
  $("add-track").onclick = () => {
    const t = catalog.find((x) => x.id === $<HTMLSelectElement>("catalog").value);
    if (t) sendPlaylist([...conn.playlist, { provider: "local", source: t.id }]);
  };
  $<HTMLFormElement>("yt-form").onsubmit = (ev) => {
    ev.preventDefault();
    const input = $<HTMLInputElement>("yt-input");
    const id = parseVideoId(input.value);
    if (!id) return systemLine("Não reconheci esse link do YouTube.");
    sendPlaylist([...conn.playlist, { provider: "youtube", source: id }]);
    input.value = "";
  };
  // Status: aba escondida conta como ausente.
  document.addEventListener("visibilitychange", () => {
    if (conn.connected) conn.act({ type: "status", status: document.hidden ? "away" : "listening" });
  });

  if (kind === "music") {
    void fetch("/api/catalog")
      .then((r) => r.json() as Promise<typeof catalog>)
      .then((list) => {
        catalog = list;
        $<HTMLSelectElement>("catalog").replaceChildren(...list.map((t) => new Option(`${t.title} (${formatDuration(t.duration)})`, t.id)));
      })
      .catch(() => systemLine("Não deu para carregar o catálogo de faixas."));
  }

  conn.connect();
  requestAnimationFrame(frame);
  (window as unknown as Record<string, unknown>).__vhub = conn; // ajuda testes e depuração
  return conn;
}
