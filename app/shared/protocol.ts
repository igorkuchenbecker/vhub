// Contrato entre o navegador e o servidor do vhub. JSON sobre WebSocket.
// O servidor recusa versões de protocolo diferentes da sua.
import type { Equipped } from "./cosmetics.ts";
import type { PlacedFurni, Rot, StoredFurni } from "./furniture.ts";
import type { RoomShape, Tile } from "./iso.ts";
import type { XpReason } from "./xp.ts";

export const PROTOCOL_VERSION = 1;

export const ROOM_KINDS = ["music", "live"] as const;
export type RoomKind = (typeof ROOM_KINDS)[number];

export const SPECIES = [
  "octopus", "cat", "skull", "mushroom", "crow", "kid",
  "frog", "chicken", "panda", "bear", "shark", "bunny", "fox", "penguin",
] as const;
export type Species = (typeof SPECIES)[number];
export const ACCESSORIES = ["none", "beanie", "cap", "goggles"] as const;
export type Accessory = (typeof ACCESSORIES)[number];
export const COLORS = [
  "#c9a7ff",
  "#ff7a6b",
  "#4ef0a0",
  "#ffd36b",
  "#6bc7ff",
  "#ff9bd2",
  "#ff9f43",
  "#f1f2ff",
] as const;
export type ProfileColor = (typeof COLORS)[number];
export const DEFAULT_COLOR: ProfileColor = "#4ef0a0";

export interface AvatarLook {
  color: string;
  species: Species;
  accessory: Accessory;
}
export const REACTIONS = ["❤️", "🔥", "👏", "🎵", "😂", "👀"] as const;
export type Reaction = (typeof REACTIONS)[number];

/** Gestos do bicho. "wave" é um aceno rápido; "dance" e "sit" ficam até a pessoa andar ou levantar ("stand"). */
export const GESTURES = ["wave", "dance", "sit", "stand"] as const;
export type Gesture = (typeof GESTURES)[number];
/** Pose que dura: dançando ou sentado no chão. Sem pose = em pé. */
export type Pose = "dance" | "sit";

export type Role = "owner" | "mod" | "member";
/** "listening" | "away" (caiu ou saiu da aba) | "cant-play" (o player falhou só para essa pessoa). */
export type Status = "listening" | "away" | "cant-play";
export type Vote = "woot" | "meh";

export type MusicProvider = "local" | "youtube" | "spotify";
export type LiveProvider = "youtube" | "twitch";

export interface Track {
  /** Id do item na lista do DJ (gerado pelo servidor). */
  id: string;
  title: string;
  /** Duração em ms. Para vídeos ainda não tocados é provisória (ver `durationKnown`). */
  duration: number;
  provider: MusicProvider;
  /** Id da faixa no catálogo local, id do vídeo do YouTube ou id da faixa no Spotify. */
  source: string;
  /** false: duração e título provisórios, até o player do DJ informar os reais (report-meta). */
  durationKnown: boolean;
  /** Spotify: artistas, para mostrar junto da capa (a política do Spotify exige capa e metadados). */
  artist?: string;
  /** Spotify: capa do álbum (só URLs de i.scdn.co). */
  image?: string;
}

/** Espera mínima na faixa (ms) antes de abrir votação para pular. */
export const SKIP_VOTE_DELAY_MS = 15_000;
/** Tempo mínimo na sala (ms) para poder votar para pular. */
export const SKIP_VOTE_JOIN_AGE_MS = 60_000;
/** Duração máxima de uma pausa da sala (ms); depois disso a sala retoma sozinha. */
export const MAX_PAUSE_MS = 5 * 60_000;

export interface SkipVoteSettings {
  enabled: boolean;
  /** Fração mínima de ouvintes ativos (0.3 a 1.0; padrão 0.5). */
  ratio: number;
  /** Mínimo absoluto de votos (2 a 10; padrão 3). */
  minVotes: number;
}

