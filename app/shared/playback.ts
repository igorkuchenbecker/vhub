// Posição esperada da faixa atual, igual para todos os clientes, e limiar da votação para pular.
import type { Playback, SkipVoteSettings } from "./protocol.ts";

/** Posição (ms) em que a faixa deve estar no instante `serverNow` do relógio do servidor. */
export function expectedPosition(pb: Playback, serverNow: number): number {
  if (pb.paused) return Math.min(Math.max(0, pb.paused.position), pb.track.duration);
  return Math.min(Math.max(0, serverNow - pb.startedAt), pb.track.duration);
}

/** Quantos votos são necessários para pular a faixa atual. */
export function skipVotesNeeded(activeListeners: number, settings: SkipVoteSettings): number {
  return Math.max(settings.minVotes, Math.ceil(Math.max(0, activeListeners) * settings.ratio));
}
