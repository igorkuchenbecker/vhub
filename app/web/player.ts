// Reprodução sincronizada na sala de música. Cada pessoa toca no próprio navegador:
// faixas locais num <audio>, vídeos no player oficial do YouTube dentro do telão
// (visível, sem nada por cima, sem tocar em segundo plano) e faixas do Spotify no Web
// Playback SDK, na conta Premium de cada pessoa. O servidor só diz o que toca e quando
// começou; aqui corrigimos o desvio (velocidade no <audio>, salto no YouTube e no Spotify).
import { expectedPosition } from "../shared/playback.ts";
import type { Playback } from "../shared/protocol.ts";
import { spotifyTrackUrl } from "../shared/spotify.ts";
import { decideCorrection } from "../shared/sync.ts";
import type { RoomConnection } from "./connection.ts";
import { setIconLabel } from "./icons.ts";
import { addRoomHooks } from "./room-view.ts";
import { connect as connectSpotify, localhostProblem, spotifyClientId } from "./spotify-auth.ts";
import { createSpotifyPlayback, type SpotifySituation } from "./spotify-player.ts";
import { loadYouTube, type YTPlayer } from "./youtube.ts";

const $ = <T extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as T;

/**
 * Quem informa a duração real de um vídeo: o DJ; num pedido da sala, quem pediu; se quem pediu
 * caiu ou saiu, a primeira pessoa ouvindo (pelo id), para só uma mandar.
 */
