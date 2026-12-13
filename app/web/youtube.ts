// Carrega a IFrame Player API oficial do YouTube (sem Data API, sem chave).
// Tipos mínimos do que usamos.

export interface YTPlayer {
  loadVideoById(opts: { videoId: string; startSeconds?: number }): void;
  playVideo(): void;
  pauseVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  getCurrentTime(): number;
  getDuration(): number;
  /** -1 não iniciado, 0 fim, 1 tocando, 2 pausado, 3 carregando, 5 carregado. */
  getPlayerState(): number;
  setVolume(volume: number): void;
  getVideoData(): { video_id: string; title: string } | undefined;
}

interface YTNamespace {
  Player: new (el: string, opts: unknown) => YTPlayer;
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let loading: Promise<YTNamespace> | null = null;

export function loadYouTube(): Promise<YTNamespace> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  loading ??= new Promise((resolve, reject) => {
    window.onYouTubeIframeAPIReady = () => resolve(window.YT!);
    const tag = document.createElement("script");
    tag.src = "https://www.youtube.com/iframe_api";
    tag.onerror = () => {
      loading = null;
      reject(new Error("falha ao carregar a API do YouTube"));
    };
    document.head.append(tag);
  });
  return loading;
}

/** Aceita id de 11 caracteres ou links youtube.com/watch?v=, youtu.be/, /shorts/, /live/. */
export function parseVideoId(input: string): string | null {
  const s = input.trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  try {
    const u = new URL(s);
    const host = u.hostname.replace(/^www\.|^m\./, "");
    if (host === "youtu.be") return /^[\w-]{11}$/.test(u.pathname.slice(1, 12)) ? u.pathname.slice(1, 12) : null;
    if (host === "youtube.com" || host === "music.youtube.com") {
      const v = u.searchParams.get("v");
      if (v && /^[\w-]{11}$/.test(v)) return v;
      const m = /^\/(?:shorts|live|embed)\/([\w-]{11})/.exec(u.pathname);
      if (m) return m[1]!;
    }
  } catch {
    /* não é URL */
  }
  return null;
}
