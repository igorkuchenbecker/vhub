// Telão da sala de live. O servidor só diz qual canal está no telão; cada pessoa vê o ao vivo
// no player oficial, com a latência do próprio player (Twitch e YouTube não expõem a posição
// de uma transmissão ao vivo, então não há sincronia de posição). Kick fica de fora até a
// resposta da Kick sobre os termos (ADR 0006).
import type { LiveProvider } from "../shared/protocol.ts";
import type { RoomConnection } from "./connection.ts";
import { embedUrl, parseLiveInput } from "./live.ts";
import { addRoomHooks } from "./room-view.ts";

const $ = <T extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as T;

export function startLivePlayer(conn: RoomConnection): void {
  let shown: string | null = null;

  function render(): void {
    const live = conn.room?.live ?? null;
    const key = live ? `${live.provider}:${live.channel}` : null;
    $("live-tools").hidden = !conn.isMod();
    $("live-clear").hidden = !live;
    $("screen").classList.toggle("twitch", live?.provider === "twitch");
    if (key === shown) return;
    shown = key;
    document.getElementById("live-frame")?.remove();
    $("screen-idle").hidden = Boolean(live);
    if (!live) {
      $("player-note").textContent = conn.isMod() ? "Escolha uma live para o telão." : "Esperando a moderação escolher uma live.";
      return;
    }
    $("player-note").textContent = "Cada pessoa vê a live com o atraso do próprio player.";
    const frame = document.createElement("iframe");
    frame.id = "live-frame";
    frame.src = embedUrl(live, location.hostname);
    frame.title = live.provider === "twitch" ? `Live da Twitch: ${live.channel}` : "Live do YouTube";
    frame.allow = "autoplay; fullscreen; encrypted-media; picture-in-picture";
    frame.allowFullscreen = true;
    frame.referrerPolicy = "strict-origin-when-cross-origin";
    $("screen").append(frame);
  }

  $<HTMLFormElement>("live-form").onsubmit = (ev) => {
    ev.preventDefault();
    const provider = $<HTMLSelectElement>("live-provider").value as LiveProvider;
    const input = $<HTMLInputElement>("live-input");
    const channel = parseLiveInput(provider, input.value);
    if (!channel) {
      $("player-note").textContent = provider === "twitch" ? "Não reconheci esse canal da Twitch." : "Não reconheci esse link do YouTube.";
      return;
    }
    conn.act({ type: "set-live", provider, channel });
    input.value = "";
  };
  $("live-clear").onclick = () => conn.act({ type: "clear-live" });

  addRoomHooks({ onRoomChange: render });
  render();
}
