// Faixas do Spotify na sala de música. Cada pessoa toca na PRÓPRIA conta Premium, pelo Web
// Playback SDK (um "aparelho" chamado vhub neste navegador). A sala só combina qual faixa e
// em que posição; nenhum áudio passa pelo vhub. Quem não tem conta conectada vê a capa e o nome.
import type { Playback } from "../shared/protocol.ts";
import { decideCorrection, DEFAULT_POLICY, type SyncPolicy } from "../shared/sync.ts";
import { accessToken, disconnect, isConnected, onAuthChange, spotifyApi, SpotifyApiError, spotifyClientId } from "./spotify-auth.ts";
import { loadSpotifySdk, statePosition, type SpotifyPlayer, type SpotifyState } from "./spotify-sdk.ts";

/**
 * Sem controle de velocidade: só salta. HIPÓTESE (não medido): a posição do SDK é menos precisa
 * que a do <audio>, e cada salto custa um pedido ao Spotify; por isso o limite é maior (400 ms)
 * e há uma pausa de 2 s entre saltos.
 */
const POLICY: SyncPolicy = { ...DEFAULT_POLICY, noRateSeekThreshold: 400 };
const SEEK_COOLDOWN = 2000;

export type SpotifySituation =
  /** Servidor sem SPOTIFY_CLIENT_ID. */
  | { kind: "off" }
  | { kind: "login" }
  | { kind: "loading" }
  | { kind: "playing" }
  /** Falhou só para esta pessoa (sem Premium, conta não cadastrada, navegador sem suporte...). */
  | { kind: "problem"; text: string };

export interface SpotifyPlayback {
  /** Chamado a cada 250 ms enquanto a faixa da sala é do Spotify. */
  tick(pb: Playback, expected: number, key: string): Promise<SpotifySituation>;
  /** Para de tocar (faixa acabou, mudou de provedor ou pause só para mim). */
  pause(): void;
  setVolume(v: number): void;
  /** Gesto da pessoa: libera o som no navegador (autoplay) e retoma. */
  unlock(): void;
  /** Gesto qualquer da pessoa na página: prepara o elemento de áudio do SDK, sem tocar. */
  activate(): void;
  /** Registro de desvio (ms) para medição. */
  onDrift?: (drift: number, action: string) => void;
}

