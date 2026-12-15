import type { Action, ServerMessage, TrackInput, VideoSearchResult } from "../shared/protocol.ts";
import { MAX_PLAYLIST, MAX_REQUESTS_PER_MEMBER } from "../shared/validate.ts";
import type { RoomConnection } from "./connection.ts";
import { store } from "./store.ts";
import { button, formatDuration, REJECT_PT } from "./ui.ts";
import { parseVideoId } from "./youtube.ts";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

export function mountTrackQueue(conn: RoomConnection): (message: ServerMessage) => void {
  const list = $("my-list");
  const status = $("queue-status");
  const link = $<HTMLInputElement>("yt-input");
  const searchInput = $<HTMLInputElement>("yt-query");
  const searchStatus = $("yt-search-status");
  const results = $("yt-results");
  const catalog = $<HTMLSelectElement>("catalog");
  let search: AbortController | undefined;
  let lastAction: string | undefined;

  function act(action: Action): boolean {
    if (!conn.connected) {
      status.textContent = "Reconectando à sala. Tente novamente em instantes.";
      return false;
    }
    if (action.type === "append-track" && conn.playlist.length >= MAX_PLAYLIST) {
      status.textContent = `Sua lista está cheia. Remova uma faixa antes de adicionar outra (${MAX_PLAYLIST} faixas).`;
      return false;
    }
    status.textContent = "";
    lastAction = conn.act(action);
    return true;
  }

  function append(track: TrackInput): boolean {
    return act({ type: "append-track", track });
  }

  /** Pede a faixa para a sala (fila colaborativa); não mexe na sua lista. */
  function request(track: TrackInput): boolean {
    const mine = conn.room?.requests.filter((r) => r.by === conn.memberId).length ?? 0;
    if (mine >= MAX_REQUESTS_PER_MEMBER) {
      status.textContent = `Você já tem ${MAX_REQUESTS_PER_MEMBER} pedidos esperando. Espere um tocar para pedir outro.`;
      return false;
    }
    if (!act({ type: "request-track", track })) return false;
    status.textContent = `Pedido enviado: ${track.title ?? "vídeo"}. Vote nos pedidos na lista acima.`;
    return true;
  }

  function render(): void {
    const focused = list.contains(document.activeElement) ? document.activeElement as HTMLButtonElement : null;
    let nextFocus: HTMLButtonElement | undefined;
    $("track-count").textContent = conn.playlist.length ? `· ${conn.playlist.length}` : "";
    $("queue-empty").hidden = conn.playlist.length > 0;
    list.replaceChildren(...conn.playlist.map((track, index) => {
      const item = document.createElement("li");
      const title = document.createElement("span");
      title.textContent = track.title;
      const meta = document.createElement("span");
      meta.className = "muted small";
      const duration = track.durationKnown ? formatDuration(track.duration) : "duração ao tocar";
      const from = track.provider === "youtube" ? "YouTube · " : track.provider === "spotify" ? `Spotify · ${track.artist ? `${track.artist} · ` : ""}` : "";
      meta.textContent = `${index === 0 ? "Na sua próxima vez · " : ""}${from}${duration}`;
      const actions = document.createElement("div");
      actions.className = "row";
      const remove = button("Remover", () => act({ type: "remove-track", trackId: track.id }), `Remover ${track.title}`);
      remove.dataset.trackId = track.id;
      if (index > 0) {
        const prioritize = button("Pôr no topo", () => act({ type: "prioritize-track", trackId: track.id }), `Pôr ${track.title} no topo da lista`);
        prioritize.dataset.trackId = track.id;
        actions.append(prioritize);
        if (focused?.dataset.trackId === track.id && focused.textContent === prioritize.textContent) nextFocus = prioritize;
      }
      actions.append(button("Pedir à sala", () => request({ provider: track.provider, source: track.source, title: track.title, ...(track.durationKnown ? { duration: track.duration } : {}), ...(track.artist ? { artist: track.artist } : {}), ...(track.image ? { image: track.image } : {}) }), `Pedir ${track.title} para a sala`));
      actions.append(remove);
      if (focused?.dataset.trackId === track.id) nextFocus ??= remove;
      item.append(title, meta, actions);
      return item;
    }));
    if (focused) (nextFocus ?? searchInput).focus({ preventScroll: true });
  }

  $<HTMLFormElement>("yt-form").onsubmit = (event) => {
    event.preventDefault();
    const id = parseVideoId(link.value);
    if (!id) {
      status.textContent = "Informe um link ou ID de vídeo válido do YouTube.";
      return;
    }
    if (append({ provider: "youtube", source: id })) link.value = "";
  };

  $<HTMLFormElement>("yt-search-form").onsubmit = async (event) => {
    event.preventDefault();
    const query = searchInput.value.trim();
    if (query.length < 2) {
      searchStatus.textContent = "Digite pelo menos dois caracteres.";
      return;
    }
    search?.abort();
    search = new AbortController();
    const { signal } = search;
    results.replaceChildren();
    searchStatus.textContent = "Buscando vídeos…";
    try {
      const seat = store.resume(conn.roomId);
      const params = new URLSearchParams({ q: query, room: conn.roomId, member: seat?.memberId ?? "", key: seat?.key ?? "" });
      const response = await fetch(`/api/youtube/search?${params}`, { signal });
      const data = await response.json() as { results?: VideoSearchResult[]; error?: string };
      if (signal.aborted) return;
      if (!response.ok && data.error) {
        searchStatus.textContent = data.error;
        return;
      }
      if (!response.ok || !data.results) throw new Error("Busca indisponível");
      const videos = data.results;
      searchStatus.textContent = videos.length ? "" : "Nenhum vídeo encontrado. Tente outro título ou artista.";
      results.replaceChildren(...videos.map((video) => {
        const item = document.createElement("li");
        const title = document.createElement("span");
        title.textContent = video.title;
        const channel = document.createElement("span");
        channel.className = "muted small";
        channel.textContent = video.channel;
        const actions = document.createElement("div");
        actions.className = "row";
        const ask = button("Pedir à sala", () => request({ provider: "youtube", source: video.id, title: video.title }), `Pedir ${video.title} para a sala`);
        ask.className = "primary";
        actions.append(ask, button("Pôr na minha lista", () => append({ provider: "youtube", source: video.id, title: video.title }), `Pôr ${video.title} na sua lista de DJ`));
        item.append(title, channel, actions);
        return item;
      }));
    } catch {
      if (signal.aborted) return;
      searchStatus.textContent = "Não foi possível buscar vídeos. Tente novamente ou adicione por link.";
    }
  };

  $<HTMLButtonElement>("add-track").onclick = () => {
    if (catalog.value) append({ provider: "local", source: catalog.value });
  };
  $<HTMLButtonElement>("request-local").onclick = () => {
    if (catalog.value) request({ provider: "local", source: catalog.value, title: catalog.selectedOptions[0]?.text });
  };
  void fetch("/api/catalog")
    .then(async (response) => {
      if (!response.ok) throw new Error("Catálogo indisponível");
      const tracks = await response.json() as { id: string; title: string; duration: number }[];
      catalog.replaceChildren(...tracks.map((track) => new Option(`${track.title} (${formatDuration(track.duration)})`, track.id)));
    })
    .catch(() => { status.textContent = "Não deu para carregar o catálogo de faixas."; });

  return (message) => {
    if (message.type === "playlist" || message.type === "welcome") render();
    if (message.type === "rejected" && message.actionId === lastAction) status.textContent = REJECT_PT[message.reason];
  };
}