export const DEFAULT_SKIP_VOTE: SkipVoteSettings = {
  enabled: true,
  ratio: 0.5,
  minVotes: 3,
};

export interface PlaybackPause {
  /** Instante (relógio do servidor, ms) em que a pausa começou. */
  at: number;
  /** Posição congelada na faixa (ms). */
  position: number;
  /** Instante (relógio do servidor, ms) em que a sala retoma sozinha. */
  until: number;
  /** Id do membro (dono) que pausou. */
  by: string;
}

/** `djId` de uma faixa que veio dos pedidos da sala (não é ninguém da sala). */
export const ROOM_DJ = "sala";

export interface Playback {
  track: Track;
  /** Quem está na cabine; `ROOM_DJ` quando a faixa é um pedido da sala. */
  djId: string;
  /** Pedido da sala: quem pediu (o nome fica guardado mesmo se a pessoa sair). */
  request?: { by: string; byName: string; byAvatar?: AvatarLook; votes: number };
  /** Instante (relógio do servidor, ms) em que a posição 0 da faixa "aconteceu". */
  startedAt: number;
  /** Quando o dono pausa a sala, guarda a posição congelada e o limite de retomada. */
  paused?: PlaybackPause;
}

export interface LiveChannel {
  provider: LiveProvider;
  /** Login do canal na Twitch, ou id do vídeo ao vivo no YouTube. */
  channel: string;
  setBy: string;
}

export interface Member {
  id: string;
  name: string;
  color: string;
  species: Species;
  accessory: Accessory;
  role: Role;
  status: Status;
  muted: boolean;
  /** Instante (relógio do servidor, ms) em que entrou na sala (mantido na reconexão). */
  joinedAt: number;
  /**
   * Destino atual, em ladrilhos da grade isométrica (ADR 0016). A posição na tela sai de `from`, `t0`
   * e `path` (shared/iso.ts, walkAt); `from` pode ser fracionário (parou no meio de um passo).
   */
  x: number;
  y: number;
  fromX: number;
  fromY: number;
  t0: number;
  /** Ladrilhos do caminho depois de `from`, terminando no destino. */
  path?: Tile[];
  /** Sentado num móvel (id dele): chegou num ladrilho de assento. Andar para outro lugar levanta. */
  sitting?: string;
  /** Etiqueta do perfil salvo (resumo do id, não dá para voltar ao id): diz de quem são os móveis. */
  tag?: string;
  /** XP desta sessão na sala (ADR 0010); o nível sai de `levelInfo`. */
  xp: number;
  /** Cosméticos da loja equipados (ADR 0012); só itens que a pessoa tem. */
  equipped?: Equipped;
  /** Placar da noite (ADR 0013): XP ganho nesta sala e woots recebidos como DJ aqui. */
  roomXp?: number;
  woots?: number;
  /** Curtidas recebidas no perfil salvo, somando todas as salas (ADR 0015). */
  likes?: number;
  /** Dançando ou sentado (ADR 0016); some quando a pessoa anda. */
  pose?: Pose;
}

/** Tudo da sala que todos veem, menos membros (que mudam em mensagens próprias). */
export interface RoomState {
  kind: RoomKind;
  /** Cresce a cada mudança da reprodução ou da fila de DJs. */
  version: number;
  playback: Playback | null;
  /** Fila de DJs, na ordem em que vão tocar. O DJ atual fica fora dela enquanto toca. */
  djQueue: string[];
  votes: { woot: string[]; meh: string[] };
  /** Ids de quem votou para pular a faixa atual (separado de `votes.meh`). */
  skipVotes: string[];
  /** Configuração da votação para pular (ajustável pelo dono). */
  skipVote: SkipVoteSettings;
  /** Pedidos da sala, já ordenados: mais votos primeiro; empate, o mais antigo. */
  requests: SongRequest[];
  live: LiveChannel | null;
  /** Nome que o dono deu à sala (ADR 0018); vazio = sem nome. */
  name?: string;
  /** Aparece na lista de salas abertas: quem vê a lista entra sem convite. */
  listed?: boolean;
  /** Quarto de alguém (sala que pertence a um perfil e volta sempre com o mesmo link). */
  home?: boolean;
  /** Formato da sala (ADR 0026). Ausente = quadrada. */
  shape?: RoomShape;
}

