// Entrada do cliente: início (criar sala), escolha de personagem e sala. Rotas: "/" e "/r/CODIGO".
import { ACCESSORIES, COLORS, SPECIES, type Accessory, type OpenRoom, type Profile, type RoomKind, type Species } from "../shared/protocol.ts";
import { cleanProfile } from "../shared/validate.ts";
import { ROOM_SHAPES, SHAPE_PT } from "../shared/iso.ts";
import { hydrateIcons } from "./icons.ts";
import { COLOR_PT, fatal, miniSvg, SPECIES_PT } from "./ui.ts";
import { startLivePlayer } from "./live-player.ts";
import { startMusicPlayer } from "./player.ts";
import { handleCallback, SPOTIFY_CALLBACK_PATH } from "./spotify-auth.ts";
import { openRoom } from "./room-view.ts";
import { store } from "./store.ts";
import { setupAccount } from "./account.ts";

const $ = <T extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as T;

function show(view: "home" | "gate" | "fatal" | "app"): void {
  for (const v of ["home", "gate", "fatal", "app"]) $(v).hidden = v !== view;
}


// ---------- início ----------
// No modo público o servidor pede a chave de anfitrião (impressa no terminal) para criar salas.
const hostKeyInput = $<HTMLInputElement>("host-key");
const fromUrl = new URLSearchParams(location.search).get("chave");
if (fromUrl) {
  store.setHostKey(fromUrl.trim());
  history.replaceState(null, "", location.pathname); // a chave não fica na barra de endereço
}
hostKeyInput.value = store.hostKey() ?? "";
void fetch("/api/config")
  .then((r) => r.json() as Promise<{ hostKeyRequired?: boolean; homes?: boolean }>)
  .then((cfg) => {
    $("host-key-row").hidden = $("host-key-help").hidden = !cfg.hostKeyRequired;
    $("home-row").hidden = !cfg.homes;
  })
  .catch(() => {});

// ---------- quarto e salas abertas (ADR 0018) ----------
async function openHome(): Promise<void> {
  $("home-error").textContent = "";
  const key = store.account();
  if (!key) {
    $("home-error").textContent = "O quarto precisa do perfil salvo neste servidor, e ele ainda não foi criado. Recarregue a página.";
    return;
  }
  try {
    const shape = $<HTMLSelectElement>("home-shape").value;
    const res = await fetch("/api/home", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...key, shape }) });
    const body = (await res.json()) as { roomId?: string; code?: string; ownerKey?: string; error?: string };
    if (!res.ok || !body.roomId || !body.code || !body.ownerKey) throw new Error(body.error ?? "falha ao abrir o quarto");
    store.setOwnerKey(body.roomId, body.ownerKey);
    history.pushState(null, "", `/r/${body.code}`);
    void route();
  } catch (err) {
    $("home-error").textContent = `Não deu para abrir o quarto: ${(err as Error).message}`;
  }
}
$("my-home").onclick = () => void openHome();
// Formato do quarto (ADR 0026): vale quando o quarto é criado; depois o dono troca na aba Móveis.
$("home-shape").replaceChildren(...ROOM_SHAPES.map((s) => new Option(SHAPE_PT[s], s)));

let openRoomsTimer: ReturnType<typeof setInterval> | undefined;
async function loadOpenRooms(): Promise<void> {
  if ($("home").hidden) {
    clearInterval(openRoomsTimer);
    return;
  }
  let rooms: OpenRoom[];
  try {
    const res = await fetch("/api/rooms/open");
    if (!res.ok) return;
    rooms = (await res.json()) as OpenRoom[];
  } catch {
    return;
  }
  $("open-rooms").hidden = false;
  $("open-rooms-empty").hidden = rooms.length > 0;
  $("open-rooms-list").replaceChildren(
    ...rooms.map((r) => {
      const li = document.createElement("li");
      const a = document.createElement("a");
      a.className = "open-room";
      a.href = `/r/${encodeURIComponent(r.code)}`;
      if (r.ownerAvatar && (SPECIES as readonly string[]).includes(r.ownerAvatar.species)) {
        a.append(miniSvg(r.ownerAvatar.species, r.ownerAvatar.color, r.ownerAvatar.accessory, 40));
      }
      const text = document.createElement("span");
      const name = document.createElement("strong");
      name.textContent = r.name; // sempre texto, nunca HTML
      const meta = document.createElement("span");
      meta.className = "muted small";
      const what = r.kind === "live" ? "live" : r.home ? "quarto" : "música";
      meta.textContent = [`${r.people} ${r.people === 1 ? "pessoa" : "pessoas"}`, what, r.playing ? `tocando ${r.playing}` : ""].filter(Boolean).join(" · ");
      text.append(name, meta);
      a.append(text);
      li.append(a);
      return li;
    }),
  );
}
function watchOpenRooms(): void {
  clearInterval(openRoomsTimer);
  void loadOpenRooms();
  openRoomsTimer = setInterval(() => void loadOpenRooms(), 10_000);
}

async function createRoom(kind: RoomKind): Promise<void> {
  $("home-error").textContent = "";
  try {
    const hostKey = hostKeyInput.value.trim();
    const res = await fetch("/api/rooms", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind, ...(hostKey ? { hostKey } : {}) }) });
    const body = (await res.json()) as { roomId?: string; code?: string; ownerKey?: string; error?: string };
    if (res.status === 403) {
      $("host-key-row").hidden = $("host-key-help").hidden = false;
      hostKeyInput.focus();
    }
    if (!res.ok || !body.roomId || !body.code || !body.ownerKey) throw new Error(body.error ?? "falha ao criar a sala");
    if (hostKey) store.setHostKey(hostKey);
    store.setOwnerKey(body.roomId, body.ownerKey);
    history.pushState(null, "", `/r/${body.code}`);
    void route();
  } catch (err) {
    $("home-error").textContent = `Não deu para criar a sala: ${(err as Error).message}`;
  }
}
$("create-music").onclick = () => void createRoom("music");
$("create-live").onclick = () => void createRoom("live");

