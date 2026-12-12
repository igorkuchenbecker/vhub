// Contrato entre cliente e servidor. Versionado: o servidor recusa outra versão.
import type { CommandEnvelope, PlaybackState, Track } from "./room.ts";

export const PROTOCOL_VERSION = 1;

export const SPECIES = ["octopus", "cat", "skull", "mushroom", "crow", "kid"] as const;
export type Species = (typeof SPECIES)[number];
export const ACCESSORIES = ["none", "beanie", "cap", "goggles"] as const;
export type Accessory = (typeof ACCESSORIES)[number];
export type Vote = "woot" | "meh";

export interface Member {
  id: string;
  name: string;
  color: string;
  species: Species;
  accessory: Accessory;
  /** "listening" | "away" | "cant-play" — falha individual, nunca global. */
  status: "listening" | "away" | "cant-play";
  x: number;
  y: number;
}

export type ClientMessage =
  | { type: "hello"; protocol: number; name: string; color: string; species?: Species; accessory?: Accessory; memberId?: string }
  | { type: "ping"; t0: number }
  | { type: "command"; envelope: CommandEnvelope }
  | { type: "status"; status: Member["status"] }
  | { type: "move"; x: number; y: number }
  | { type: "chat"; text: string }
  | { type: "vote"; vote: Vote }
  | { type: "react"; emoji: string };

export type ServerMessage =
  | { type: "welcome"; memberId: string; serverNow: number; state: PlaybackState; members: Member[]; catalog: Track[] }
  | { type: "pong"; t0: number; ts: number }
  | { type: "state"; state: PlaybackState }
  | { type: "rejected"; commandId: string; reason: string; state: PlaybackState }
  | { type: "member-joined"; member: Member }
  | { type: "member-left"; memberId: string }
  | { type: "member-status"; memberId: string; status: Member["status"] }
  | { type: "moved"; memberId: string; fromX: number; fromY: number; x: number; y: number; t0: number }
  | { type: "chat"; memberId: string; text: string; at: number }
  | { type: "votes"; trackKey: string; woot: string[]; meh: string[] }
  | { type: "react"; memberId: string; emoji: string }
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