/** Uma sala na lista de salas abertas (GET /api/rooms/open). */
export interface OpenRoom {
  code: string;
  kind: RoomKind;
  name: string;
  home: boolean;
  ownerName: string;
  ownerAvatar?: AvatarLook;
  people: number;
  /** O que está tocando, se algo. */
  playing?: string;
}

/** Faixa que alguém pediu para a sala; quem quiser vota para ela subir na fila. */
export interface SongRequest {
  id: string;
  track: Track;
  by: string;
  byName: string;
  byAvatar?: AvatarLook;
  /** Ids de quem votou (quem pediu já entra votando). */
  votes: string[];
  at: number;
}

/** Troca entre duas pessoas (ADR 0019): cada lado oferece itens e confirma; mudar a oferta desfaz as confirmações. */
export interface TradeSide {
  memberId: string;
  items: string[];
  ready: boolean;
}
export interface TradeView {
  id: string;
  a: TradeSide;
  b: TradeSide;
}
export type TradeResult = "done" | "cancelled" | "left" | "failed";
/** Itens por lado numa troca. */
export const MAX_TRADE_ITEMS = 12;

export interface Profile {
  name: string;
  color: string;
  species: Species;
  accessory: Accessory;
  /** Cosméticos da loja (ADR 0012). O servidor confere a posse. */
  equipped?: Equipped;
}

/** Itens que o cliente pede para pôr na própria lista (o servidor gera os ids). */
export interface TrackInput {
  title?: string;
  /** Opcional para vídeos: sem ela, o servidor usa uma provisória até o DJ tocar. */
  duration?: number;
  provider: MusicProvider;
  source: string;
  artist?: string;
  image?: string;
}

export interface VideoSearchResult {
  id: string;
  title: string;
  channel: string;
}

export type Action =
  | { type: "join-djs" }
  | { type: "leave-djs" }
  | { type: "set-playlist"; tracks: TrackInput[] }
  | { type: "append-track"; track: TrackInput }
  /** Várias faixas de uma vez (ex.: uma playlist do Spotify). Entra o que couber na lista. */
  | { type: "append-tracks"; tracks: TrackInput[] }
  | { type: "remove-track" | "prioritize-track"; trackId: string }
  /** Exige baseVersion: dois "pular" simultâneos pulam uma faixa só. */
  | { type: "skip" }
  /** Só o DJ da vez: duração e título reais do vídeo, lidos do player oficial. */
  | { type: "report-meta"; trackId: string; duration: number; title?: string }
  | { type: "vote"; vote: Vote }
  | { type: "vote-skip" }
  | { type: "set-skip-vote"; enabled: boolean; ratio?: number; minVotes?: number }
  | { type: "pause-room"; paused: boolean }
  /** Fila colaborativa: pedir uma faixa para a sala, votar (liga/desliga) e retirar. */
  | { type: "request-track"; track: TrackInput }
  | { type: "vote-request"; requestId: string }
  | { type: "remove-request"; requestId: string }
  | { type: "react"; emoji: string }
  /** Gesto do bicho (ADR 0016): acenar, dançar, sentar ou levantar. */
  | { type: "gesture"; gesture: Gesture }
  | { type: "chat"; text: string }
  /** Andar até o ladrilho (x, y). O servidor acha o caminho; se for um assento, senta. */
  | { type: "move"; x: number; y: number }
  /** Móveis (ADR 0016): pôr um do inventário na sala, mudar de lugar ou girar, e guardar de volta. */
  | { type: "place-furni"; itemId: string; x: number; y: number; rot: Rot }
  | { type: "move-furni"; furniId: string; x: number; y: number; rot: Rot }
  | { type: "pickup-furni"; furniId: string }
  | { type: "status"; status: Status }
  | { type: "update-profile"; profile: Profile }
  | { type: "set-live"; provider: LiveProvider; channel: string }
  | { type: "clear-live" }
  // Moderação
  | { type: "kick"; memberId: string }
  | { type: "mute"; memberId: string; muted: boolean }
  | { type: "remove-dj"; memberId: string }
  | { type: "set-role"; memberId: string; role: "mod" | "member" }
  | { type: "new-link" }
  /** Só o dono: nome da sala e se ela aparece na lista de salas abertas (ADR 0018). */
  | { type: "set-listing"; listed: boolean; name: string }
  | { type: "set-shape"; shape: RoomShape }
  // Trocas (ADR 0019): só entre perfis salvos, na mesma sala.
  | { type: "trade-open"; with: string }
  | { type: "trade-offer"; items: string[] }
  | { type: "trade-ready"; ready: boolean }
  | { type: "trade-cancel" };