export function createSpotifyPlayback(opts: { volume: number; onBlocked: () => void }): SpotifyPlayback {
  const api: SpotifyPlayback = {} as SpotifyPlayback;
  let player: SpotifyPlayer | null = null;
  let creating: Promise<void> | null = null;
  let deviceId: string | null = null;
  let problem: string | null = null;
  /** Falhas de conta ou navegador valem até reconectar; as de uma faixa somem na faixa seguinte. */
  let problemSticky = false;
  let problemKey: string | null = null;
  let volume = opts.volume;
  let startedKey: string | null = null;
  let lastCommand = 0;
  /** Quantas vezes o vhub retomou a conta nesta faixa (no máximo uma: não brigar com outro aparelho). */
  let retakes = 0;
  let busy = false;
  let playing = false;

  function reset(): void {
    player?.disconnect();
    player = null;
    creating = null;
    deviceId = null;
    problem = null;
    problemSticky = false;
    startedKey = null;
    playing = false;
  }
  onAuthChange(reset);

  function fail(text: string, sticky = true): void {
    problem = text;
    problemSticky = sticky;
    problemKey = startedKey;
    playing = false;
  }

  async function create(): Promise<void> {
    let Spotify;
    try {
      Spotify = await loadSpotifySdk();
    } catch {
      creating = null;
      return fail("Não deu para carregar o player do Spotify. Confira a conexão e recarregue a página.");
    }
    const p = new Spotify.Player({
      name: "vhub",
      volume: volume / 100,
      getOAuthToken: (cb) => {
        void accessToken().then((t) => (t ? cb(t) : fail("Sua sessão do Spotify expirou. Conecte de novo.")));
      },
    });
    p.addListener("ready", ({ device_id }) => {
      deviceId = device_id;
    });
    p.addListener("not_ready", () => {
      deviceId = null;
      startedKey = null;
    });
    p.addListener("account_error", () => fail("Tocar pelo vhub exige Spotify Premium. Sem Premium, você ainda vê a faixa e pode abri-la no Spotify."));
    p.addListener("authentication_error", () => {
      disconnect();
      fail("O Spotify recusou o login deste player. Conecte de novo.");
    });
    p.addListener("initialization_error", () => fail("Este navegador não consegue tocar o Spotify (falta suporte a mídia protegida)."));
    p.addListener("playback_error", () => fail("O Spotify não conseguiu tocar esta faixa para você.", false));
    p.addListener("autoplay_failed", () => opts.onBlocked());
    player = p;
    if (!(await p.connect())) fail("O player do Spotify não conectou. Recarregue a página e tente de novo.");
  }

  async function play(pb: Playback, expected: number): Promise<void> {
    lastCommand = Date.now();
    await spotifyApi(`/me/player/play?device_id=${encodeURIComponent(deviceId!)}`, {
      method: "PUT",
      body: JSON.stringify({ uris: [`spotify:track:${pb.track.source}`], position_ms: Math.max(0, Math.round(expected)) }),
    });
    playing = true;
  }

  function sameTrack(s: SpotifyState, id: string): boolean {
    const t = s.track_window.current_track;
    // O Spotify pode trocar por uma versão equivalente do mesmo lançamento ("relinking").
    return t.id === id || t.linked_from?.id === id;
  }

  async function sync(pb: Playback, expected: number, key: string): Promise<void> {
    if (!player || !deviceId) return;
    if (startedKey !== key) {
      startedKey = key;
      retakes = 0;
      await play(pb, expected);
      return;
    }
    if (Date.now() - lastCommand < SEEK_COOLDOWN) return;
    const s = await player.getCurrentState();
    if (!s || !sameTrack(s, pb.track.source)) {
      if (expected >= pb.track.duration - 2000) return; // fim da faixa: o Spotify já emendou outra
      // Uma vez por faixa, volta para a da sala (ex.: o Spotify trocou de música sozinho).
      // Depois disso, a pessoa provavelmente foi ouvir em outro aparelho: não insiste.
      if (retakes++ < 1) await play(pb, expected);
      else fail("Sua conta do Spotify está tocando em outro aparelho. Na próxima faixa o vhub tenta de novo.", false);
      return;
    }
    if (s.paused) {
      lastCommand = Date.now();
      await player.seek(Math.round(expected));
      await player.resume();
      api.onDrift?.(0, "resume");
      return;
    }
    const actual = statePosition(s);
    const c = decideCorrection(actual, expected, POLICY, false);
    if (c.kind === "seek") {
      lastCommand = Date.now();
      await player.seek(Math.round(c.to));
    }
    api.onDrift?.(actual - expected, c.kind);
  }

  return Object.assign(api, {
    async tick(pb: Playback, expected: number, key: string): Promise<SpotifySituation> {
      const clientId = await spotifyClientId();
      if (!clientId) return { kind: "off" };
      if (!isConnected(clientId)) return { kind: "login" };
      if (problem && !problemSticky && problemKey !== key) problem = null;
      if (problem) return { kind: "problem", text: problem };
      if (!player) {
        creating ??= create();
        return { kind: "loading" };
      }
      if (!deviceId) return { kind: "loading" };
      if (!busy) {
        busy = true;
        try {
          await sync(pb, expected, key);
        } catch (err) {
          const sticky = err instanceof SpotifyApiError && (err.status === 401 || err.status === 403);
          fail(err instanceof SpotifyApiError ? err.message : "O Spotify não respondeu. Tente de novo em instantes.", sticky);
        } finally {
          busy = false;
        }
      }
      if (problem) return { kind: "problem", text: problem };
      return playing ? { kind: "playing" } : { kind: "loading" };
    },
    pause() {
      startedKey = null;
      if (player && playing) void player.pause().catch(() => undefined);
      playing = false;
    },
    setVolume(v: number) {
      volume = v;
      void player?.setVolume(v / 100).catch(() => undefined);
    },
    activate() {
      void player?.activateElement().catch(() => undefined);
    },
    unlock() {
      void player?.activateElement().then(() => player?.resume()).catch(() => undefined);
    },
  });
}
