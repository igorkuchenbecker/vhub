// Carrega o Web Playback SDK oficial (https://sdk.scdn.co/spotify-player.js) e cria um player
// "vhub" na conta Premium desta pessoa. Tipos mínimos do que usamos.

export interface SpotifyState {
  paused: boolean;
  /** Posição (ms) no instante `timestamp`. */
  position: number;
  duration: number;
  timestamp: number;
  track_window: { current_track: { id: string | null; uri: string; name: string; linked_from?: { id: string | null } } };
}

export interface SpotifyPlayer {
  connect(): Promise<boolean>;
  disconnect(): void;
  addListener(event: "ready" | "not_ready", cb: (e: { device_id: string }) => void): boolean;
  addListener(event: "player_state_changed", cb: (s: SpotifyState | null) => void): boolean;
  addListener(
    event: "autoplay_failed" | "initialization_error" | "authentication_error" | "account_error" | "playback_error",
    cb: (e: { message: string }) => void,
  ): boolean;
  getCurrentState(): Promise<SpotifyState | null>;
  setVolume(v: number): Promise<void>;
  pause(): Promise<void>;
  resume(): Promise<void>;
  seek(ms: number): Promise<void>;
  activateElement(): Promise<void>;
}

interface SpotifyNamespace {
  Player: new (opts: { name: string; getOAuthToken: (cb: (token: string) => void) => void; volume?: number }) => SpotifyPlayer;
}

declare global {
  interface Window {
    Spotify?: SpotifyNamespace;
    onSpotifyWebPlaybackSDKReady?: () => void;
  }
}

let loading: Promise<SpotifyNamespace> | null = null;

export function loadSpotifySdk(): Promise<SpotifyNamespace> {
  if (window.Spotify?.Player) return Promise.resolve(window.Spotify);
  loading ??= new Promise((resolve, reject) => {
    window.onSpotifyWebPlaybackSDKReady = () => resolve(window.Spotify!);
    const tag = document.createElement("script");
    tag.src = "https://sdk.scdn.co/spotify-player.js";
    tag.onerror = () => {
      loading = null;
      reject(new Error("falha ao carregar o player do Spotify"));
    };
    document.head.append(tag);
  });
  return loading;
}

/** Posição atual estimada (ms) a partir do último estado do SDK. */
export function statePosition(s: SpotifyState, now = Date.now()): number {
  return s.paused ? s.position : s.position + Math.max(0, now - s.timestamp);
}
