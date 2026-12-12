// Adaptador do YouTube sobre o mesmo servidor e modelo de estado do PoC 1.
// Usa só a IFrame Player API (sem Data API, sem chave). O player fica visível
// e sem sobreposições, como pedem os termos. Nada aqui tenta tocar em segundo plano.
import { RoomConnection, randomColor } from "../shared/client/connection.ts";
import { Recorder, percentile } from "../shared/client/recorder.ts";
import { expectedPosition, type PlaybackState } from "../shared/room.ts";
import { decideCorrection } from "../shared/sync.ts";
import type { Member } from "../shared/protocol.ts";

// Tipos mínimos da IFrame API que usamos.
interface YTPlayer {
  loadVideoById(opts: { videoId: string; startSeconds?: number }): void;
  cueVideoById(opts: { videoId: string; startSeconds?: number }): void;
  playVideo(): void;
  pauseVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): number;
  setPlaybackRate(rate: number): void;
  getPlaybackRate(): number;
  getVideoData(): { video_id: string; title: string };
}
interface YTNamespace {
  Player: new (el: string, opts: unknown) => YTPlayer;
  PlayerState: { PLAYING: number; PAUSED: number; BUFFERING: number; ENDED: number; CUED: number };
}
declare global {
  interface Window { YT?: YTNamespace; onYouTubeIframeAPIReady?: () => void }
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const recorder = new Recorder();
const params = new URLSearchParams(location.search);
$("net").textContent = `Rede simulada: atraso ${params.get("delay") ?? 0} ms, jitter ${params.get("jitter") ?? 0} ms`;
const name = params.get("name") ?? `ouvinte-${Math.floor(Math.random() * 1000)}`;

const counters = { autoplayBlocked: 0, embedRefused: 0, seeks: 0, rateIgnored: 0 };
let player: YTPlayer | null = null;
let ready = false;
let loadedKey: string | null = null;
let failedKey: string | null = null;

const room = new RoomConnection({ name, color: randomColor() }, {
  onState: renderState,
  onMembers: renderMembers,
  onConnection: (ok) => recorder.mark(room.serverNow(), ok ? "connected" : "disconnected"),
});

function fmt(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function renderState(s: PlaybackState): void {
  $("now").textContent = s.current ? s.current.title + (s.paused ? " (pausado)" : "") : "Nada tocando";
  $("queue").replaceChildren(
    ...s.queue.map((t) => {
      const li = document.createElement("li");
      li.textContent = `${t.title} · por ${room.members.get(t.addedBy)?.name ?? t.addedBy}`;
      return li;
    }),
  );
}

function renderMembers(ms: Map<string, Member>): void {
  const labels: Record<Member["status"], string> = { listening: "assistindo", away: "caiu, voltando…", "cant-play": "não consegue tocar este vídeo" };
  $("members").replaceChildren(
    ...[...ms.values()].map((m) => {
      const li = document.createElement("li");
      const dot = document.createElement("span");
      dot.className = "dot";
      dot.style.background = m.color;
      li.append(dot, `${m.name}${m.id === room.memberId ? " (você)" : ""} · ${labels[m.status]}`);
      return li;
    }),
  );
}

function parseVideoId(input: string): string | null {
  const s = input.trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  try {
    const u = new URL(s);
    if (u.hostname === "youtu.be") return u.pathname.slice(1, 12) || null;
    const v = u.searchParams.get("v");
    if (v && /^[\w-]{11}$/.test(v)) return v;
  } catch {
    /* não é URL */
  }
  return null;
}

function loadApi(): void {
  window.onYouTubeIframeAPIReady = () => {
    player = new window.YT!.Player("player", {
      width: "480",
      height: "270",
      playerVars: { playsinline: 1, rel: 0 },
      events: {
        onReady: () => {
          ready = true;
        },
        onError: (e: { data: number }) => {
          // 101 e 150: o dono do vídeo não permite embed. Falha individual: a sala segue.
          if (e.data === 101 || e.data === 150) counters.embedRefused++;
          failedKey = loadedKey;
          $("notice").textContent = `Este vídeo não toca aqui (erro ${e.data}). A sala continua; você volta na próxima faixa.`;
          room.raw({ type: "status", status: "cant-play" });
          recorder.mark(room.serverNow(), `yt-error-${e.data}`);
        },
        onAutoplayBlocked: () => {
          counters.autoplayBlocked++;
          $("notice").textContent = "O navegador bloqueou o início automático. Toque em Tocar no player.";
          recorder.mark(room.serverNow(), "autoplay-blocked");
        },
      },
    });
  };
  const tag = document.createElement("script");
  tag.src = "https://www.youtube.com/iframe_api";
  document.head.append(tag);
}

function tick(): void {
  if (!player || !ready) return;
  const s = room.state;
  const now = room.serverNow();
  const cur = s.current;
  if (!cur || cur.provider !== "youtube") {
    if (player.getPlayerState() === window.YT!.PlayerState.PLAYING) player.pauseVideo();
    $("pos").textContent = cur ? "A faixa atual é de outro provedor." : "";
    return;
  }
  const key = cur.source + s.startedAt;
  const expected = Math.min(expectedPosition(s, now), cur.duration);
  $("pos").textContent = `${fmt(expected)} / ${fmt(cur.duration)}`;
  if (loadedKey !== key) {
    loadedKey = key;
    failedKey = null;
    $("notice").textContent = "";
    room.raw({ type: "status", status: "listening" });
    if (s.paused) player.cueVideoById({ videoId: cur.source, startSeconds: expected / 1000 });
    else player.loadVideoById({ videoId: cur.source, startSeconds: expected / 1000 });
    return;
  }
  if (failedKey === key) return;
  const st = player.getPlayerState();
  const S = window.YT!.PlayerState;
  if (s.paused) {
    if (st === S.PLAYING) player.pauseVideo();
    return;
  }
  if (st === S.PAUSED || st === S.CUED) {
    player.seekTo(expected / 1000, true);
    player.playVideo();
    return;
  }
  if (st !== S.PLAYING) return; // carregando ou bufferizando: não mede
  const actual = player.getCurrentTime() * 1000;
  const useRate = $<HTMLInputElement>("rate").checked;
  const c = decideCorrection(actual, expected, undefined, useRate);
  if (c.kind === "seek") {
    counters.seeks++;
    player.seekTo(c.to / 1000, true);
  }
  if (useRate) {
    player.setPlaybackRate(c.rate);
    if (c.rate !== 1 && player.getPlaybackRate() === 1) counters.rateIgnored++;
  }
  recorder.add({ serverNow: now, trackId: cur.id, expected, actual, drift: actual - expected, action: c.kind, rate: c.rate });
  renderDrift(actual - expected);
}

let lastStats = 0;
function renderDrift(drift: number): void {
  const el = $("drift");
  el.textContent = `${drift >= 0 ? "+" : ""}${drift.toFixed(0)} ms`;
  el.className = "big " + (Math.abs(drift) <= 250 ? "ok" : "bad");
  if (performance.now() - lastStats < 1000) return;
  lastStats = performance.now();
  const recent = recorder.samples.slice(-300).map((x) => Math.abs(x.drift));
  $("stats").textContent = `Últimas ${recent.length} amostras: p50 ${percentile(recent, 50).toFixed(0)} ms · p95 ${percentile(recent, 95).toFixed(0)} ms`;
  $("counters").textContent = `Saltos: ${counters.seeks} · autoplay bloqueado: ${counters.autoplayBlocked} · embed recusado: ${counters.embedRefused} · velocidade ignorada: ${counters.rateIgnored}`;
}

// Duração do vídeo: sem a Data API, só o player sabe. Para não ter dois players na tela
// (regra do YouTube), usamos o próprio player quando a sala está vazia; senão vale o
// parâmetro opcional "&dur=segundos" no link, ou uma estimativa de 4 min (limitação do PoC).
async function addVideo(): Promise<void> {
  const id = parseVideoId($<HTMLInputElement>("vid").value);
  if (!id) {
    $("notice").textContent = "Não reconheci esse id ou link.";
    return;
  }
  let duration = Number(new URL($<HTMLInputElement>("vid").value, location.href).searchParams.get("dur") ?? 0) * 1000;
  let title = `YouTube ${id}`;
  if (!duration && player && ready && !room.state.current) {
    // Sala vazia: usamos o próprio player para descobrir a duração antes de enfileirar.
    player.cueVideoById({ videoId: id });
    for (let i = 0; i < 40 && !(player.getDuration() > 0); i++) await new Promise((r) => setTimeout(r, 100));
    duration = player.getDuration() * 1000;
    title = player.getVideoData().title || title;
    loadedKey = null;
  }
  if (!duration) duration = 4 * 60_000; // estimativa; o PoC registra isso como limitação
  room.send({ type: "enqueue", track: { id: `yt-${id}-${Date.now()}`, title, duration, provider: "youtube", source: id, addedBy: "" } });
  $<HTMLInputElement>("vid").value = "";
}

$("enter").onclick = () => {
  $("gate").hidden = true;
  $("room").hidden = false;
  $("metrics").hidden = false;
  loadApi();
  room.connect();
  setInterval(tick, 250);
};
$("play").onclick = () => room.send({ type: "play" });
$("pause").onclick = () => room.send({ type: "pause" });
$("skip").onclick = () => room.send({ type: "skip" });
$("add").onclick = () => void addVideo();
$("drop").onclick = () => {
  recorder.mark(room.serverNow(), "drop-start");
  room.simulateDrop(10_000);
};
$("csv").onclick = () => recorder.download(`vhub-youtube-${name}.csv`);
(window as unknown as { __room: RoomConnection; __yt: typeof counters }).__room = room;
(window as unknown as { __yt: typeof counters }).__yt = counters;
