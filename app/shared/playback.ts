// Posição esperada da faixa atual, igual para todos os clientes.
import type { Playback } from "./protocol.ts";

/** Posição (ms) em que a faixa deve estar no instante `serverNow` do relógio do servidor. */
export function expectedPosition(pb: Playback, serverNow: number): number {
  return Math.min(Math.max(0, serverNow - pb.startedAt), pb.track.duration);
}
