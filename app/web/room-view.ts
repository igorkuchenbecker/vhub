// A sala na tela: cena com personagens, cabine, votos, reações, painéis e chat.
import { expectedPosition, skipVotesNeeded } from "../shared/playback.ts";
import {
  DEFAULT_SKIP_VOTE,
  REACTIONS,
  ROOM_DJ,
  SKIP_VOTE_DELAY_MS,
  SKIP_VOTE_JOIN_AGE_MS,
  type AvatarLook,
  type Member,
  type Playback,
  type Profile,
  type RoomKind,
  type RoomState,
  type ServerMessage,
  type Status,
} from "../shared/protocol.ts";
import { fromScreen, GRID, inGrid, nearestTile, separate, tileLift, toScreen, walkAt, type Tile } from "../shared/iso.ts";
import { coversOf, FURNI_BY_KIND, furniDepth, isCover, placeOf, seatFacing, type PlacedFurni } from "../shared/furniture.ts";
import { createCharacter, setView } from "./characters.ts";
import { mountCamera } from "./camera.ts";
import { playJoin, playWoot, setSoundsOn, soundsOn } from "./sounds.ts";
import { RoomConnection } from "./connection.ts";
import { setIconLabel } from "./icons.ts";
import { mountProfilePanel, type ProfilePanel } from "./profile-panel.ts";
import { mountShop } from "./shop.ts";
import { mountTrade } from "./trade.ts";
import { mountGestures } from "./gestures.ts";
import { mountMemberCard } from "./member-card.ts";
import { mountRanking } from "./ranking.ts";
import { medalBadge } from "./medal.ts";
import { medalFor, medalLabel } from "../shared/medals.ts";
import { buildScene, DJ_SPOT, setDecor, tilePoints } from "./scene-art.ts";
import { mountDanceFloor } from "./dance-floor.ts";
import { drawFurni } from "./furni-art.ts";
import { mountFurniEditor } from "./furni-editor.ts";
import { mountSpotifyPanel } from "./spotify-panel.ts";
import { mountTrackQueue } from "./track-queue.ts";
import { bubbleArt, wrapBubble } from "./speech.ts";
import { store } from "./store.ts";
import { levelInfo, XP_RULES, type XpReason } from "../shared/xp.ts";
import { avatarSvg, button, fatal, NS, REJECT_PT, SPECIES_PT } from "./ui.ts";

const $ = <T extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as T;
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
const STATUS_PT: Record<Status, string> = { listening: "ouvindo", away: "caiu, voltando", "cant-play": "não consegue tocar" };

const TABS = ["chat", "dj", "live", "people", "furni"] as const;
type Tab = (typeof TABS)[number];

interface Avatar {
  id: string;
  node: SVGGElement;
  /** Grupo espelhado quando o personagem anda para a esquerda. */
  flip: SVGGElement;
  key: string;
  /** Posição desenhada, em ladrilhos (já afastada dos vizinhos e suavizada). */
  x: number;
  y: number;
  /** Profundidade para a ordem de desenho (x + y; sentado: logo à frente do assento). */
  depth: number;
  facing: 1 | -1;
  /** De costas: andando para cima na tela (ADR 0021). */
  back: boolean;
  /** Reação em andamento (classe react-*) e até quando ela dura (Date.now()). */
  reaction?: { kind: string; until: number };
}

/** Cada emoji vira um jeito de o bicho reagir (animações em room.css, classes react-*). */
const REACTION_KIND: Record<string, string> = { "❤️": "love", "🔥": "fire", "👏": "clap", "🎵": "sing", "😂": "laugh", "👀": "look", "👋": "wave" };
const REACTION_MS = 1300;
/** Pista em festa: tantas reações (ou "Curti!") em HYPE_WINDOW ms fazem a pista inteira pular junto. */
const HYPE_COUNT = 5;
const HYPE_WINDOW = 6000;
const HYPE_MS = 2600;

/** Balão do chat na sala (ADR 0027); posições em unidades da cena. */
interface Bubble {
  memberId: string;
  node: SVGGElement;
  tail: SVGGElement;
  /** Pés de quem falou, no momento em que falou. */
  x: number;
  y: number;
  scale: number;
  /** Bordas do corpo do balão (já dentro da cena) e altura. */
  left: number;
  right: number;
  height: number;
  /** Base do corpo do balão agora (sobe com o tempo). */
  bottom: number;
  born: number;
  ttl: number;
}
/** Quantos balões ficam na sala ao mesmo tempo, no máximo (os mais velhos saem antes). */
const MAX_BUBBLES = 30;
/** Quanto um balão sobe sozinho por segundo (unidades da cena). */
const BUBBLE_RISE = 3;
/** Espaço entre balões empilhados. */
const BUBBLE_GAP = 3;
/** Os balões somem aos poucos neste tempo final. */
const BUBBLE_FADE_MS = 1800;
/** Acima desta altura da cena (topo do viewBox, -380, e mais um pouco) o balão já saiu de vista. */
const BUBBLE_GONE_Y = -420;
/** Avisos da sala (quem entrou, link copiado) ficam este tempo no canto da sala. */
const FEED_MS = 6000;