// Convite digitado: aceita o link inteiro (…/r/CODIGO) ou só o código.
$<HTMLFormElement>("invite-form").onsubmit = (ev) => {
  ev.preventDefault();
  const raw = $<HTMLInputElement>("invite-input").value.trim();
  const code = /\/r\/([A-Za-z0-9_-]{1,32})/.exec(raw)?.[1] ?? (/^[A-Za-z0-9_-]{1,32}$/.test(raw) ? raw : null);
  if (!code) {
    $("home-error").textContent = "Isso não parece um convite do vhub. Cole o link inteiro ou só o código.";
    return;
  }
  history.pushState(null, "", `/r/${code}`);
  void route();
};

// ---------- escolha de personagem ----------
function gate(kind: RoomKind): Promise<Profile> {
  const saved = store.profile();
  const pick = {
    species: (saved?.species && (SPECIES as readonly string[]).includes(saved.species) ? saved.species : SPECIES[Math.floor(Math.random() * SPECIES.length)]!) as Species,
    color: saved?.color && (COLORS as readonly string[]).includes(saved.color) ? saved.color : COLORS[Math.floor(Math.random() * COLORS.length)]!,
    accessory: (saved?.accessory && (ACCESSORIES as readonly string[]).includes(saved.accessory) ? saved.accessory : "none") as Accessory,
  };
  const accSelect = $<HTMLSelectElement>("g-acc");
  $<HTMLInputElement>("g-name").value = saved?.name ?? "";
  accSelect.value = pick.accessory;
  $("gate-title").textContent = kind === "live" ? "Entrar na sala de live" : "Entrar na sala de música";

  const render = () => {
    $("g-species").replaceChildren(
      ...SPECIES.map((s) => {
        const b = document.createElement("button");
        b.type = "button";
        b.setAttribute("aria-pressed", String(s === pick.species));
        b.setAttribute("aria-label", SPECIES_PT[s]);
        const svg = miniSvg(s, pick.color, pick.accessory);
        if (s === pick.species) svg.classList.add("walking"); // o escolhido anda no lugar
        b.append(svg);
        b.onclick = () => {
          pick.species = s;
          render();
        };
        return b;
      }),
    );
    $("g-colors").replaceChildren(
      ...COLORS.map((c) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "swatch";
        b.style.background = c;
        b.setAttribute("aria-label", `Cor ${COLOR_PT[c]}`);
        b.setAttribute("aria-pressed", String(c === pick.color));
        b.onclick = () => {
          pick.color = c;
          render();
        };
        return b;
      }),
    );
  };
  accSelect.onchange = () => {
    pick.accessory = (ACCESSORIES as readonly string[]).includes(accSelect.value) ? (accSelect.value as Accessory) : "none";
    render();
  };
  render();
  show("gate");
  $<HTMLInputElement>("g-name").focus();
  return new Promise((resolve) => {
    $<HTMLFormElement>("gate-form").onsubmit = (ev) => {
      ev.preventDefault();
      const acc = accSelect.value as Accessory;
      const profile = cleanProfile({
        name: $<HTMLInputElement>("g-name").value,
        color: pick.color,
        species: pick.species,
        accessory: (ACCESSORIES as readonly string[]).includes(acc) ? acc : "none",
      });
      store.setProfile(profile);
      resolve(profile);
    };
  });
}

// ---------- rotas ----------
async function route(): Promise<void> {
  if (location.pathname === SPOTIFY_CALLBACK_PATH) {
    // Volta do login do Spotify (janelinha ou mesma aba).
    const problem = await handleCallback();
    if (problem) fatal(problem);
    return;
  }
  const m = /^\/r\/([A-Za-z0-9_-]{1,32})\/?$/.exec(location.pathname);
  if (!m) {
    show("home");
    watchOpenRooms();
    return;
  }
  const code = m[1]!;
  let info: { roomId: string; kind: RoomKind };
  try {
    const res = await fetch(`/api/rooms/${encodeURIComponent(code)}`);
    if (res.status === 404) return fatal("Sala não encontrada. O código de convite pode ter sido trocado pelo dono, ou a sala ficou vazia e foi apagada.");
    if (!res.ok) throw new Error(String(res.status));
    info = (await res.json()) as { roomId: string; kind: RoomKind };
  } catch {
    return fatal("Não foi possível falar com o servidor do vhub.");
  }
  // Quem já está nesta sala (nesta aba) volta direto, sem escolher personagem de novo.
  const saved = store.profile();
  const profile = store.resume(info.roomId) && saved ? cleanProfile(saved) : await gate(info.kind);
  show("app");
  const conn = openRoom(info.roomId, code, info.kind, profile);
  if (info.kind === "music") startMusicPlayer(conn);
  else startLivePlayer(conn);
}

addEventListener("popstate", () => location.reload());
hydrateIcons();
// O perfil que dura vem antes da sala, para o link de recuperação já trazer nome e bicho.
void setupAccount().then((note) => {
  if (note) $("home-error").textContent = note;
  return route();
});