export type ClientMessage =
  | {
      type: "hello";
      protocol: number;
      profile: Profile;
      resume?: { memberId: string; key: string };
      ownerKey?: string;
      /** Perfil que dura (ADR 0011): o servidor guarda nome e bicho para outros aparelhos. */
      account?: { id: string; secret: string };
    }
  | { type: "ping"; t0: number }
  | { type: "action"; id: string; baseVersion?: number; action: Action };

export type RejectReason =
  | "duplicate"
  | "stale"
  | "invalid"
  | "forbidden"
  | "rate-limited"
  | "muted"
  | "wrong-room-kind"
  | "unavailable";

export type ServerMessage =
  | {
      type: "welcome";
      you: { memberId: string; resumeKey: string; role: Role };
      serverNow: number;
      room: RoomState;
      members: Member[];
      playlist: Track[];
      /** Só para o dono: código atual do link da sala. */
      code?: string;
      /** Versão do site no servidor (ADR 0014): se mudou desde que a página abriu, o navegador recarrega. */
      build?: string;
      /** Móveis colocados na sala (ADR 0016). */
      furni: PlacedFurni[];
    }
  | { type: "pong"; t0: number; ts: number }
  | { type: "room"; room: RoomState }
  | { type: "member-joined"; member: Member }
  | { type: "member-left"; memberId: string }
  | { type: "member"; member: Member }
  | { type: "moved"; memberId: string; fromX: number; fromY: number; x: number; y: number; t0: number; path: Tile[]; sitting?: string }
  /** Os móveis da sala mudaram (alguém pôs, mexeu ou guardou): lista inteira. */
  | { type: "furni"; furni: PlacedFurni[] }
  /** Só para a pessoa: os móveis dela (guardados e colocados em salas). */
  | { type: "inventory"; furni: StoredFurni[] }
  | { type: "chat"; memberId: string; text: string; at: number }
  | { type: "react"; memberId: string; emoji: Reaction }
  /** Aceno de alguém (gesto rápido, não muda o estado do membro). */
  | { type: "wave"; memberId: string }
  /** Só para quem ganhou: quanto, por quê e o total novo. */
  | { type: "xp"; amount: number; reason: XpReason; total: number }
  /** Só para quem recebeu: curtidas (woots de outras pessoas) numa faixa sua e o total novo. */
  | { type: "likes"; count: number; total: number }
  | { type: "playlist"; tracks: Track[] }
  | { type: "link"; code: string }
  | { type: "rejected"; actionId: string; reason: RejectReason }
  /** Troca em andamento de quem recebe (null = nenhuma); `result` diz como a anterior acabou. */
  | { type: "trade"; trade: TradeView | null; result?: TradeResult }
  | { type: "kicked" }
  | { type: "error"; message: string };

export function parseClientMessage(raw: string): ClientMessage | null {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof data !== "object" || data === null || typeof (data as { type?: unknown }).type !== "string") {
    return null;
  }
  return data as ClientMessage;
}
