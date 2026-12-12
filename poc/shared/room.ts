// Estado autoritativo da sala e as regras para aplicar comandos.
// Tudo aqui é puro (sem rede, sem relógio implícito) para ser testável.

export interface Track {
  id: string;
  title: string;
  /** Duração em ms. */
  duration: number;
  /** Provedor que toca a faixa: "local" ou "youtube" nestes PoCs. */
  provider: "local" | "youtube";
  /** URL do arquivo (local) ou id do vídeo (youtube). */
  source: string;
  addedBy: string;
}

export interface PlaybackState {
  /** Cresce a cada mudança aceita. Comandos baseados em versão antiga são rejeitados. */
  version: number;
  current: Track | null;
  /** Instante (relógio do servidor, ms) em que a posição 0 da faixa atual "aconteceu". */
  startedAt: number;
  paused: boolean;
  /** Posição (ms) congelada enquanto pausado. */
  pausedAt: number;
  queue: Track[];
}

export type Command =
  | { type: "play" }
  | { type: "pause" }
  | { type: "seek"; position: number }
  | { type: "skip" }
  | { type: "enqueue"; track: Track };

export interface CommandEnvelope {
  /** Id único gerado pelo cliente, para ignorar duplicados. */
  id: string;
  /** Versão do estado que o cliente via quando enviou o comando. */
  baseVersion: number;
  command: Command;
}

export type ApplyResult =
  | { accepted: true; state: PlaybackState }
  | { accepted: false; state: PlaybackState; reason: "stale" | "duplicate" | "invalid" };

export function initialState(): PlaybackState {
  return { version: 0, current: null, startedAt: 0, paused: true, pausedAt: 0, queue: [] };
}

/** Posição esperada (ms) da faixa atual no instante `serverNow`. */
export function expectedPosition(state: PlaybackState, serverNow: number): number {
  if (!state.current) return 0;
  if (state.paused) return state.pausedAt;
  return Math.max(0, serverNow - state.startedAt);
}

/** Avança para a próxima faixa da fila se a atual terminou. Retorna o mesmo objeto se nada mudou. */
export function advanceIfEnded(state: PlaybackState, serverNow: number): PlaybackState {
  if (!state.current || state.paused) return state;
  const pos = expectedPosition(state, serverNow);
  if (pos < state.current.duration) return state;
  const endedAt = state.startedAt + state.current.duration;
  return startNext(state, endedAt);
}

function startNext(state: PlaybackState, at: number): PlaybackState {
  const [next, ...rest] = state.queue;
  if (!next) {
    return { ...state, version: state.version + 1, current: null, paused: true, pausedAt: 0, queue: [] };
  }
  return { ...state, version: state.version + 1, current: next, startedAt: at, paused: false, pausedAt: 0, queue: rest };
}

/**
 * Aplica um comando. Regras:
 * - Id já visto: rejeitado como duplicado (entrega repetida).
 * - `enqueue` é comutativo: aceito mesmo com versão antiga.
 * - Os demais exigem baseVersion igual à versão atual; senão "stale".
 *   Isso garante que dois "pular" simultâneos pulem uma faixa só.
 */
export function applyCommand(
  state: PlaybackState,
  env: CommandEnvelope,
  serverNow: number,
  seen: Set<string>,
): ApplyResult {
  if (seen.has(env.id)) return { accepted: false, state, reason: "duplicate" };
  const cmd = env.command;
  if (cmd.type !== "enqueue" && env.baseVersion !== state.version) {
    seen.add(env.id);
    return { accepted: false, state, reason: "stale" };
  }
  const pos = expectedPosition(state, serverNow);
  let next: PlaybackState;
  switch (cmd.type) {
    case "enqueue": {
      if (!cmd.track || cmd.track.duration <= 0) return { accepted: false, state, reason: "invalid" };
      const withTrack = { ...state, queue: [...state.queue, cmd.track] };
      next = state.current
        ? { ...withTrack, version: state.version + 1 }
        : startNext(withTrack, serverNow);
      break;
    }
    case "play":
      if (!state.current || !state.paused) return { accepted: false, state, reason: "invalid" };
      next = { ...state, version: state.version + 1, paused: false, startedAt: serverNow - state.pausedAt };
      break;
    case "pause":
      if (!state.current || state.paused) return { accepted: false, state, reason: "invalid" };
      next = { ...state, version: state.version + 1, paused: true, pausedAt: pos };
      break;
    case "seek": {
      if (!state.current) return { accepted: false, state, reason: "invalid" };
      const p = Math.min(Math.max(0, cmd.position), state.current.duration);
      next = state.paused
        ? { ...state, version: state.version + 1, pausedAt: p }
        : { ...state, version: state.version + 1, startedAt: serverNow - p };
      break;
    }
    case "skip":
      if (!state.current) return { accepted: false, state, reason: "invalid" };
      next = startNext(state, serverNow);
      break;
  }
  seen.add(env.id);
  return { accepted: true, state: next };
}