export function metaReporter(conn: Pick<RoomConnection, "members">, pb: Playback): string | null {
  if (!pb.request) return pb.djId;
  const by = conn.members.get(pb.request.by);
  if (by && by.status !== "away") return by.id;
  const listening = [...conn.members.values()].filter((m) => m.status !== "away").map((m) => m.id).sort();
  return listening[0] ?? null;
}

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
  let roomPaused = false;
  let lastTrackId: string | null = null;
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
      spotify.pause();
      note("Pausado só para você. A sala continua tocando.");
    } else {
      note("");
      tick();
    }
  }
  pauseBtn.onclick = () => setSelfPaused(!selfPaused);
  let volume = Number(localStorage.getItem("vhub.volume") ?? 80);

  const spotify = createSpotifyPlayback({ volume, onBlocked: () => setBlocked(true) });
  spotify.onDrift = (drift, action) => log("spotify", drift, action);
  // O SDK precisa de um gesto da pessoa para poder tocar som depois (autoplay dos navegadores).
  addEventListener("pointerdown", () => spotify.activate(), { once: true, capture: true });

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
    spotify.unlock();
  };
  volumeInput.oninput = () => {
    volume = Number(volumeInput.value);
    localStorage.setItem("vhub.volume", String(volume));
    audio.volume = volume / 100;
    yt?.setVolume(volume);
    spotify.setVolume(volume);
  };
  audio.volume = volume / 100;

  function status(s: "listening" | "cant-play"): void {
    if (conn.me()?.status !== s && conn.me()?.status !== "away") conn.act({ type: "status", status: s });
  }

  function showScreen(mode: "idle" | "youtube" | "spotify"): void {
    $("screen-idle").hidden = mode !== "idle";
    const holder = document.getElementById("yt-holder");
    if (holder) holder.hidden = mode !== "youtube";
    $("sp-card").hidden = mode !== "spotify";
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
            if (e.data === 2 && Date.now() > ourPauseUntil && conn.room?.playback?.track.provider === "youtube" && !conn.room.playback.paused && !selfPaused) setSelfPaused(true);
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
    spotify.pause();
  }

  function tick(): void {
    const pb = conn.room?.playback ?? null;
    pauseBtn.hidden = !pb;
    if (!pb) {
      roomPaused = false;
      lastTrackId = null;
      stopAll();
      showScreen("idle");
      loadedKey = null;
      note("");
      return;
    }
    const key = `${pb.track.id}@${pb.startedAt}`;
    const expected = expectedPosition(pb, conn.serverNow());
    if (pb.paused) {
      roomPaused = true;
      lastTrackId = pb.track.id;
      stopAll();
      if (pb.track.provider === "spotify") {
        renderSpotifyCard(pb);
        showScreen("spotify");
      } else if (pb.track.provider === "youtube") {
        showScreen("youtube");
      } else {
        showScreen("idle");
        if (audio.getAttribute("src") === `/audio/${pb.track.source}.wav` && audio.readyState >= 1) {
          audio.currentTime = expected / 1000;
        }
      }
      note(selfPaused ? "Sala pausada pelo dono (e pausado só para você)." : "Sala pausada pelo dono.");
      return;
    }
    if (roomPaused) {
      roomPaused = false;
      if (pb.track.id === lastTrackId) {
        if (loadedKey?.startsWith(`${pb.track.id}@`)) loadedKey = key;
        if (ytLoadedKey?.startsWith(`${pb.track.id}@`)) ytLoadedKey = key;
        if (!selfPaused) note("");
      }
    }
    lastTrackId = pb.track.id;
    if (key !== loadedKey) {
      loadedKey = key;
      failedKey = null;
      shown = "";
      if (selfPaused) setSelfPaused(false); // faixa nova: volta a tocar com a sala
      note("");
      status("listening");
    }
    if (pb.track.provider === "spotify") renderSpotifyCard(pb);
    if (failedKey === key) return;
    if (selfPaused) return;
    if (pb.track.provider !== "spotify") spotify.pause();
    if (pb.track.provider === "spotify") {
      if (!audio.paused) audio.pause();
      if (yt && ytReady && yt.getPlayerState() === 1) {
        ourPauseUntil = Date.now() + 500;
        yt.pauseVideo();
      }
      showScreen("spotify");
      void spotify.tick(pb, expected, key).then((s) => spotifyStatus(s, key));
    } else if (pb.track.provider === "local") {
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
    // Duração e título reais: só uma pessoa informa (ver metaReporter), uma vez, lendo do player oficial.
    if (metaReporter(conn, pb) === conn.memberId && !pb.track.durationKnown && metaSent !== key && p.getDuration() > 0) {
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

  // ---------- Spotify: capa e nome no telão, sempre (a política do Spotify exige) ----------
  const card = $("sp-card");
  const cardImg = $<HTMLImageElement>("sp-cover");
  const cardLink = $<HTMLAnchorElement>("sp-open");
  const cardStatus = $("sp-status");
  const cardConnect = $<HTMLButtonElement>("sp-connect");
  let cardKey = "";
  cardImg.onerror = () => {
    cardImg.hidden = true;
  };
  let shown: SpotifySituation["kind"] | "" = "";

  function renderSpotifyCard(pb: Playback): void {
    const key = pb.track.id + pb.track.source;
    if (cardKey === key) return;
    cardKey = key;
    $("sp-title").textContent = pb.track.title;
    $("sp-artist").textContent = pb.track.artist ?? "";
    cardImg.hidden = !pb.track.image;
    if (pb.track.image) cardImg.src = pb.track.image;
    else cardImg.removeAttribute("src");
    cardLink.href = spotifyTrackUrl(pb.track.source);
  }

  cardConnect.onclick = async () => {
    const id = await spotifyClientId();
    if (id) void connectSpotify(id);
  };

  function spotifyStatus(s: SpotifySituation, key: string): void {
    if (loadedKey !== key || conn.room?.playback?.track.provider !== "spotify") return;
    const lh = localhostProblem();
    const text: Record<SpotifySituation["kind"], string> = {
      off: "O Spotify não está ligado neste servidor. Você vê a faixa, mas ela não toca aqui.",
      login: lh ?? "Esta faixa toca pelo Spotify, na conta de cada pessoa. Conecte uma conta Premium para ouvir junto.",
      loading: "Preparando o Spotify…",
      playing: "Tocando na sua conta do Spotify.",
      problem: s.kind === "problem" ? s.text : "",
    };
    cardStatus.textContent = text[s.kind];
    cardConnect.hidden = s.kind !== "login" || Boolean(lh);
    card.classList.toggle("ok", s.kind === "playing");
    if (s.kind === shown) return;
    shown = s.kind;
    status(s.kind === "playing" || s.kind === "loading" ? "listening" : "cant-play");
    const notes: Record<SpotifySituation["kind"], string> = {
      off: "",
      login: "Sem uma conta Spotify Premium conectada você não ouve esta faixa. Abra no Spotify ou peça para o DJ usar YouTube.",
      loading: "",
      playing: "",
      problem: "O Spotify falhou só para você; a sala continua. Abra a faixa no Spotify ou peça para o DJ usar YouTube.",
    };
    note(notes[s.kind]);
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
