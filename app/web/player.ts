// Reprodução sincronizada na sala de música. Cada pessoa toca no próprio navegador:
// faixas locais num <audio>, vídeos no player oficial do YouTube dentro do telão
// (visível, sem nada por cima, sem tocar em segundo plano). O servidor só diz o que
// toca e quando começou; aqui corrigimos o desvio (velocidade no <audio>, salto no YouTube).
import { expectedPosition } from "../shared/playback.ts";
import type { Playback } from "../shared/protocol.ts";
import { decideCorrection } from "../shared/sync.ts";
import type { RoomConnection } from "./connection.ts";
import { setIconLabel } from "./icons.ts";
import { addRoomHooks } from "./room-view.ts";
import { loadYouTube, type YTPlayer } from "./youtube.ts";

const $ = <T extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as T;

/** Amostras de desvio (ms) das últimas faixas, para medição e depuração. */
export const driftLog: { t: number; provider: string; drift: number; action: string }[] = [];

export function startMusicPlayer(conn: RoomConnection): void {
  const audio = new Audio();
  audio.preload = "auto";
  let yt: YTPlayer | null = null;
  let ytReady = false;
  let loadedKey: string | null = null;
  let failedKey: string | null = null;
  let blocked = false;
  /** Pause só desta pessoa: a sala continua; ao voltar, retoma no ponto da sala. */
  let selfPaused = false;
  /** Pausas feitas pelo próprio vhub (não contam como pause da pessoa). */
  let ourPauseUntil = 0;
  const pauseBtn = $<HTMLButtonElement>("self-pause");

  function setSelfPaused(p: boolean): void {
    selfPaused = p;
    pauseBtn.setAttribute("aria-pressed", String(p));
    setIconLabel(pauseBtn, p ? "play" : "pause", p ? "Voltar para a sala" : "Pausar só para mim");
    pauseBtn.classList.toggle("sound", p);
    if (p) {
      ourPauseUntil = Date.now() + 500;
      if (!audio.paused) audio.pause();
      if (yt && ytReady && yt.getPlayerState() === 1) yt.pauseVideo();
      note("Pausado só para você. A sala continua tocando.");
    } else {
      note("");
      tick();
    }
  }
  pauseBtn.onclick = () => setSelfPaused(!selfPaused);
  let volume = Number(localStorage.getItem("vhub.volume") ?? 80);

  const soundBtn = $<HTMLButtonElement>("sound");
  const volumeInput = $<HTMLInputElement>("volume");
  volumeInput.value = String(volume);
  soundBtn.hidden = true;

  function setBlocked(b: boolean): void {
    blocked = b;
    soundBtn.hidden = !b;
  }

  soundBtn.onclick = () => {
    // Gesto da pessoa: libera o áudio no navegador e retoma.
    setBlocked(false);
    loadedKey = null;
    void audio.play().catch(() => undefined);
    yt?.playVideo();
  };
  volumeInput.oninput = () => {
    volume = Number(volumeInput.value);
    localStorage.setItem("vhub.volume", String(volume));
    audio.volume = volume / 100;
    yt?.setVolume(volume);
  };
  audio.volume = volume / 100;

  function status(s: "listening" | "cant-play"): void {
    if (conn.me()?.status !== s && conn.me()?.status !== "away") conn.act({ type: "status", status: s });
  }

  function showScreen(mode: "idle" | "youtube"): void {
    $("screen-idle").hidden = mode !== "idle";
    const holder = document.getElementById("yt-holder");
    if (holder) holder.hidden = mode !== "youtube";
  }

  let ytPromise: Promise<YTPlayer | null> | null = null;
  function ensureYouTube(): Promise<YTPlayer | null> {
    ytPromise ??= createYouTube();
    return ytPromise;
  }

  async function createYouTube(): Promise<YTPlayer | null> {
    const holder = document.createElement("div");
    holder.id = "yt-holder";
    holder.className = "yt-holder";
    const target = document.createElement("div");
    target.id = "yt-player";
    holder.append(target);
    $("screen").append(holder);
    try {
      const YT = await loadYouTube();
      yt = new YT.Player("yt-player", {
        width: "100%",
        height: "100%",
        playerVars: { playsinline: 1, rel: 0, origin: location.origin },
        events: {
          onReady: () => {
            ytReady = true;
            yt?.setVolume(volume);
          },
          onError: (e: { data: number }) => {
            // 101/150: o dono do vídeo não permite embed. Falha individual: a sala segue.
            failedKey = loadedKey;
            note(e.data === 101 || e.data === 150 ? "O dono deste vídeo não permite tocar fora do YouTube." : `Este vídeo não toca aqui (erro ${e.data}).`);
            status("cant-play");
          },
          onAutoplayBlocked: () => setBlocked(true),
          onStateChange: (e: { data: number }) => {
            // Clique no vídeo para pausar = pause só desta pessoa (antes, a sincronia desfazia).
            if (e.data === 2 && Date.now() > ourPauseUntil && conn.room?.playback?.track.provider === "youtube" && !selfPaused) setSelfPaused(true);
            if (e.data === 1 && selfPaused) setSelfPaused(false);
          },
        },
      });
      return yt;
    } catch {
      // Falha só desta pessoa: marca a faixa e tenta de novo na próxima faixa de vídeo.
      holder.remove();
      ytPromise = null;
      failedKey = loadedKey;
      note("Não foi possível carregar o player do YouTube.");
      status("cant-play");
      return null;
    }
  }

  function note(text: string): void {
    $("player-note").textContent = text;
  }

  function stopAll(): void {
    ourPauseUntil = Date.now() + 500;
    if (!audio.paused) audio.pause();
    if (yt && ytReady && yt.getPlayerState() === 1) yt.pauseVideo();
  }

  function tick(): void {
    const pb = conn.room?.playback ?? null;
    pauseBtn.hidden = !pb;
    if (!pb) {
      stopAll();
      showScreen("idle");
      loadedKey = null;
      note("");
      return;
    }
    const key = `${pb.track.id}@${pb.startedAt}`;
    const expected = expectedPosition(pb, conn.serverNow());
    if (key !== loadedKey) {
      loadedKey = key;
      failedKey = null;
      if (selfPaused) setSelfPaused(false); // faixa nova: volta a tocar com a sala
      note("");
      status("listening");
    }
    if (failedKey === key) return;
    if (selfPaused) return;
    if (pb.track.provider === "local") {
      if (yt && ytReady && yt.getPlayerState() === 1) {
        ourPauseUntil = Date.now() + 500;
        yt.pauseVideo();
      }
      showScreen("idle");
      tickLocal(pb, expected);
    } else {
      if (!audio.paused) audio.pause();
      showScreen("youtube");
      void tickYouTube(pb, expected);
    }
  }

  function tickLocal(pb: Playback, expected: number): void {
    const src = `/audio/${pb.track.source}.wav`;
    if (audio.getAttribute("src") !== src) {
      audio.src = src;
      audio.currentTime = expected / 1000;
    }
    if (blocked) return;
    if (audio.paused) {
      audio.currentTime = expected / 1000;
      audio.play().catch(() => setBlocked(true));
      return;
    }
    if (audio.readyState < 3 || audio.seeking) return;
    const actual = audio.currentTime * 1000;
    const c = decideCorrection(actual, expected);
    if (c.kind === "seek") audio.currentTime = c.to / 1000;
    audio.playbackRate = c.rate;
    log("local", actual - expected, c.kind);
  }

  let ytLoadedKey: string | null = null;
  let metaSent: string | null = null;
  async function tickYouTube(pb: Playback, expected: number): Promise<void> {
    const p = await ensureYouTube();
    if (!p || !ytReady) return;
    const key = `${pb.track.id}@${pb.startedAt}`;
    if (ytLoadedKey !== key) {
      ytLoadedKey = key;
      p.loadVideoById({ videoId: pb.track.source, startSeconds: expected / 1000 });
      return;
    }
    const st = p.getPlayerState();
    // Duração e título reais: só o DJ informa, uma vez, lendo do player oficial.
    if (pb.djId === conn.memberId && !pb.track.durationKnown && metaSent !== key && p.getDuration() > 0) {
      metaSent = key;
      conn.act({ type: "report-meta", trackId: pb.track.id, duration: p.getDuration() * 1000, title: p.getVideoData()?.title });
    }
    if (blocked) return;
    if (st === 2 || st === 5 || st === -1) {
      // pausado, carregado ou não iniciado: volta para o ponto da sala
      p.seekTo(expected / 1000, true);
      p.playVideo();
      return;
    }
    if (st !== 1) return; // carregando ou bufferizando: não mede
    const actual = p.getCurrentTime() * 1000;
    const c = decideCorrection(actual, expected, undefined, false);
    if (c.kind === "seek") p.seekTo(c.to / 1000, true);
    log("youtube", actual - expected, c.kind);
  }

  function log(provider: string, drift: number, action: string): void {
    driftLog.push({ t: conn.serverNow(), provider, drift, action });
    if (driftLog.length > 5000) driftLog.splice(0, 1000);
  }

  // A aba escondida não toca vídeo (regra do YouTube); o áudio local segue o navegador.
  setInterval(tick, 250);
  addRoomHooks({ onRoomChange: tick });
  (window as unknown as Record<string, unknown>).__drift = driftLog;
}
