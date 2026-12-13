// Funções puras das salas de live (sem DOM), testadas em test/playback.test.ts.
import type { LiveChannel, LiveProvider } from "../shared/protocol.ts";
import { validLiveChannel } from "../shared/validate.ts";
import { parseVideoId } from "./youtube.ts";

/** Aceita login da Twitch ou links twitch.tv/LOGIN. */
export function parseTwitchChannel(input: string): string | null {
  const s = input.trim();
  let candidate = s;
  try {
    const u = new URL(s);
    const host = u.hostname.replace(/^www\.|^m\./, "");
    if (host !== "twitch.tv") return null;
    candidate = u.pathname.split("/").filter(Boolean)[0] ?? "";
  } catch {
    /* não é URL: trata como login */
  }
  return validLiveChannel("twitch", candidate)?.channel ?? null;
}

/** Interpreta o que a moderação digitou: link da Twitch ou do YouTube, ou login/id cru. */
export function parseLiveInput(provider: LiveProvider, input: string): string | null {
  return provider === "twitch" ? parseTwitchChannel(input) : parseVideoId(input);
}

/** URL do player oficial. A Twitch exige `parent` com o domínio da página. */
export function embedUrl(live: LiveChannel, host: string): string {
  if (live.provider === "twitch") {
    const u = new URL("https://player.twitch.tv/");
    u.searchParams.set("channel", live.channel);
    u.searchParams.set("parent", host);
    u.searchParams.set("autoplay", "true");
    return u.toString();
  }
  const u = new URL(`https://www.youtube-nocookie.com/embed/${encodeURIComponent(live.channel)}`);
  u.searchParams.set("autoplay", "1");
  u.searchParams.set("playsinline", "1");
  u.searchParams.set("rel", "0");
  return u.toString();
}