/** Distância (sem escala) entre os pés e a ponta do balão: acima das orelhas e dos fones. */
const BUBBLE_LIFT = 80;
/** Tamanho dos bichos na sala isométrica (todos iguais: a vista isométrica não tem perspectiva). */
const CHAR_SCALE = 1.15;
/** Quanto quem senta desce para ficar no assento (pixels da cena). */
const SIT_DROP = 4;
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
  const bubbles: Bubble[] = []; // do mais novo para o mais velho
  let djShown: string | null | undefined;
  let prevVotes: RoomState["votes"] | null = null;
  const hypeHits: number[] = [];
  let hypeUntil = 0;
  let needSort = true;
  let profilePanel: ProfilePanel | undefined;

  const conn = new RoomConnection(roomId, code, profile, {
    onMessage,
    onConnection(ok) {
      $("conn").textContent = ok ? "" : "Reconectando…";
      profilePanel?.onConnection(ok);
    },
    onFatal: fatal,
  });
  const onQueueMessage = kind === "music" ? mountTrackQueue(conn) : undefined;
  const onSpotifyMessage = kind === "music" ? mountSpotifyPanel(conn) : undefined;
  profilePanel = mountProfilePanel(conn);
  // Comprou um móvel: o painel "Móveis" já mostra (o inventário veio na resposta da compra).
  const shop = mountShop(conn, { onFurni: () => editor.onMessage({ type: "inventory", furni: conn.inventory }) });
  const trade = mountTrade(conn, (text) => systemLine(text));
  const memberCard = mountMemberCard(conn, (id) => trade.start(id));
  const gestures = mountGestures(conn, $("gestures"));
  mountRanking();

  const sceneSvg = $<SVGSVGElement>("scene");
  buildScene(sceneSvg);
  const danceFloor = mountDanceFloor(sceneSvg, reducedMotion);
  const editor = mountFurniEditor(conn, { openShop: () => shop.open(), showTab: (on) => selectTab(on ? "furni" : "chat") });
  /** Móveis desenhados, por id; `key` muda quando o móvel muda de lugar ou gira. */
  const furniNodes = new Map<string, { node: SVGGElement; key: string; depth: number }>();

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

  function memberAvatar(memberId: string | undefined, fallback?: AvatarLook, size = 28): SVGSVGElement | null {
    const m = memberId ? conn.members.get(memberId) : undefined;
    const look = m ?? fallback;
    return look ? avatarSvg(look.species, look.color, look.accessory, size) : null;
  }

  /** "DJ Ana" ou, num pedido da sala, "pedido de Ana". */
  function whoPlays(pb: Playback): string {
    if (pb.request) {
      const reqName = conn.members.get(pb.request.by)?.name ?? pb.request.byName;
      return `pedido de ${reqName}`;
    }
    return `DJ ${name(pb.djId)}`;
  }

  function renderAll(): void {
    renderFurni();
    renderAvatars();
    renderTop();
    renderXp();
    renderDj();
    renderVotes();
    renderPanels();
    renderSr();
    gestures.refresh();
    memberCard.refresh();
    for (const h of hooks) h.onRoomChange?.(conn);
  }

  function renderTop(): void {
    const r = conn.room;
    const paused = Boolean(r?.playback?.paused);
    let title = kind === "live" ? "Nenhuma live no telão" : "Nada tocando";
    if (r?.playback) title = `${r.playback.track.title} · ${whoPlays(r.playback)}`;
    if (r?.live) title = `${r.live.provider === "twitch" ? "Twitch" : "YouTube"}: ${r.live.channel}`;
    $("now-label").textContent = kind === "live" ? "No telão" : paused ? "Sala pausada" : "Tocando agora";
    $("now-title").textContent = title;
    $("app").classList.toggle("playing", Boolean(r?.playback && !paused));
    danceFloor.update(r?.playback ?? undefined, Boolean(r?.playback && !paused), r?.votes.woot.length ?? 0, conn.members.size, conn.serverNow());
    $("screen-idle").classList.toggle("paused", (!r?.playback && !r?.live) || paused);
    $("count").textContent = String(conn.members.size);
    $("owner-tools").hidden = conn.role !== "owner";
    $("invite-code").textContent = conn.role === "owner" ? conn.code : "";
    const roomName = r?.name || (r?.home ? "Quarto" : "");
    $("room-name").textContent = roomName;
    $("room-name").hidden = !roomName;
    $("listing-title").textContent = r?.home ? "Quarto na lista de salas abertas" : "Lista de salas abertas";
    // Não sobrescreve o que o dono está digitando.
    if (document.activeElement !== $("listing-name")) $<HTMLInputElement>("listing-name").value = r?.name ?? "";
    $<HTMLInputElement>("listing-on").checked = Boolean(r?.listed);
    const roomPauseBtn = $<HTMLButtonElement>("room-pause");
    roomPauseBtn.hidden = !(kind === "music" && conn.role === "owner" && Boolean(r?.playback));
    setIconLabel(roomPauseBtn, paused ? "play" : "pause", paused ? "Retomar sala" : "Pausar sala");
    roomPauseBtn.setAttribute("aria-pressed", String(paused));
    roomPauseBtn.classList.toggle("sound", paused);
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
    let text = "Nada tocando. Peça uma música para a sala ou entre na cabine.";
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
      const isMe = m.id === conn.memberId;
      const key = `${m.species}|${m.color}|${m.accessory}|${JSON.stringify(m.equipped ?? {})}|${m.name}|${isMe}`;
      let a = avatars.get(m.id);
      if (!a || a.key !== key) {
        const prev = a;
        prev?.node.remove();
        const node = document.createElementNS(NS, "g") as SVGGElement;
        node.setAttribute("data-member", m.id);
        const title = document.createElementNS(NS, "title");
        title.textContent = isMe ? "Clique para editar meu perfil" : `Ver o perfil de ${m.name}`;
        node.append(title);
        if (isMe) node.setAttribute("data-me", "true");
        const flip = document.createElementNS(NS, "g") as SVGGElement;
        if (prev && prev.facing < 0) flip.setAttribute("transform", "scale(-1 1)");
        const char = createCharacter(m.species, m.color, m.accessory, m.equipped);
        if (prev?.back) setView(char, "back");
        flip.append(char);
        node.append(flip);
        // Nome numa plaquinha; largura aproximada pelo número de letras (evita medir o texto a cada quadro).
        const w = Math.max(28, [...m.name].length * 7 + 14);
        const pill = document.createElementNS(NS, "rect");
        pill.setAttribute("class", m.equipped?.nameplate ? `name-pill np-${m.equipped.nameplate}` : "name-pill");
        pill.setAttribute("x", String(-w / 2));
        pill.setAttribute("y", "8");
        pill.setAttribute("width", String(w));
        pill.setAttribute("height", "16");
        pill.setAttribute("rx", "8");
        node.append(pill);
        const label = document.createElementNS(NS, "text");
        label.setAttribute("class", m.equipped?.nameplate ? `name-label np-${m.equipped.nameplate}` : "name-label");
        label.setAttribute("y", "20");
        label.setAttribute("text-anchor", "middle");
        label.textContent = m.name; // sempre texto, nunca HTML
        node.append(label);
        a = {
          id: m.id,
          node,
          flip,
          key,
          x: prev ? prev.x : m.x,
          y: prev ? prev.y : m.y,
          depth: prev ? prev.depth : m.x + m.y,
          facing: prev ? prev.facing : 1,
          back: prev?.back ?? false,
          reaction: prev?.reaction,
        };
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

  /** Móveis da sala: tapetes numa camada embaixo de tudo; o resto entra na multidão, por profundidade. */
  function renderFurni(): void {
    const rugs = $<SVGGElement>("rugs");
    const crowd = $<SVGGElement>("crowd");
    const wall = $<SVGGElement>("wall-items");
    const seen = new Set<string>();
    // Papel de parede e piso redesenham as paredes e o chão; não viram um nó (ADR 0025).
    const covers = coversOf(conn.furni);
    setDecor(sceneSvg, { wallpaper: covers.wallpaper?.kind, flooring: covers.flooring?.kind, shape: conn.room?.shape });
    for (const f of conn.furni) {
      if (isCover(f.kind)) continue;
      seen.add(f.id);
      const key = `${f.kind}|${f.x}|${f.y}|${f.rot}`;
      const old = furniNodes.get(f.id);
      if (old?.key === key) continue;
      old?.node.remove();
      const node = drawFurni(f);
      node.setAttribute("data-furni", f.id);
      const title = document.createElementNS(NS, "title");
      title.textContent = `${FURNI_BY_KIND.get(f.kind)?.name ?? f.kind} de ${f.ownerName}`; // texto, nunca HTML
      node.prepend(title);
      (placeOf(f.kind) === "wall" ? wall : FURNI_BY_KIND.get(f.kind)?.flat ? rugs : crowd).append(node);
      furniNodes.set(f.id, { node, key, depth: furniDepth(f) });
      needSort = true;
    }
    for (const [id, f] of furniNodes) {
      if (seen.has(id)) continue;
      f.node.remove();
      furniNodes.delete(id);
    }
  }

  function renderDj(): void {
    const pb = conn.room?.playback;
    const djId = pb?.djId ?? null;
    const dj = djId && djId !== ROOM_DJ ? conn.members.get(djId) : undefined;
    const isMeDj = Boolean(dj && dj.id === conn.memberId);
    const reqName = pb?.request ? (conn.members.get(pb.request.by)?.name ?? pb.request.byName) : "";
    const shown = pb?.request
      ? `${ROOM_DJ}:${pb.request.by}:${reqName}`
      : dj
        ? `${dj.id}|${dj.name}|${dj.species}|${dj.color}|${dj.accessory}|${JSON.stringify(dj.equipped ?? {})}|${isMeDj}`
        : null;
    if (shown === djShown) return;
    djShown = shown;
    const slot = $<SVGGElement>("dj-slot");
    slot.replaceChildren();
    $<SVGTextElement>("dj-name").textContent = pb?.request ? `Pedido de ${reqName}` : dj ? `DJ ${dj.name}` : "";
    if (dj) {
      const c = createCharacter(dj.species, dj.color, dj.accessory, dj.equipped);
      c.setAttribute("transform", `translate(${DJ_SPOT.x} ${DJ_SPOT.y}) scale(${DJ_SPOT.scale})`); // atrás da mesa: aparecem cabeça, fones e tronco
      c.classList.add("dancing");
      if (isMeDj) {
        c.setAttribute("data-me", "true");
        const title = document.createElementNS(NS, "title");
        title.textContent = "Clique para editar meu perfil";
        c.append(title);
      }
      slot.append(c);
    }
  }

  function renderVotes(): void {
    const r = conn.room;
    const pb = r?.playback ?? null;
    const v = r?.votes ?? { woot: [], meh: [] };
    const meId = conn.memberId ?? "";
    const meMember = meId ? conn.members.get(meId) : undefined;
    $("woot-n").textContent = String(v.woot.length);
    $("meh-n").textContent = String(v.meh.length);
    $("woot").setAttribute("aria-pressed", String(v.woot.includes(meId)));
    $("meh").setAttribute("aria-pressed", String(v.meh.includes(meId)));
    const hasTrack = Boolean(pb);
    $<HTMLButtonElement>("woot").disabled = !hasTrack;
    $<HTMLButtonElement>("meh").disabled = !hasTrack;
    $("woot").hidden = $("meh").hidden = kind === "live";

    const settings = r?.skipVote ?? DEFAULT_SKIP_VOTE;
    const skipVotes = r?.skipVotes ?? [];
    const voteSkipBtn = $<HTMLButtonElement>("vote-skip");
    voteSkipBtn.hidden = kind === "live" || !settings.enabled;
    let activeListeners = 0;
    for (const m of conn.members.values()) if (m.status === "listening") activeListeners++;
    const needed = skipVotesNeeded(activeListeners, settings);
    $("vote-skip-n").textContent = `${skipVotes.length}/${needed}`;
    const skipVoted = skipVotes.includes(meId);
    voteSkipBtn.setAttribute("aria-pressed", String(skipVoted));

    if (!pb) {
      voteSkipBtn.disabled = true;
      voteSkipBtn.title = "Nada tocando";
    } else if (skipVoted) {
      voteSkipBtn.disabled = false;
      voteSkipBtn.title = "Tirar meu voto para pular";
    } else if (meMember?.status !== "listening") {
      voteSkipBtn.disabled = true;
      voteSkipBtn.title = "Disponível apenas para ouvintes ativos";
    } else {
      const now = conn.serverNow();
      const joinLeft = meMember ? Math.ceil((SKIP_VOTE_JOIN_AGE_MS - (now - meMember.joinedAt)) / 1000) : 0;
      const trackLeft = Math.ceil((SKIP_VOTE_DELAY_MS - expectedPosition(pb, now)) / 1000);
      if (joinLeft > 0) {
        voteSkipBtn.disabled = true;
        voteSkipBtn.title = `Aguarde ${joinLeft} s na sala para votar para pular`;
      } else if (trackLeft > 0) {
        voteSkipBtn.disabled = true;
        voteSkipBtn.title = `Disponível em ${trackLeft} s (após 15 s da faixa)`;
      } else {
        voteSkipBtn.disabled = false;
        voteSkipBtn.title = "Votar para pular esta faixa";
      }
    }

    const votersEl = $("skip-voters");
    if (kind === "music" && settings.enabled && conn.isMod() && skipVotes.length > 0) {
      const voters = skipVotes.map((id) => name(id)).join(", ");
      votersEl.textContent = `Votos para pular (${skipVotes.length}/${needed}): ${voters}`;
      votersEl.hidden = false;
      if (!voteSkipBtn.disabled) voteSkipBtn.title = `${voteSkipBtn.title} · Votaram: ${voters}`;
    } else {
      votersEl.textContent = "";
      votersEl.hidden = true;
    }
  }

  function renderPanels(): void {
    const r = conn.room;
    const me = conn.memberId;
    if (kind === "music" && conn.role === "owner") {
      const sv = r?.skipVote ?? DEFAULT_SKIP_VOTE;
      const enabledEl = $<HTMLInputElement>("skip-vote-enabled");
      const ratioEl = $<HTMLSelectElement>("skip-vote-ratio");
      const minEl = $<HTMLSelectElement>("skip-vote-min");
      enabledEl.checked = sv.enabled;
      ratioEl.value = String(sv.ratio);
      minEl.value = String(sv.minVotes);
      ratioEl.disabled = !sv.enabled;
      minEl.disabled = !sv.enabled;
    }
    // Fila de DJs
    const queue = r?.djQueue ?? [];
    $("djq-n").textContent = String(queue.length);
    const items: HTMLLIElement[] = [];
    if (r?.playback) {
      const li = document.createElement("li");
      li.className = "dj-item playing";
      const badge = document.createElement("span");
      badge.className = "dj-badge";
      badge.textContent = "No ar";
      li.append(badge);
      const avatar = r.playback.request
        ? memberAvatar(r.playback.request.by, r.playback.request.byAvatar, 26)
        : memberAvatar(r.playback.djId, undefined, 26);
      if (avatar) li.append(avatar);
      const text = document.createElement("span");
      text.className = "dj-text";
      if (r.playback.request) {
        const reqName = conn.members.get(r.playback.request.by)?.name ?? r.playback.request.byName;
        text.textContent = `Pedido de ${reqName}: ${r.playback.track.title}`;
      } else {
        text.textContent = `${name(r.playback.djId)}: ${r.playback.track.title}`;
      }
      li.append(text);
      items.push(li);
    }
    queue.forEach((id, idx) => {
      const li = document.createElement("li");
      li.className = "dj-item";
      const badge = document.createElement("span");
      badge.className = "dj-badge";
      badge.textContent = `#${idx + 1}`;
      li.append(badge);
      const avatar = memberAvatar(id, undefined, 26);
      if (avatar) li.append(avatar);
      const text = document.createElement("span");
      text.className = "dj-text";
      text.textContent = name(id) + (id === me ? " (você)" : "");
      li.append(text);
      if (conn.isMod() && id !== me) li.append(button("tirar", () => conn.act({ type: "remove-dj", memberId: id }), `tirar ${name(id)} da fila`));
      items.push(li);
    });
    $("djq").replaceChildren(...items);
    const inBooth = queue.includes(me ?? "") || r?.playback?.djId === me;
    $("dj-join").hidden = inBooth;
    $("dj-leave").hidden = !inBooth;
    $<HTMLButtonElement>("dj-join").disabled = conn.playlist.length === 0;
    $("dj-join").title = conn.playlist.length === 0 ? "Adicione faixas à sua lista primeiro" : "";
    $("skip").hidden = !(r?.playback && (r.playback.djId === me || r.playback.request?.by === me || conn.isMod()));
    renderRequests();

    // Placar da noite (ADR 0013): XP ganho nesta sala, desde que entrou. Some ao fechar a sala.
    const scored = [...conn.members.values()].filter((m) => (m.roomXp ?? 0) > 0).sort((a, b) => (b.roomXp ?? 0) - (a.roomXp ?? 0)).slice(0, 5);
    $("scoreboard").replaceChildren(
      ...(scored.length
        ? scored.map((m, i) => {
            const li = document.createElement("li");
            li.className = `score-row${m.id === me ? " me" : ""}`;
            const pos = document.createElement("b");
            pos.textContent = `${i + 1}`;
            const label = document.createElement("span");
            label.textContent = m.name + (m.id === me ? " (você)" : "");
            const pts = document.createElement("span");
            pts.className = "muted small";
            pts.textContent = `${m.roomXp} XP${m.woots ? ` · ${m.woots} curtida${m.woots > 1 ? "s" : ""}` : ""}`;
            li.append(pos, avatarSvg(m.species, m.color, m.accessory, 24), label, pts);
            return li;
          })
        : [Object.assign(document.createElement("li"), { className: "muted small", textContent: "Ninguém pontuou nesta sala ainda. XP vem de ficar ativo, woots na sua faixa e pedidos que tocam." })]),
    );

    // Pessoas
    const people = [...conn.members.values()];
    $("people-n").textContent = String(people.length);
    $("people").replaceChildren(
      ...people.map((m) => {
        const li = document.createElement("li");
        li.append(avatarSvg(m.species, m.color, m.accessory, 28));
        const label = document.createElement("span");
        label.textContent = `${m.name}${m.id === me ? " (você)" : ""}`;
        li.append(label);
        if (medalFor(m.likes ?? 0)) li.append(medalBadge(m.likes ?? 0));
        for (const tag of [`nv ${levelInfo(m.xp ?? 0).level}`, m.role === "owner" ? "dono" : m.role === "mod" ? "moderação" : "", m.muted ? "silenciado" : "", m.status !== "listening" ? STATUS_PT[m.status] : ""]) {
          if (!tag) continue;
          const t = document.createElement("span");
          t.className = "tag";
          t.textContent = tag;
          li.append(t);
        }
        if (m.id !== me) li.append(button("trocar", () => trade.start(m.id), `propor uma troca a ${m.name}`));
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

  // ---------- XP (ADR 0010): vem do tempo na sala com atividade, não do vídeo; guardado no perfil salvo (ADR 0011) ----------

  function renderXp(): void {
    const xp = conn.me()?.xp ?? 0;
    const { level, into, need } = levelInfo(xp);
    $("my-level").textContent = `Nv ${level}`;
    $("my-xp-fill").style.width = `${Math.round((into / need) * 100)}%`;
    const label = `Nível ${level}: ${into} de ${need} XP para o próximo. XP total: ${xp}.`;
    $("my-xp").setAttribute("aria-label", label);
    $("my-xp").title = `${label} Você ganha ${XP_RULES.timeAmount} XP a cada 5 min na sala com mais gente, se falou, reagiu, votou ou andou nos últimos 10 min. ${store.account() ? "Fica guardado no seu perfil salvo." : "Sem perfil salvo, some ao sair da sala."}`;
  }

  /** Curtidas de cada pessoa na última mensagem, para notar medalha nova. */
  const lastLikes = new Map<string, number>();

  const XP_PT: Record<XpReason, string> = { time: "tempo na sala", woot: "woots na sua faixa", request: "seu pedido tocou" };

  function onXp(amount: number, reason: XpReason, total: number): void {
    const before = levelInfo(total - amount).level;
    const after = levelInfo(total).level;
    // Woot já aparece na linha de curtidas.
    if (reason === "request") systemLine(`+${amount} XP: ${XP_PT[reason]}.`);
    if (after > before) {
      systemLine(`Você subiu para o nível ${after}!`);
      if (conn.memberId) reactBody(conn.memberId, "woot");
    }
    const me = conn.memberId;
    const target = me && conn.room?.playback?.djId === me ? $<SVGGElement>("dj-slot").firstElementChild : me ? avatars.get(me)?.node : null;
    if (!target) return;
    const t = document.createElementNS(NS, "text");
    t.setAttribute("class", "xp-pop");
    t.setAttribute("text-anchor", "middle");
    t.setAttribute("x", "0");
    t.setAttribute("y", "-74");
    t.textContent = `+${amount} XP`;
    target.append(t);
    setTimeout(() => t.remove(), 2200);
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

  /** Pedidos da sala: todo mundo vê, vota e o mais votado toca na vez da sala. */
  function renderRequests(): void {
    const requests = conn.room?.requests ?? [];
    const me = conn.memberId ?? "";
    $("req-n").textContent = String(requests.length);
    $("req-empty").hidden = requests.length > 0;
    const list = $("requests");
    const focusedId = list.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.requestId : undefined;
    list.replaceChildren(
      ...requests.map((req, i) => {
        const li = document.createElement("li");
        li.className = "request";
        const voted = req.votes.includes(me);
        const up = button(`▲ ${req.votes.length}`, () => conn.act({ type: "vote-request", requestId: req.id }), `${voted ? "Tirar voto de" : "Votar em"} ${req.track.title}, ${req.votes.length} ${req.votes.length === 1 ? "voto" : "votos"}`);
        up.className = "req-vote";
        up.setAttribute("aria-pressed", String(voted));
        up.dataset.requestId = req.id;
        const avatarSlot = document.createElement("span");
        avatarSlot.className = "req-avatar";
        avatarSlot.setAttribute("aria-hidden", "true");
        const icon = memberAvatar(req.by, req.byAvatar, 28);
        if (icon) avatarSlot.append(icon);
        const text = document.createElement("div");
        const title = document.createElement("span");
        title.textContent = req.track.title;
        const meta = document.createElement("span");
        meta.className = "muted small";
        const byName = conn.members.get(req.by)?.name ?? req.byName;
        const from = req.track.provider === "youtube" ? "YouTube" : req.track.provider === "spotify" ? "Spotify" : "faixa local";
        meta.textContent = `${i === 0 ? "Próximo da sala · " : ""}pedido de ${byName}${req.by === me ? " (você)" : ""} · ${from}`;
        text.append(title, meta);
        li.append(up, avatarSlot, text);
        if (req.by === me || conn.isMod()) li.append(button("Retirar", () => conn.act({ type: "remove-request", requestId: req.id }), `Retirar o pedido ${req.track.title}`));
        return li;
      }),
    );
    if (focusedId) list.querySelector<HTMLElement>(`[data-request-id="${CSS.escape(focusedId)}"]`)?.focus({ preventScroll: true });
  }

  function renderSr(): void {
    const v = conn.room?.votes ?? { woot: [], meh: [] };
    $("sr-members").replaceChildren(
      ...[...conn.members.values()].map((m) => {
        const li = document.createElement("li");
        const vote = v.woot.includes(m.id) ? ", curtindo" : v.meh.includes(m.id) ? ", achou meh" : "";
        const pb = conn.room?.playback;
        const dj = pb?.djId === m.id ? ", está na cabine de DJ" : pb?.request?.by === m.id ? ", pediu a faixa que está tocando" : "";
        li.textContent = `${m.name} (${SPECIES_PT[m.species]}), ${regionName(m)}, ${STATUS_PT[m.status]}${vote}${dj}`;
        return li;
      }),
    );
  }

  function regionName(m: Member): string {
    const seat = m.sitting ? conn.furni.find((f) => f.id === m.sitting) : undefined;
    if (seat) return `sentado em: ${FURNI_BY_KIND.get(seat.kind)?.name ?? "um móvel"}`;
    if (m.x + m.y <= 5) return "perto da cabine";
    if (m.x >= 5 && m.x <= 8 && m.y >= 5 && m.y <= 8) return "na pista de dança";
    return "na sala";
  }

  function chatLine(memberId: string, m: Member | undefined, text: string): void {
    const li = document.createElement("li");
    li.dataset.memberId = memberId;
    const avatarSlot = document.createElement("span");
    avatarSlot.className = "chat-avatar";
    avatarSlot.setAttribute("aria-hidden", "true");
    if (m) avatarSlot.append(avatarSvg(m.species, m.color, m.accessory, 36));
    const who = document.createElement("span");
    who.className = "who";
    who.textContent = m?.name ?? "alguém";
    const bubble = document.createElement("span");
    bubble.className = "bubble";
    bubble.textContent = text; // XSS: nunca innerHTML com texto de usuário
    const box = document.createElement("div");
    box.append(who, bubble);
    li.append(avatarSlot, box);
    appendLog(li);
    markUnread();
  }

  function refreshChatMember(m: Member): void {
    for (const li of $("chat-log").querySelectorAll<HTMLLIElement>(`li[data-member-id="${CSS.escape(m.id)}"]`)) {
      const who = li.querySelector(".who");
      if (who) who.textContent = m.name;
      const slot = li.querySelector(".chat-avatar");
      if (slot) slot.replaceChildren(avatarSvg(m.species, m.color, m.accessory, 36));
    }
  }

  function selectTab(tab: Tab): void {
    for (const t of TABS) {
      const on = t === tab;
      $(`tab-${t}`).setAttribute("aria-selected", String(on));
      $(t === "chat" ? "chat-panel" : `${t}-panel`).hidden = !on;
    }
    if (tab === "chat") $("tab-chat").querySelector(".badge")?.remove();
    editor.setOpen(tab === "furni"); // aba Móveis aberta = clicar na sala decora
    $("app").classList.toggle("drawer-open", tab !== "chat");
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
    // Na sala, o aviso aparece no canto e some sozinho (ADR 0027); o histórico fica para leitores de tela.
    const feed = $("feed");
    const item = document.createElement("li");
    item.textContent = text;
    feed.append(item);
    while (feed.children.length > 4) feed.firstElementChild?.remove();
    setTimeout(() => item.classList.add("leaving"), FEED_MS);
    setTimeout(() => item.remove(), FEED_MS + 500);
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
    // O emoji sobe da cabeça; corações e fogo saem em trio, espalhados.
    const burst = emoji === "❤️" || emoji === "🔥" ? [[0, 0], [-16, 180], [16, 360]] : [[0, 0]];
    for (const [dx, delay] of burst) {
      const t = document.createElementNS(NS, "text");
      t.setAttribute("class", dx ? "reaction small" : "reaction");
      t.setAttribute("text-anchor", "middle");
      t.setAttribute("x", String(dx));
      t.setAttribute("y", dx ? "-62" : "-70");
      if (delay) t.style.animationDelay = `${delay}ms`;
      t.textContent = emoji;
      target.append(t);
      setTimeout(() => t.remove(), 2500 + delay!);
    }
    reactBody(memberId, REACTION_KIND[emoji] ?? "love");
  }

  /** O bicho reage com o corpo: pula, treme, bate palma... (classe react-* por REACTION_MS). */
  function reactBody(memberId: string, kind: string): void {
    if (reducedMotion) return;
    const a = avatars.get(memberId);
    if (a) a.reaction = { kind, until: Date.now() + REACTION_MS };
    if (conn.room?.playback?.djId === memberId) {
      const c = $<SVGGElement>("dj-slot").firstElementChild;
      if (c) {
        c.classList.add(`react-${kind}`);
        setTimeout(() => c.classList.remove(`react-${kind}`), REACTION_MS);
      }
    }
    countHype();
  }

  /** Muitas reações em pouco tempo: a pista inteira pula junto por alguns segundos. */
  function countHype(): void {
    const now = Date.now();
    hypeHits.push(now);
    while (hypeHits.length && hypeHits[0]! < now - HYPE_WINDOW) hypeHits.shift();
    if (hypeHits.length < HYPE_COUNT || now < hypeUntil || !conn.room?.playback) return;
    hypeHits.length = 0;
    hypeUntil = now + HYPE_MS;
    $("app").classList.add("hype");
    setTimeout(() => $("app").classList.remove("hype"), HYPE_MS);
  }

  /** Quem acabou de apertar "Curti!" dá um pulo; quem apertou "Meh" murcha. */
  function reactToVotes(room: RoomState | null): void {
    const v = room?.votes ?? { woot: [], meh: [] };
    const before = prevVotes;
    prevVotes = v;
    if (!before) return;
    if (v.woot.some((id) => !before.woot.includes(id))) playWoot(); // som curtinho (ADR 0023)
    for (const id of v.woot) {
      if (before.woot.includes(id)) continue;
      reactBody(id, "woot");
      // Onda de luz pela pista a partir de quem curtiu (ADR 0024).
      const at = avatars.get(id);
      if (at) danceFloor.woot(Math.round(at.x), Math.round(at.y));
    }
    for (const id of v.meh) if (!before.meh.includes(id)) reactBody(id, "meh");
  }

  /**
   * O que a pessoa escreveu aparece num balão sobre o bicho e vira o histórico do chat (ADR 0027): cada
   * balão fica onde a pessoa estava, sobe devagar, é empurrado para cima pelos mais novos que encostam
   * nele e some depois de um tempo.
   */
  function showBubble(memberId: string, text: string): void {
    const lines = wrapBubble(text);
    if (!lines.length) return;
    let x: number, y: number, scale: number;
    const a = avatars.get(memberId);
    if (conn.room?.playback?.djId === memberId) [x, y, scale] = [DJ_SPOT.x, DJ_SPOT.y, DJ_SPOT.scale];
    else if (a && conn.members.has(memberId)) {
      const p = toScreen(a.x, a.y);
      p.y -= tileLift(conn.room?.shape, a.x, a.y); // no palco elevado, o balão sobe junto (ADR 0026)
      [x, y, scale] = [p.x, p.y, CHAR_SCALE];
    } else return;
    const lineH = 14;
    // Balão em pixel art (ADR 0023); o tamanho é arredondado para pixels inteiros da arte.
    const art = bubbleArt(
      Math.max(34, Math.max(...lines.map((l) => [...l].length)) * 6.8 + 18),
      lines.length * lineH + 10,
      BUBBLE_LIFT,
      memberId === conn.memberId,
    );
    const { width, height, box } = art;
    const node = document.createElementNS(NS, "g") as SVGGElement;
    node.setAttribute("class", memberId === conn.memberId ? "speech me" : "speech");
    const pop = document.createElementNS(NS, "g");
    node.append(pop);
    const t = document.createElementNS(NS, "text");
    t.setAttribute("class", "speech-text");
    t.setAttribute("text-anchor", "middle");
    lines.forEach((line, i) => {
      const span = document.createElementNS(NS, "tspan");
      span.setAttribute("x", "0");
      span.setAttribute("y", String(-BUBBLE_LIFT - height + 16 + i * lineH));
      span.textContent = line; // sempre texto, nunca HTML
      t.append(span);
    });
    box.append(t);
    pop.append(box, art.tail);
    $<SVGGElement>("bubbles").append(node); // o mais recente fica por cima
    // Mais texto, mais tempo na tela (entre 14 e 24 segundos).
    const ttl = Math.min(24000, 14000 + [...text].length * 60) + (reducedMotion ? 4000 : 0);
    // Os pés de quem falou, presos ali: o balão não segue o bicho depois (como um histórico).
    // Dentro da parte da sala que aparece agora (com zoom, a vista é menor que a cena).
    const vb = sceneSvg.viewBox.baseVal;
    const half = (width / 2) * scale;
    const cx = Math.min(Math.max(x, vb.x + half + 4), vb.x + vb.width - half - 4);
    const shift = Math.round(((cx - x) / scale) * 10) / 10;
    if (shift) box.setAttribute("transform", `translate(${shift} 0)`);
    const bottom = y - BUBBLE_LIFT * scale;
    bubbles.unshift({ memberId, node, tail: art.tail, x, y, scale, left: cx - half, right: cx + half, height: height * scale, bottom, born: Date.now(), ttl });
    while (bubbles.length > MAX_BUBBLES) bubbles.pop()?.node.remove();
    placeBubbles();
  }

  /** Sobe os balões com o tempo, empilha os que se encostam (o mais novo embaixo) e tira os velhos. */
  function placeBubbles(): void {
    const now = Date.now();
    const placed: Bubble[] = [];
    for (let i = 0; i < bubbles.length; i++) {
      const b = bubbles[i]!;
      const age = now - b.born;
      if (age > b.ttl) {
        b.node.remove();
        bubbles.splice(i--, 1);
        continue;
      }
      // Sobe devagar sozinho; um balão mais novo que encosta empurra este para cima.
      let target = b.y - BUBBLE_LIFT * b.scale - (reducedMotion ? 0 : (age / 1000) * BUBBLE_RISE);
      for (const n of placed) {
        if (n.right < b.left - 2 || n.left > b.right + 2) continue;
        target = Math.min(target, n.bottom - n.height - BUBBLE_GAP);
      }
      b.bottom = reducedMotion ? target : b.bottom + (target - b.bottom) * 0.25;
      placed.push(b);
      const tr = `translate(${b.x.toFixed(1)} ${(b.bottom + BUBBLE_LIFT * b.scale).toFixed(1)}) scale(${b.scale.toFixed(3)})`;
      if (b.node.getAttribute("transform") !== tr) b.node.setAttribute("transform", tr);
      // A ponta só aponta para quem falou enquanto o balão ainda está em cima da cabeça.
      const tailOn = b.y - BUBBLE_LIFT * b.scale - b.bottom < 6;
      if (b.tail.style.visibility !== (tailOn ? "" : "hidden")) b.tail.style.visibility = tailOn ? "" : "hidden";
      // Some nos últimos segundos; acima da cena, já foi.
      const fade = Math.min(1, (b.ttl - age) / BUBBLE_FADE_MS);
      const op = fade < 1 ? fade.toFixed(2) : "";
      if (b.node.style.opacity !== op) b.node.style.opacity = op;
      if (b.bottom - b.height < BUBBLE_GONE_Y) b.ttl = Math.min(b.ttl, age + 300);
    }
  }

  function onMessage(msg: ServerMessage): void {
    onQueueMessage?.(msg);
    onSpotifyMessage?.(msg);
    const profileHandled = profilePanel?.onMessage(msg) ?? false;
    if (trade.onMessage(msg)) return;
    shop.onMessage(msg);
    if (msg.type === "furni") renderFurni();
    editor.onMessage(msg);
    switch (msg.type) {
      case "welcome":
        prevVotes = msg.room.votes;
        for (const m of msg.members) lastLikes.set(m.id, m.likes ?? 0);
        systemLine(kind === "live" ? "Você entrou na sala de live." : "Você entrou na sala de música.");
        playJoin();
        if (conn.role === "owner") systemLine("Você é o dono desta sala. Só entra quem tem o código de convite: copie o link e mande para quem você chamar.");
        break;
      case "member-joined":
        lastLikes.set(msg.member.id, msg.member.likes ?? 0);
        systemLine(`${msg.member.name} chegou`);
        playJoin();
        break;
      case "member-left":
        systemLine("Alguém saiu da sala");
        break;
      case "member": {
        // Medalha nova de curtidas (ADR 0015): todo mundo da sala vê.
        const before = medalFor(lastLikes.get(msg.member.id) ?? 0);
        const after = medalFor(msg.member.likes ?? 0);
        lastLikes.set(msg.member.id, msg.member.likes ?? 0);
        if (after > before) {
          const who = msg.member.id === conn.memberId ? "Você ganhou" : `${msg.member.name} ganhou`;
          systemLine(`🏅 ${who} a medalha de ${medalLabel(after)} curtidas!`);
          reactBody(msg.member.id, "woot");
        }
        refreshChatMember(msg.member);
        break;
      }
      case "likes":
        systemLine(`+${msg.count} curtida${msg.count > 1 ? "s" : ""} na sua faixa. Total: ${msg.total}.`);
        break;
      case "chat":
        chatLine(msg.memberId, conn.members.get(msg.memberId), msg.text);
        showBubble(msg.memberId, msg.text);
        return;
      case "react":
        showReaction(msg.memberId, msg.emoji);
        return;
      case "wave":
        showReaction(msg.memberId, "👋");
        return;
      case "xp":
        onXp(msg.amount, msg.reason, msg.total);
        break;
      case "moved":
      case "pong":
      case "furni":
      case "inventory":
        return;
      case "rejected": {
        if (profileHandled) return;
        const text = REJECT_PT[msg.reason];
        if (text) systemLine(text);
        return;
      }
      case "link":
        history.replaceState(null, "", `/r/${msg.code}`);
        systemLine(`Código de convite trocado para ${msg.code}. O código e o link antigos não funcionam mais.`);
        break;
      case "room":
        reactToVotes(msg.room);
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
    const playing = Boolean(conn.room?.playback && !conn.room.playback.paused);
    const nowMs = Date.now();
    // 1) onde cada um está pelo caminho do servidor; 2) afasta quem divide o ladrilho; 3) suaviza.
    const raw: { id: string; x: number; y: number }[] = [];
    const walking = new Map<string, { dx: number; dy: number }>();
    const seated = new Map<string, PlacedFurni>();
    for (const a of avatars.values()) {
      const m = conn.members.get(a.id);
      if (!m) continue;
      // Quem está tocando aparece só na cabine; volta para a pista quando a faixa acaba.
      const display = a.id === djId ? "none" : "";
      if (a.node.style.display !== display) a.node.style.display = display;
      if (display) continue;
      const p = reducedMotion ? { x: m.x, y: m.y, dx: 0, dy: 0 } : walkAt({ x: m.fromX, y: m.fromY }, m.path, m, m.t0, serverNow);
      if (p.dx || p.dy) walking.set(a.id, { dx: p.dx, dy: p.dy });
      const seat = !walking.has(a.id) && m.sitting ? conn.furni.find((f) => f.id === m.sitting) : undefined;
      if (seat) seated.set(a.id, seat);
      raw.push({ id: a.id, x: p.x, y: p.y });
    }
    // Sentados ficam exatamente no assento; só quem está de pé é afastado.
    const spread = separate(raw.filter((r) => !seated.has(r.id)));
    let reorder = false;
    for (const r of raw) {
      const a = avatars.get(r.id)!;
      const m = conn.members.get(r.id)!;
      const t = spread.get(r.id) ?? r;
      const k = reducedMotion ? 1 : 0.3;
      a.x += (t.x - a.x) * k;
      a.y += (t.y - a.y) * k;
      if (Math.abs(t.x - a.x) < 0.002) a.x = t.x;
      if (Math.abs(t.y - a.y) < 0.002) a.y = t.y;
      const seat = seated.get(r.id);
      const sp = toScreen(a.x, a.y);
      sp.y -= tileLift(conn.room?.shape, a.x, a.y); // em cima do palco elevado (ADR 0026)
      const tr = `translate(${sp.x.toFixed(1)} ${(sp.y + (seat ? SIT_DROP : 0)).toFixed(1)}) scale(${CHAR_SCALE})`;
      if (a.node.getAttribute("transform") !== tr) a.node.setAttribute("transform", tr);
      if (r.id === conn.memberId) camera.follow(sp.x, sp.y - 30); // com zoom, a câmera acompanha você
      const depth = seat ? furniDepth(seat) + 0.1 : a.x + a.y + 0.05;
      if (Math.abs(depth - a.depth) > 0.01) {
        a.depth = depth;
        reorder = true;
      }
      // Na tela isométrica, andar em +x vai para a direita e em +y para a esquerda.
      const step = walking.get(r.id);
      const screenDx = step ? step.dx - step.dy : 0;
      const facing: 1 | -1 = seat ? seatFacing(seat.rot) : screenDx < 0 ? -1 : screenDx > 0 ? 1 : a.facing;
      if (facing !== a.facing) {
        a.facing = facing;
        a.flip.setAttribute("transform", facing < 0 ? "scale(-1 1)" : "");
      }
      // Andando para cima na tela (dx + dy < 0) o bicho fica de costas; sentado, sempre de frente.
      const back = seat ? false : step ? step.dx + step.dy < 0 : a.back;
      if (back !== a.back) {
        a.back = back;
        const char = a.flip.firstElementChild;
        if (char) setView(char, back ? "back" : "front");
      }
      if (a.reaction && a.reaction.until <= nowMs) a.reaction = undefined;
      // Com música tocando, todo mundo na pista balança a cabeça; quem curtiu dança; quem reagiu faz a reação;
      // quem escolheu dançar ou sentar (gesto) fica assim até andar.
      const mood = step ? "walking"
        : a.reaction ? `react-${a.reaction.kind}`
        : m.pose ? `pose-${m.pose}`
        : v.woot.includes(a.id) ? "dancing"
        : v.meh.includes(a.id) ? "meh"
        : playing && m.status !== "away" ? "grooving" : "";
      const cls = [a.id === conn.memberId ? "me" : "", m.status === "away" ? "away" : "", seat ? "sitting" : "", mood].filter(Boolean).join(" ");
      if (a.node.getAttribute("class") !== cls) a.node.setAttribute("class", cls);
    }
    placeBubbles();
    if (reorder || needSort) {
      needSort = false;
      // Quem está mais à frente na grade (maior x + y) é desenhado por cima; móveis e bichos juntos.
      const crowd = $<SVGGElement>("crowd");
      const items: { depth: number; node: SVGGElement }[] = [
        ...[...furniNodes.values()].filter((f) => f.node.parentNode === crowd).map((f) => ({ depth: f.depth, node: f.node })),
        ...[...avatars.values()].map((a) => ({ depth: a.depth, node: a.node })),
      ];
      items.sort((x, y) => x.depth - y.depth).forEach((it) => crowd.append(it.node));
    }
    requestAnimationFrame(frame);
  }

  // ---------- controles ----------
  function moveTo(x: number, y: number): void {
    const t = nearestTile(x, y);
    conn.act({ type: "move", x: t.x, y: t.y });
    if (reducedMotion) return;
    // Marca no ladrilho mostrando para onde você vai.
    const mark = document.createElementNS(NS, "polygon");
    mark.setAttribute("class", "move-mark");
    mark.setAttribute("points", tilePoints(t.x, t.y, 0, 0.08));
    $<SVGGElement>("marks").append(mark);
    setTimeout(() => mark.remove(), 700);
  }

  /** Ladrilho sob o ponteiro (null fora da grade). */
  function tileAt(ev: MouseEvent): Tile | null {
    const pt = sceneSvg.createSVGPoint();
    pt.x = ev.clientX;
    pt.y = ev.clientY;
    const p = pt.matrixTransform(sceneSvg.getScreenCTM()!.inverse());
    const f = fromScreen(p.x, p.y);
    const t = { x: Math.round(f.x), y: Math.round(f.y) };
    return inGrid(t.x, t.y) ? t : null;
  }

  const sfx = $<HTMLButtonElement>("sfx");
  const showSfx = () => {
    sfx.setAttribute("aria-pressed", String(soundsOn()));
    sfx.textContent = soundsOn() ? "🔔" : "🔕";
  };
  sfx.onclick = () => {
    setSoundsOn(!soundsOn());
    showSfx();
  };
  showSfx();
  const camera = mountCamera(sceneSvg, { zoomIn: $("cam-in"), zoomOut: $("cam-out"), reset: $("cam-reset") });
  const scene = sceneSvg;
  const cursor = $<SVGPolygonElement>("tile-cursor");
  scene.addEventListener("pointermove", (ev) => {
    const t = ev.pointerType === "touch" ? null : tileAt(ev);
    editor.onHover(t);
    if (!t) {
      cursor.setAttribute("visibility", "hidden");
      return;
    }
    cursor.setAttribute("points", tilePoints(t.x, t.y));
    cursor.setAttribute("visibility", "visible");
  });
  scene.addEventListener("pointerleave", () => {
    cursor.setAttribute("visibility", "hidden");
    editor.onHover(null);
  });
  scene.addEventListener("click", (ev) => {
    const target = ev.target as Element | null;
    if (editor.active()) {
      editor.onSceneClick(tileAt(ev), target?.closest("[data-furni]")?.getAttribute("data-furni") ?? null);
      return;
    }
    const clicked = target?.closest("[data-member]");
    if (clicked) {
      const id = clicked.getAttribute("data-member")!;
      if (id === conn.memberId) profilePanel?.open();
      else memberCard.open(id);
      return;
    }
    // Clique fora da grade vai para o ladrilho mais perto da borda.
    const pt = scene.createSVGPoint();
    pt.x = ev.clientX;
    pt.y = ev.clientY;
    const p = pt.matrixTransform(scene.getScreenCTM()!.inverse());
    const f = fromScreen(p.x, p.y); // num sofá ou pufe: anda até ele e senta
    moveTo(f.x, f.y);
  });
  scene.addEventListener("keydown", (ev) => {
    const me = conn.me();
    if (!me || editor.active()) return;
    // Setas seguem a tela: cima = para o fundo, direita = para a direita (diagonais da grade).
    const delta: Record<string, [number, number]> = { ArrowUp: [-1, -1], ArrowDown: [1, 1], ArrowLeft: [-1, 1], ArrowRight: [1, -1] };
    const d = delta[ev.key];
    if (!d) return;
    ev.preventDefault();
    const x = Math.min(Math.max(me.x + d[0], 0), GRID.cols - 1);
    const y = Math.min(Math.max(me.y + d[1], 0), GRID.rows - 1);
    moveTo(x, y);
  });
  $("woot").onclick = () => conn.act({ type: "vote", vote: "woot" });
  $("meh").onclick = () => conn.act({ type: "vote", vote: "meh" });
  $("vote-skip").onclick = () => conn.act({ type: "vote-skip" });
  $("room-pause").onclick = () => conn.act({ type: "pause-room", paused: !conn.room?.playback?.paused });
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
  $<HTMLFormElement>("listing-form").onsubmit = (ev) => {
    ev.preventDefault();
    const listed = $<HTMLInputElement>("listing-on").checked;
    conn.act({ type: "set-listing", listed, name: $<HTMLInputElement>("listing-name").value });
    systemLine(listed ? "Sua sala aparece na lista de salas abertas." : "Sua sala saiu da lista de salas abertas.");
  };
  const sendSkipVoteSettings = () => {
    const enabled = $<HTMLInputElement>("skip-vote-enabled").checked;
    const ratio = Number($<HTMLSelectElement>("skip-vote-ratio").value);
    const minVotes = Number($<HTMLSelectElement>("skip-vote-min").value);
    conn.act({ type: "set-skip-vote", enabled, ratio, minVotes });
  };
  $<HTMLInputElement>("skip-vote-enabled").onchange = sendSkipVoteSettings;
  $<HTMLSelectElement>("skip-vote-ratio").onchange = sendSkipVoteSettings;
  $<HTMLSelectElement>("skip-vote-min").onchange = sendSkipVoteSettings;
  $("screen-cta-btn").onclick = () => {
    selectTab(kind === "live" ? "live" : "dj");
    $<HTMLElement>(kind === "live" ? "live-input" : "yt-query").focus();
  };
  // As abas abrem uma gaveta por cima da sala; apertar a aba aberta (ou Esc) fecha (ADR 0027).
  const openTab = (): Tab => TABS.find((t) => $(`tab-${t}`).getAttribute("aria-selected") === "true") ?? "chat";
  for (const t of TABS) $(`tab-${t}`).onclick = () => selectTab(openTab() === t ? "chat" : t);
  document.addEventListener("keydown", (ev) => {
    if (ev.key !== "Escape" || openTab() === "chat" || document.querySelector("dialog[open]")) return;
    selectTab("chat");
  });
  $("share").onclick = async () => {
    const link = `${location.origin}/r/${conn.code}`;
    try {
      await navigator.clipboard.writeText(link);
      systemLine(`Link copiado: ${link}`);
    } catch {
      systemLine(`Link da sala: ${link}`);
    }
  };
  // Status: aba escondida conta como ausente.
  document.addEventListener("visibilitychange", () => {
    if (conn.connected) conn.act({ type: "status", status: document.hidden ? "away" : "listening" });
  });

  setInterval(() => {
    if (kind === "music" && conn.room?.playback) renderVotes();
  }, 1000);
  conn.connect();
  requestAnimationFrame(frame);
  (window as unknown as Record<string, unknown>).__vhub = conn; // ajuda testes e depuração
  return conn;
}
