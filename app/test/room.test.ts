import { describe, expect, it } from "vitest";
import { DEFAULT_COLOR, MAX_PAUSE_MS, ROOM_DJ, SKIP_VOTE_DELAY_MS, SKIP_VOTE_JOIN_AGE_MS, type Action, type ServerMessage, type TrackInput } from "../shared/protocol.ts";
import { expectedPosition } from "../shared/playback.ts";
import { RECONNECT_GRACE, Room, type Out } from "../server/room.ts";
import { MAX_REQUESTS_PER_MEMBER } from "../shared/validate.ts";

const CATALOG = new Map([
  ["click-60", { title: "Cliques", duration: 60_000 }],
  ["tones-45", { title: "Arpejo", duration: 45_000 }],
]);
const OWNER_KEY = "segredo-do-dono";
const local = (source: string): TrackInput => ({ provider: "local", source, title: "x", duration: 1 });
const yt = (source: string, duration = 30_000): TrackInput => ({ provider: "youtube", source, title: "Vídeo", duration });

const sp = (source: string, extra: Partial<TrackInput> = {}): TrackInput => ({
  provider: "spotify",
  source,
  title: "Faixa",
  duration: 200_000,
  artist: "Banda",
  image: "https://i.scdn.co/image/ab67616d00001e02ff9ca10b55ce82ae553c8228",
  ...extra,
});

let seq = 0;
function setup(kind: "music" | "live" = "music") {
  const room = new Room({ id: "r1", kind, code: "c1", ownerKey: OWNER_KEY, catalog: CATALOG, random: () => 0.5 }, 0);
  const join = (name: string, owner = false) => {
    const r = room.join({ name, color: "#ff9bd2", species: "cat", accessory: "cap" }, 0, undefined, owner ? OWNER_KEY : undefined);
    if (!r.ok) throw new Error(r.reason);
    return r.memberId;
  };
  const act = (who: string, action: Action, now = 0, baseVersion?: number) =>
    room.act(who, `a${++seq}`, baseVersion, action, now);
  return { room, join, act };
}

function rejected(out: Out[]): string | undefined {
  const m = out.find((o) => o.msg.type === "rejected")?.msg as Extract<ServerMessage, { type: "rejected" }> | undefined;
  return m?.reason;
}

describe("entrada", () => {
  it("limpa o perfil e só dá papel de dono com a chave certa", () => {
    const { room, join } = setup();
    const a = join("  Ana   Clara  ", true);
    const b = join("<b>Bia</b>");
    expect(room.member(a)).toMatchObject({ name: "Ana Clara", role: "owner", species: "cat", color: "#ff9bd2" });
    expect(room.member(b)?.role).toBe("member");
    const bad = room.join({ name: "", color: "red", species: "dragão" }, 0, undefined, "chute");
    expect(bad.ok && room.member(bad.memberId)).toMatchObject({ name: "anônimo", color: DEFAULT_COLOR, species: "kid", role: "member" });
    const outOfPalette = room.join({ name: "Lia", color: "#ff00aa", species: "cat", accessory: "none" }, 0);
    expect(outOfPalette.ok && room.member(outOfPalette.memberId)).toMatchObject({ name: "Lia", color: DEFAULT_COLOR });
  });

  it("volta com o mesmo lugar dentro do prazo e perde o lugar depois", () => {
    const { room, join } = setup();
    const a = join("Ana");
    const welcome = room.welcome(a, 0);
    const key = welcome.type === "welcome" ? welcome.you.resumeKey : "";
    room.disconnect(a, 1_000);
    expect(room.member(a)?.status).toBe("away");
    const back = room.join({ name: "Outro" }, 5_000, { memberId: a, key });
    expect(back).toMatchObject({ ok: true, memberId: a, resumed: true });
    expect(room.member(a)).toMatchObject({ name: "Ana", status: "listening" });

    const wrongKey = room.join({ name: "Intruso" }, 5_000, { memberId: a, key: "errada" });
    expect(wrongKey.ok && wrongKey.memberId).not.toBe(a);

    room.disconnect(a, 10_000);
    room.tick(10_000 + RECONNECT_GRACE);
    expect(room.member(a)).toBeUndefined();
  });
});

describe("rodízio de DJs", () => {
  it("mantém a ordem e os ids ao acrescentar, priorizar e girar a lista", () => {
    const { room, join, act } = setup();
    const a = join("Ana");
    const b = join("Bia");
    act(a, { type: "append-track", track: local("click-60") });
    act(a, { type: "append-track", track: yt("dQw4w9WgXcQ") });
    act(a, { type: "append-track", track: local("tones-45") });
    const [first, video, last] = room.playlist(a);
    expect(rejected(act(b, { type: "remove-track", trackId: video!.id }).out)).toBe("invalid");
    act(a, { type: "prioritize-track", trackId: video!.id });
    expect(room.playlist(a)).toEqual([video, first, last]);
    const joined = act(a, { type: "join-djs" });
    expect(room.state().playback?.track).toEqual(video);
    expect(joined.out).toContainEqual({ to: a, msg: { type: "playlist", tracks: [first, last, video] } });
    act(a, { type: "remove-track", trackId: first!.id });
    const next = room.tick(video!.duration);
    expect(room.state().playback?.track).toEqual(last);
    expect(next).toContainEqual({ to: a, msg: { type: "playlist", tracks: [video, last] } });
  });

  it("alterna entre DJs, uma faixa por vez, e cada lista gira", () => {
    const { room, join, act } = setup();
    const a = join("Ana");
    const b = join("Bia");
    act(a, { type: "set-playlist", tracks: [local("click-60"), local("tones-45")] });
    act(b, { type: "set-playlist", tracks: [yt("dQw4w9WgXcQ", 10_000)] });
    expect(rejected(act(a, { type: "join-djs" }).out)).toBeUndefined();
    act(b, { type: "join-djs" });

    const order: string[] = [];
    let t = 0;
    for (let i = 0; i < 4; i++) {
      const pb = room.state().playback!;
      order.push(`${pb.djId === a ? "A" : "B"}:${pb.track.source}`);
      t = pb.startedAt + pb.track.duration;
      room.tick(t);
    }
    expect(order).toEqual(["A:click-60", "B:dQw4w9WgXcQ", "A:tones-45", "B:dQw4w9WgXcQ"]);
    // A próxima faixa começa exatamente quando a anterior termina, sem buraco.
    expect(room.state().playback!.startedAt).toBe(t);
  });

  it("não deixa entrar na fila sem faixas nem duas vezes", () => {
    const { join, act } = setup();
    const a = join("Ana");
    expect(rejected(act(a, { type: "join-djs" }).out)).toBe("invalid");
    act(a, { type: "set-playlist", tracks: [local("click-60")] });
    act(a, { type: "join-djs" });
    expect(rejected(act(a, { type: "join-djs" }).out)).toBe("invalid");
  });

  it("rejeita faixas fora do catálogo local e ids de vídeo inválidos", () => {
    const { join, act, room } = setup();
    const a = join("Ana");
    expect(rejected(act(a, { type: "set-playlist", tracks: [local("../../etc/passwd")] }).out)).toBe("invalid");
    expect(rejected(act(a, { type: "set-playlist", tracks: [local("nao-existe")] }).out)).toBe("invalid");
    expect(rejected(act(a, { type: "set-playlist", tracks: [yt("curto")] }).out)).toBe("invalid");
    expect(rejected(act(a, { type: "set-playlist", tracks: [yt("dQw4w9WgXcQ", -1)] }).out)).toBe("invalid");
    act(a, { type: "set-playlist", tracks: [local("click-60")] });
    // Título e duração da faixa local vêm do catálogo, não do cliente.
    expect(room.playlist(a)[0]).toMatchObject({ title: "Cliques", duration: 60_000 });
  });

  it("vídeo sem duração entra com duração provisória e só o DJ informa a real, uma vez", () => {
    const { room, join, act } = setup();
    const a = join("Ana");
    const b = join("Bia");
    act(a, { type: "set-playlist", tracks: [{ provider: "youtube", source: "dQw4w9WgXcQ" }] });
    expect(room.playlist(a)[0]).toMatchObject({ durationKnown: false, duration: 600_000, title: "YouTube dQw4w9WgXcQ" });
    act(a, { type: "join-djs" });
    const trackId = room.state().playback!.track.id;
    expect(rejected(act(b, { type: "report-meta", trackId, duration: 1_000 }).out)).toBe("forbidden");
    expect(rejected(act(a, { type: "report-meta", trackId: "outra", duration: 200_000 }).out)).toBe("invalid");
    expect(rejected(act(a, { type: "report-meta", trackId, duration: 3 * 3600_000 }).out)).toBe("invalid");
    act(a, { type: "report-meta", trackId, duration: 212_345.6, title: "  Clipe   oficial " });
    expect(room.state().playback!.track).toMatchObject({ duration: 212_346, durationKnown: true, title: "Clipe oficial" });
    expect(room.playlist(a)[0]).toMatchObject({ duration: 212_346, durationKnown: true });
    expect(rejected(act(a, { type: "report-meta", trackId, duration: 100_000 }).out)).toBe("invalid");
    room.tick(212_346);
    expect(room.state().playback!.startedAt).toBe(212_346); // a faixa acabou na duração real e a lista girou
  });

  it("dois pulos simultâneos pulam uma faixa só", () => {
    const { room, join, act } = setup();
    const owner = join("Dona", true);
    const a = join("Ana");
    act(a, { type: "set-playlist", tracks: [local("click-60"), local("tones-45")] });
    act(a, { type: "join-djs" });
    const v = room.state().version;
    const first = room.state().playback!.track.source;
    const r1 = act(a, { type: "skip" }, 1_000, v);
    const r2 = act(owner, { type: "skip" }, 1_000, v);
    expect(rejected(r1.out)).toBeUndefined();
    expect(rejected(r2.out)).toBe("stale");
    expect(room.state().playback!.track.source).not.toBe(first);
  });

  it("só o DJ atual ou a moderação pulam", () => {
    const { room, join, act } = setup();
    const a = join("Ana");
    const b = join("Bia");
    act(a, { type: "set-playlist", tracks: [local("click-60")] });
    act(a, { type: "join-djs" });
    expect(rejected(act(b, { type: "skip" }, 0, room.state().version).out)).toBe("forbidden");
  });

  it("DJ que sai da cabine no meio da faixa encerra a faixa e não volta para a fila", () => {
    const { room, join, act } = setup();
    const a = join("Ana");
    const b = join("Bia");
    act(a, { type: "set-playlist", tracks: [local("click-60")] });
    act(b, { type: "set-playlist", tracks: [local("tones-45")] });
    act(a, { type: "join-djs" });
    act(b, { type: "join-djs" });
    act(a, { type: "leave-djs" }, 5_000);
    const s = room.state();
    expect(s.playback).toMatchObject({ djId: b, startedAt: 5_000 });
    expect(s.djQueue).toEqual([]);
    room.tick(5_000 + 45_000);
    expect(room.state().playback?.djId).toBe(b); // Bia é a única DJ e toca de novo
  });

  it("DJ que cai continua tocando no prazo de volta e sai da fila depois", () => {
    const { room, join, act } = setup();
    const a = join("Ana");
    act(a, { type: "set-playlist", tracks: [local("click-60")] });
    act(a, { type: "join-djs" });
    room.disconnect(a, 1_000);
    room.tick(20_000);
    expect(room.state().playback?.djId).toBe(a);
    room.tick(1_000 + RECONNECT_GRACE);
    expect(room.state().playback).toBeNull();
  });

  it("votos valem para a faixa atual e zeram na troca", () => {
    const { room, join, act } = setup();
    const a = join("Ana");
    const b = join("Bia");
    expect(rejected(act(b, { type: "vote", vote: "woot" }).out)).toBe("invalid"); // nada tocando
    act(a, { type: "set-playlist", tracks: [local("click-60"), local("tones-45")] });
    act(a, { type: "join-djs" });
    act(b, { type: "vote", vote: "woot" });
    act(b, { type: "vote", vote: "meh" });
    expect(room.state().votes).toEqual({ woot: [], meh: [b] });
    room.tick(60_000);
    expect(room.state().votes).toEqual({ woot: [], meh: [] });
  });
});

describe("pedidos da sala (fila colaborativa)", () => {
  it("qualquer pessoa pede; com a sala vazia o pedido toca na hora", () => {
    const { room, join, act } = setup();
    const a = join("Ana");
    act(a, { type: "request-track", track: local("click-60") });
    const pb = room.state().playback!;
    expect(pb.djId).toBe(ROOM_DJ);
    expect(pb.request).toMatchObject({ by: a, byName: "Ana", votes: 1 });
    expect(pb.track).toMatchObject({ source: "click-60", title: "Cliques" });
    expect(room.state().requests).toEqual([]);
  });

  it("ordena por votos e, no empate, pelo mais antigo; voto liga e desliga", () => {
    const { room, join, act } = setup();
    const a = join("Ana");
    const b = join("Bia");
    const c = join("Caio");
    act(a, { type: "request-track", track: local("click-60") }, 0); // toca já
    act(a, { type: "request-track", track: local("tones-45") }, 1);
    act(b, { type: "request-track", track: yt("dQw4w9WgXcQ") }, 2);
    expect(room.state().requests.map((r) => r.track.source)).toEqual(["tones-45", "dQw4w9WgXcQ"]);
    const video = room.state().requests[1]!.id;
    act(c, { type: "vote-request", requestId: video });
    expect(room.state().requests.map((r) => [r.track.source, r.votes.length])).toEqual([["dQw4w9WgXcQ", 2], ["tones-45", 1]]);
    act(c, { type: "vote-request", requestId: video }); // tira o voto
    expect(room.state().requests[0]!.track.source).toBe("tones-45");
    act(c, { type: "vote-request", requestId: video });
    room.tick(60_000);
    expect(room.state().playback!.track.source).toBe("dQw4w9WgXcQ");
    expect(room.state().playback!.request).toMatchObject({ by: b, votes: 2 });
  });

  it("pedir a mesma faixa de novo vira voto no pedido que já existe", () => {
    const { room, join, act } = setup();
    const a = join("Ana");
    const b = join("Bia");
    act(a, { type: "request-track", track: local("click-60") });
    act(a, { type: "request-track", track: yt("dQw4w9WgXcQ") });
    act(b, { type: "request-track", track: yt("dQw4w9WgXcQ", 99_000) });
    expect(room.state().requests).toHaveLength(1);
    expect(room.state().requests[0]!.votes).toEqual([a, b]);
  });

  it("a sala entra no rodízio e alterna com os DJs", () => {
    const { room, join, act } = setup();
    const a = join("Ana");
    const b = join("Bia");
    act(a, { type: "set-playlist", tracks: [local("click-60"), local("tones-45")] });
    act(a, { type: "join-djs" });
    act(b, { type: "request-track", track: yt("dQw4w9WgXcQ", 10_000) });
    act(b, { type: "request-track", track: yt("aaaaaaaaaaa", 10_000) });
    const order: string[] = [];
    for (let i = 0; i < 5; i++) {
      const pb = room.state().playback!;
      order.push(pb.djId === ROOM_DJ ? `sala:${pb.track.source}` : `A:${pb.track.source}`);
      room.tick(pb.startedAt + pb.track.duration);
    }
    expect(order).toEqual(["A:click-60", "sala:dQw4w9WgXcQ", "A:tones-45", "sala:aaaaaaaaaaa", "A:click-60"]);
  });

  it("limita pedidos por pessoa, recusa silenciado e sala de live", () => {
    const { join, act } = setup();
    const owner = join("Dona", true);
    const a = join("Ana");
    const ids = ["aaaaaaaaaaa", "bbbbbbbbbbb", "ccccccccccc", "ddddddddddd", "eeeeeeeeeee"];
    act(a, { type: "request-track", track: yt(ids[0]!) }); // toca já, não conta como esperando
    for (let i = 1; i <= MAX_REQUESTS_PER_MEMBER; i++) expect(rejected(act(a, { type: "request-track", track: yt(ids[i]!) }).out)).toBeUndefined();
    expect(rejected(act(a, { type: "request-track", track: yt(ids[4]!) }).out)).toBe("invalid");
    expect(rejected(act(a, { type: "request-track", track: local("../x") }).out)).toBe("invalid");
    act(owner, { type: "mute", memberId: a, muted: true });
    expect(rejected(act(a, { type: "request-track", track: local("click-60") }).out)).toBe("muted");
    const live = setup("live");
    const l = live.join("Lia");
    expect(rejected(live.act(l, { type: "request-track", track: local("click-60") }).out)).toBe("wrong-room-kind");
  });

  it("só quem pediu ou a moderação retiram um pedido ou pulam a faixa pedida", () => {
    const { room, join, act } = setup();
    const owner = join("Dona", true);
    const a = join("Ana");
    const b = join("Bia");
    act(a, { type: "request-track", track: local("click-60") });
    act(a, { type: "request-track", track: local("tones-45") });
    const req = room.state().requests[0]!.id;
    expect(rejected(act(b, { type: "remove-request", requestId: req }).out)).toBe("forbidden");
    expect(rejected(act(b, { type: "skip" }, 0, room.state().version).out)).toBe("forbidden");
    expect(rejected(act(a, { type: "skip" }, 0, room.state().version).out)).toBeUndefined();
    expect(room.state().playback!.track.source).toBe("tones-45");
    act(a, { type: "request-track", track: local("click-60") });
    act(owner, { type: "remove-request", requestId: room.state().requests[0]!.id });
    expect(room.state().requests).toEqual([]);
  });

  it("duração do vídeo pedido: informa quem pediu ou, se ela caiu, qualquer pessoa", () => {
    const { room, join, act } = setup();
    const a = join("Ana");
    const b = join("Bia");
    act(a, { type: "request-track", track: { provider: "youtube", source: "dQw4w9WgXcQ" } });
    const trackId = room.state().playback!.track.id;
    expect(rejected(act(b, { type: "report-meta", trackId, duration: 1_000 }).out)).toBe("forbidden");
    room.disconnect(a, 1);
    expect(rejected(act(b, { type: "report-meta", trackId, duration: 200_000 }).out)).toBeUndefined();
    expect(room.state().playback!.track).toMatchObject({ duration: 200_000, durationKnown: true });
  });

  it("quem sai leva os votos, mas o pedido continua na fila", () => {
    const { room, join, act } = setup();
    const a = join("Ana");
    const b = join("Bia");
    act(a, { type: "request-track", track: local("click-60") });
    act(a, { type: "request-track", track: local("tones-45") });
    act(b, { type: "vote-request", requestId: room.state().requests[0]!.id });
    act(a, { type: "kick", memberId: b }); // Ana não modera: nada muda
    room.disconnect(b, 0);
    room.tick(RECONNECT_GRACE);
    expect(room.state().requests[0]!.votes).toEqual([a]);
  });
});

describe("social", () => {
  it("limita o chat e corta mensagens longas", () => {
    const { join, act } = setup();
    const a = join("Ana");
    const results = Array.from({ length: 6 }, () => rejected(act(a, { type: "chat", text: "oi" }, 100).out));
    expect(results.slice(0, 5)).toEqual([undefined, undefined, undefined, undefined, undefined]);
    expect(results[5]).toBe("rate-limited");
    const long = act(a, { type: "chat", text: "x".repeat(2_000) }, 10_000).out[0]!.msg;
    expect(long.type === "chat" && long.text.length).toBe(500);
    expect(rejected(act(a, { type: "chat", text: "   " }, 20_000).out)).toBe("invalid");
  });

  it("aceita só as reações do conjunto fixo", () => {
    const { join, act } = setup();
    const a = join("Ana");
    expect(rejected(act(a, { type: "react", emoji: "🔥" }).out)).toBeUndefined();
    expect(rejected(act(a, { type: "react", emoji: "<img>" }).out)).toBe("invalid");
  });

  it("gestos: acenar avisa todos, dançar e sentar ficam até andar ou levantar", () => {
    const { room, join, act } = setup();
    const a = join("Ana");
    const wave = act(a, { type: "gesture", gesture: "wave" }).out;
    expect(wave).toEqual([{ to: null, msg: { type: "wave", memberId: a } }]);
    expect(room.member(a)?.pose).toBeUndefined();
    const dance = act(a, { type: "gesture", gesture: "dance" }).out[0]!.msg;
    expect(dance.type === "member" && dance.member.pose).toBe("dance");
    act(a, { type: "gesture", gesture: "sit" });
    expect(room.member(a)?.pose).toBe("sit");
    expect(act(a, { type: "gesture", gesture: "sit" }).out).toEqual([]); // já sentado: nada muda
    act(a, { type: "move", x: 300, y: 300 }, 1_000);
    expect(room.member(a)?.pose).toBeUndefined();
    act(a, { type: "gesture", gesture: "dance" }, 2_000);
    act(a, { type: "gesture", gesture: "stand" }, 2_000);
    expect(room.member(a)?.pose).toBeUndefined();
    expect(rejected(act(a, { type: "gesture", gesture: "voar" as never }, 3_000).out)).toBe("invalid");
  });

  it("prende o destino na sala e informa de onde a pessoa saiu", () => {
    const { join, act } = setup();
    const a = join("Ana");
    const out = act(a, { type: "move", x: 99_999, y: 300 }, 0).out[0]!.msg;
    expect(out).toMatchObject({ type: "moved", fromX: 6, fromY: 6, x: 11, y: 11 }); // ladrilho mais perto, dentro da grade
    expect(rejected(act(a, { type: "move", x: Number.NaN, y: 1 }, 2_000).out)).toBe("invalid");
  });

  it("ignora ações repetidas pelo mesmo id", () => {
    const { room, join } = setup();
    const a = join("Ana");
    expect(room.act(a, "x1", undefined, { type: "chat", text: "oi" }, 0).out).toHaveLength(1);
    expect(room.act(a, "x1", undefined, { type: "chat", text: "oi" }, 0).out).toHaveLength(0);
  });
});

describe("moderação", () => {
  it("dono expulsa; quem foi expulso não volta com a mesma identidade", () => {
    const { room, join, act } = setup();
    const owner = join("Dona", true);
    const a = join("Ana");
    const w = room.welcome(a, 0);
    const key = w.type === "welcome" ? w.you.resumeKey : "";
    const r = act(owner, { type: "kick", memberId: a });
    expect(r.disconnect).toEqual([a]);
    expect(r.out.find((o) => o.to === a)?.msg.type).toBe("kicked");
    expect(room.member(a)).toBeUndefined();
    expect(room.join({ name: "Ana" }, 0, { memberId: a, key })).toEqual({ ok: false, reason: "kicked" });
  });

  it("membro comum não modera; moderador não modera outro moderador nem o dono", () => {
    const { join, act } = setup();
    const owner = join("Dona", true);
    const a = join("Ana");
    const b = join("Bia");
    expect(rejected(act(a, { type: "kick", memberId: b }).out)).toBe("forbidden");
    expect(rejected(act(a, { type: "set-role", memberId: a, role: "mod" }).out)).toBe("forbidden");
    act(owner, { type: "set-role", memberId: a, role: "mod" });
    act(owner, { type: "set-role", memberId: b, role: "mod" });
    expect(rejected(act(a, { type: "mute", memberId: b, muted: true }).out)).toBe("forbidden");
    expect(rejected(act(a, { type: "kick", memberId: owner }).out)).toBe("forbidden");
  });

  it("silenciado não fala nem reage", () => {
    const { join, act } = setup();
    const owner = join("Dona", true);
    const a = join("Ana");
    act(owner, { type: "mute", memberId: a, muted: true });
    expect(rejected(act(a, { type: "chat", text: "oi" }).out)).toBe("muted");
    expect(rejected(act(a, { type: "react", emoji: "🔥" }).out)).toBe("muted");
  });

  it("tirar um DJ da cabine encerra a faixa dele", () => {
    const { room, join, act } = setup();
    const owner = join("Dona", true);
    const a = join("Ana");
    act(a, { type: "set-playlist", tracks: [local("click-60")] });
    act(a, { type: "join-djs" });
    act(owner, { type: "remove-dj", memberId: a });
    expect(room.state().playback).toBeNull();
  });

  it("link novo troca o código e só o dono recebe", () => {
    const { room, join, act } = setup();
    const owner = join("Dona", true);
    const a = join("Ana");
    expect(rejected(act(a, { type: "new-link" }).out)).toBe("forbidden");
    const out = act(owner, { type: "new-link" }).out;
    expect(room.code).not.toBe("c1");
    expect(out).toEqual([{ to: owner, msg: { type: "link", code: room.code } }]);
  });
});

describe("sala de live", () => {
  it("só moderação troca o canal; canais são validados", () => {
    const { room, join, act } = setup("live");
    const owner = join("Dona", true);
    const a = join("Ana");
    expect(rejected(act(a, { type: "set-live", provider: "twitch", channel: "canal" }).out)).toBe("forbidden");
    expect(rejected(act(owner, { type: "set-live", provider: "twitch", channel: "nome com espaço" }).out)).toBe("invalid");
    expect(rejected(act(owner, { type: "set-live", provider: "kick" as "twitch", channel: "canal" }).out)).toBe("invalid");
    act(owner, { type: "set-live", provider: "twitch", channel: "Canal_Legal" });
    expect(room.state().live).toEqual({ provider: "twitch", channel: "canal_legal", setBy: owner });
    act(owner, { type: "set-live", provider: "youtube", channel: "dQw4w9WgXcQ" });
    expect(room.state().live?.provider).toBe("youtube");
  });

  it("não tem rodízio nem votos", () => {
    const { join, act } = setup("live");
    const a = join("Ana");
    expect(rejected(act(a, { type: "set-playlist", tracks: [] }).out)).toBe("wrong-room-kind");
    expect(rejected(act(a, { type: "join-djs" }).out)).toBe("wrong-room-kind");
    expect(rejected(act(a, { type: "vote", vote: "woot" }).out)).toBe("wrong-room-kind");
  });

  it("sala de música não aceita canal ao vivo", () => {
    const { join, act } = setup("music");
    const owner = join("Dona", true);
    expect(rejected(act(owner, { type: "set-live", provider: "twitch", channel: "x" }).out)).toBe("wrong-room-kind");
  });
});

describe("Spotify na lista do DJ", () => {
  it("adiciona várias faixas de uma vez, até encher a lista", () => {
    const { room, join, act } = setup();
    const a = join("Ana");
    const ids = Array.from({ length: 48 }, (_, i) => `4uLU6hMCjMI75M1A2tKUQ${String.fromCharCode(65 + (i % 26))}`);
    act(a, { type: "append-tracks", tracks: ids.slice(0, 40).map((id) => sp(id)) });
    expect(room.playlist(a)).toHaveLength(40);
    expect(room.playlist(a)[0]).toMatchObject({ provider: "spotify", artist: "Banda", durationKnown: true, duration: 200_000 });
    // Só cabem 10: o resto fica de fora sem erro.
    act(a, { type: "append-tracks", tracks: ids.slice(0, 20).map((id) => sp(id)) });
    expect(room.playlist(a)).toHaveLength(50);
    expect(rejected(act(a, { type: "append-tracks", tracks: [sp(ids[0]!)] }).out)).toBe("invalid");
  });

  it("recusa faixa do Spotify sem duração, com id inválido ou em sala de live", () => {
    const { room, join, act } = setup();
    const a = join("Ana");
    expect(rejected(act(a, { type: "append-tracks", tracks: [sp("4uLU6hMCjMI75M1A2tKUQC", { duration: undefined })] }).out)).toBe("invalid");
    expect(rejected(act(a, { type: "append-tracks", tracks: [sp("curto")] }).out)).toBe("invalid");
    expect(rejected(act(a, { type: "append-tracks", tracks: [] }).out)).toBe("invalid");
    expect(room.playlist(a)).toHaveLength(0);
    const live = setup("live");
    const b = live.join("Bia");
    expect(rejected(live.act(b, { type: "append-tracks", tracks: [sp("4uLU6hMCjMI75M1A2tKUQC")] }).out)).toBe("wrong-room-kind");
  });

  it("descarta capa fora do CDN do Spotify e toca pela duração informada", () => {
    const { room, join, act } = setup();
    const a = join("Ana");
    act(a, { type: "append-tracks", tracks: [sp("4uLU6hMCjMI75M1A2tKUQC", { image: "https://evil.example/x.png", duration: 61_500 })] });
    const [track] = room.playlist(a);
    expect(track?.image).toBeUndefined();
    act(a, { type: "join-djs" });
    expect(room.state().playback?.track.provider).toBe("spotify");
    expect(room.tick(61_499).length).toBe(0);
    room.tick(61_500);
    // A faixa acabou na duração informada; no rodízio, a mesma lista volta a tocar.
    expect(room.state().playback?.startedAt).toBeGreaterThanOrEqual(61_500);
  });
});

describe("perfil", () => {
  it("atualiza nome, espécie, cor e acessório e avisa toda a sala (música e live)", () => {
    for (const kind of ["music", "live"] as const) {
      const { room, join, act } = setup(kind);
      const a = join("Ana");
      join("Bia");
      const res = act(a, {
        type: "update-profile",
        profile: { name: "  Ana   Rock ", color: "#FF7A6B", species: "fox", accessory: "goggles" },
      });
      expect(rejected(res.out)).toBeUndefined();
      expect(room.member(a)).toMatchObject({
        name: "Ana Rock",
        color: "#ff7a6b",
        species: "fox",
        accessory: "goggles",
      });
      expect(res.out).toContainEqual({
        to: null,
        msg: { type: "member", member: expect.objectContaining({ id: a, name: "Ana Rock", color: "#ff7a6b", species: "fox", accessory: "goggles" }) },
      });
    }
  });

  it("rejeita nome inválido ou opções fora da lista permitida sem alterar o membro", () => {
    const { room, join, act } = setup();
    const a = join("Ana");
    const before = room.member(a);
    const bads = [
      { name: "", color: "#4ef0a0", species: "cat", accessory: "none" },
      { name: "x".repeat(25), color: "#4ef0a0", species: "cat", accessory: "none" },
      { name: "Ana", color: "#123456", species: "cat", accessory: "none" },
      { name: "Ana", color: "#4ef0a0", species: "dragon", accessory: "none" },
      { name: "Ana", color: "#4ef0a0", species: "cat", accessory: "crown" },
    ];
    bads.forEach((profile, i) => {
      const res = act(a, { type: "update-profile", profile: profile as never }, i * 20_000);
      expect(rejected(res.out)).toBe("invalid");
      expect(room.member(a)).toEqual(before);
    });
  });

  it("atualiza nome e rostinho nos pedidos esperando e no pedido que está tocando", () => {
    const { room, join, act } = setup();
    const a = join("Ana");
    act(a, { type: "request-track", track: local("click-60") });
    act(a, { type: "request-track", track: local("tones-45") });
    const res = act(a, {
      type: "update-profile",
      profile: { name: "Ana DJ", color: "#6bc7ff", species: "penguin", accessory: "beanie" },
    });
    expect(rejected(res.out)).toBeUndefined();
    expect(room.state().playback?.request).toMatchObject({
      by: a,
      byName: "Ana DJ",
      byAvatar: { color: "#6bc7ff", species: "penguin", accessory: "beanie" },
    });
    expect(room.state().requests[0]).toMatchObject({
      by: a,
      byName: "Ana DJ",
      byAvatar: { color: "#6bc7ff", species: "penguin", accessory: "beanie" },
    });
    expect(res.out.some((o) => o.msg.type === "room")).toBe(true);
  });

  it("limita a frequência de alterações de perfil por pessoa", () => {
    const { room, join, act } = setup();
    const a = join("Ana");
    const p1 = { name: "Um", color: "#4ef0a0", species: "cat", accessory: "none" } as const;
    const p2 = { name: "Dois", color: "#ffd36b", species: "fox", accessory: "cap" } as const;
    const p3 = { name: "Três", color: "#6bc7ff", species: "bunny", accessory: "goggles" } as const;
    const p4 = { name: "Quatro", color: "#ff7a6b", species: "bear", accessory: "beanie" } as const;
    expect(rejected(act(a, { type: "update-profile", profile: p1 }, 0).out)).toBeUndefined();
    expect(rejected(act(a, { type: "update-profile", profile: p2 }, 0).out)).toBeUndefined();
    expect(rejected(act(a, { type: "update-profile", profile: p3 }, 0).out)).toBeUndefined();
    for (const p of [p1, p2, p3]) expect(rejected(act(a, { type: "update-profile", profile: p }, 0).out)).toBeUndefined();
    expect(rejected(act(a, { type: "update-profile", profile: p4 }, 1_000).out)).toBe("rate-limited");
    expect(room.member(a)?.name).toBe("Três");
    expect(rejected(act(a, { type: "update-profile", profile: p4 }, 15_000).out)).toBeUndefined();
    expect(room.member(a)?.name).toBe("Quatro");
  });
});

describe("votação para pular", () => {
  it("meh nunca pula a faixa; votar para pular exige 15 s da faixa e 1 min na sala", () => {
    const { room, join, act } = setup();
    const a = join("Ana");
    const b = join("Bia");
    const c = join("Caio");
    const d = join("Duda");
    act(a, { type: "set-playlist", tracks: [local("click-60"), local("tones-45")] }, 100_000);
    act(a, { type: "join-djs" }, 100_000);

    for (const id of [a, b, c, d]) act(id, { type: "vote", vote: "meh" }, 120_000);
    expect(room.state().playback?.track.source).toBe("click-60");

    // Antes dos 15 s da faixa: rejeita
    expect(rejected(act(b, { type: "vote-skip" }, 100_000 + SKIP_VOTE_DELAY_MS - 1).out)).toBe("invalid");

    // Recém-chegado (< 1 min na sala) não vota mesmo após 15 s da faixa
    const r = room.join({ name: "Novato", color: "#4ef0a0", species: "cat", accessory: "none" }, 100_000);
    if (!r.ok) throw new Error(r.reason);
    const novato = r.memberId;
    expect(rejected(act(novato, { type: "vote-skip" }, 100_000 + SKIP_VOTE_DELAY_MS).out)).toBe("invalid");

    // Reconexão mantém joinedAt original
    const key = (room.welcome(b, 0) as Extract<ServerMessage, { type: "welcome" }>).you.resumeKey;
    room.disconnect(b, 105_000);
    room.join({ name: "Bia" }, 110_000, { memberId: b, key });
    expect(room.member(b)?.joinedAt).toBe(0);
    expect(rejected(act(b, { type: "vote-skip" }, 100_000 + SKIP_VOTE_DELAY_MS).out)).toBeUndefined();

    // Após 1 min na sala, o novato passa a poder votar
    expect(rejected(act(novato, { type: "vote-skip" }, 100_000 + SKIP_VOTE_JOIN_AGE_MS).out)).toBeUndefined();
  });

  it("liga/desliga voto, conta só ouvintes ativos e pula ao atingir 3 votos e metade", () => {
    const { room, join, act } = setup();
    const members = ["A", "B", "C", "D", "E", "F", "G"].map((n) => join(n));
    const [a, b, c, d, e, f, g] = members as [string, string, string, string, string, string, string];
    act(a, { type: "set-playlist", tracks: [local("click-60"), local("tones-45")] }, 60_000);
    act(a, { type: "join-djs" }, 60_000);

    // Liga e desliga
    expect(rejected(act(b, { type: "vote-skip" }, 80_000).out)).toBeUndefined();
    expect(room.state().skipVotes).toEqual([b]);
    expect(rejected(act(b, { type: "vote-skip" }, 80_000).out)).toBeUndefined();
    expect(room.state().skipVotes).toEqual([]);

    // 7 ouvintes ativos -> precisa de ceil(7 * 0.5) = 4 votos
    for (const id of [b, c, d]) expect(rejected(act(id, { type: "vote-skip" }, 80_000).out)).toBeUndefined();
    expect(room.state().playback?.track.source).toBe("click-60");
    expect(room.state().skipVotes).toEqual([b, c, d]);

    // F vai para cant-play (não vota): 6 ouvintes, meta 3, e os 3 votos que já existem bastam
    expect(rejected(act(f, { type: "status", status: "cant-play" }, 80_000).out)).toBeUndefined();
    expect(room.state().playback?.track.source).toBe("tones-45");
    expect(room.state().skipVotes).toEqual([]);
    expect(rejected(act(f, { type: "vote-skip" }, 100_000).out)).toBe("invalid");
    void e;
    void g;
    expect(room.state().skipVotes).toEqual([]);

    // Quem sai da sala ou muda de status perde o voto atual
    expect(rejected(act(b, { type: "vote-skip" }, 100_000).out)).toBeUndefined();
    expect(room.state().skipVotes).toEqual([b]);
    act(b, { type: "status", status: "away" }, 100_000);
    expect(room.state().skipVotes).toEqual([]);
  });

  it("reavalia a meta quando alguém desconecta ou é removido, sem esperar voto novo", () => {
    const { room, join, act } = setup();
    const owner = join("Dona", true);
    const [a, b, c, d, e, f, g] = ["A", "B", "C", "D", "E", "F", "G"].map((n) => join(n)) as [string, string, string, string, string, string, string];
    act(a, { type: "set-playlist", tracks: [local("click-60"), local("tones-45")] }, 60_000);
    act(a, { type: "join-djs" }, 60_000);
    // 8 ouvintes -> meta 4; 3 votos não bastam
    for (const id of [b, c, d]) act(id, { type: "vote-skip" }, 80_000);
    expect(room.state().playback?.track.source).toBe("click-60");
    // G cai: 7 ouvintes, meta ainda 4
    const out1 = room.disconnect(g, 80_000);
    expect(room.state().playback?.track.source).toBe("click-60");
    expect(out1.filter((o) => o.msg.type === "room")).toHaveLength(0);
    // A dona remove F: 6 ouvintes, meta 3 -> pula na hora, com um único estado da sala enviado
    const out2 = act(owner, { type: "kick", memberId: f }, 80_000).out;
    expect(room.state().playback?.track.source).toBe("tones-45");
    expect(room.state().skipVotes).toEqual([]);
    expect(out2.filter((o) => o.msg.type === "room")).toHaveLength(1);
    void e;
  });

  it("funciona também para pedidos da sala (ROOM_DJ)", () => {
    const { room, join, act } = setup();
    const a = join("Ana");
    const b = join("Bia");
    const c = join("Caio");
    act(a, { type: "request-track", track: local("click-60") }, 60_000);
    act(a, { type: "request-track", track: local("tones-45") }, 60_000);
    expect(room.state().playback?.djId).toBe(ROOM_DJ);
    for (const id of [a, b, c]) act(id, { type: "vote-skip" }, 80_000);
    expect(room.state().playback?.track.source).toBe("tones-45");
    expect(room.state().skipVotes).toEqual([]);
  });

  it("dono configura ou desliga a votação para pular; recusa em sala de live", () => {
    const { room, join, act } = setup();
    const owner = join("Dona", true);
    const a = join("Ana");
    const b = join("Bia");
    const c = join("Caio");
    act(a, { type: "set-playlist", tracks: [local("click-60"), local("tones-45")] }, 60_000);
    act(a, { type: "join-djs" }, 60_000);

    expect(rejected(act(a, { type: "set-skip-vote", enabled: false }, 80_000).out)).toBe("forbidden");
    expect(rejected(act(owner, { type: "set-skip-vote", enabled: true, ratio: 0.1 }, 80_000).out)).toBe("invalid");
    expect(rejected(act(owner, { type: "set-skip-vote", enabled: true, minVotes: 1 }, 80_000).out)).toBe("invalid");

    // 2 votos em 4 ouvintes ainda não pulam com padrão (minVotes 3)
    act(b, { type: "vote-skip" }, 80_000);
    act(c, { type: "vote-skip" }, 80_000);
    expect(room.state().playback?.track.source).toBe("click-60");

    // Dono reduz minVotes para 2 (com 40% de 4 = 2) -> pula imediatamente
    expect(rejected(act(owner, { type: "set-skip-vote", enabled: true, ratio: 0.4, minVotes: 2 }, 80_000).out)).toBeUndefined();
    expect(room.state().playback?.track.source).toBe("tones-45");

    // Dono desliga -> limpa votos e recusa vote-skip com unavailable
    act(b, { type: "vote-skip" }, 100_000);
    expect(room.state().skipVotes).toEqual([b]);
    act(owner, { type: "set-skip-vote", enabled: false }, 100_000);
    expect(room.state().skipVotes).toEqual([]);
    expect(rejected(act(c, { type: "vote-skip" }, 100_000).out)).toBe("unavailable");

    const live = setup("live");
    const lOwner = live.join("Dona", true);
    expect(rejected(live.act(lOwner, { type: "vote-skip" }).out)).toBe("wrong-room-kind");
    expect(rejected(live.act(lOwner, { type: "set-skip-vote", enabled: false }).out)).toBe("wrong-room-kind");
  });
});

describe("pausa da sala pelo dono", () => {
  it("apenas o dono pausa e retoma; congela a posição e recalcula o início", () => {
    const { room, join, act } = setup();
    const owner = join("Dona", true);
    const mod = join("Mod");
    const dj = join("DJ");
    act(owner, { type: "set-role", memberId: mod, role: "mod" });
    expect(rejected(act(owner, { type: "pause-room", paused: true }).out)).toBe("invalid"); // nada tocando

    act(dj, { type: "set-playlist", tracks: [local("click-60"), local("tones-45")] }, 0);
    act(dj, { type: "join-djs" }, 0);

    expect(rejected(act(dj, { type: "pause-room", paused: true }, 10_000).out)).toBe("forbidden");
    expect(rejected(act(mod, { type: "pause-room", paused: true }, 10_000).out)).toBe("forbidden");
    expect(rejected(act(owner, { type: "pause-room", paused: false }, 10_000).out)).toBe("invalid");

    expect(rejected(act(owner, { type: "pause-room", paused: true }, 20_000).out)).toBeUndefined();
    expect(rejected(act(owner, { type: "pause-room", paused: true }, 21_000).out)).toBe("invalid");
    expect(room.state().playback?.paused).toEqual({ at: 20_000, position: 20_000, until: 20_000 + MAX_PAUSE_MS, by: owner });
    expect(expectedPosition(room.state().playback!, 100_000)).toBe(20_000);

    // Faixa não avança enquanto pausada
    expect(room.tick(100_000)).toEqual([]);
    expect(room.state().playback?.track.source).toBe("click-60");

    // Retoma em 80_000: restam 40_000 ms (startedAt = 60_000)
    expect(rejected(act(owner, { type: "pause-room", paused: false }, 80_000).out)).toBeUndefined();
    expect(room.state().playback?.paused).toBeUndefined();
    expect(room.state().playback?.startedAt).toBe(60_000);
    expect(expectedPosition(room.state().playback!, 80_000)).toBe(20_000);

    expect(room.tick(119_999)).toEqual([]);
    room.tick(120_000);
    expect(room.state().playback?.track.source).toBe("tones-45");

    const live = setup("live");
    const lOwner = live.join("Dona", true);
    expect(rejected(live.act(lOwner, { type: "pause-room", paused: true }).out)).toBe("wrong-room-kind");
  });

  it("retoma sozinha após 5 minutos ou se o dono sair em definitivo", () => {
    const { room, join, act } = setup();
    const owner = join("Dona", true);
    const dj = join("DJ");
    act(dj, { type: "set-playlist", tracks: [local("click-60")] }, 0);
    act(dj, { type: "join-djs" }, 0);

    act(owner, { type: "pause-room", paused: true }, 20_000);
    const until = 20_000 + MAX_PAUSE_MS;
    const autoResumed = room.tick(until);
    expect(autoResumed.some((o) => o.msg.type === "room")).toBe(true);
    expect(room.state().playback?.paused).toBeUndefined();
    expect(room.state().playback?.startedAt).toBe(until - 20_000);

    // Pausa novamente e dono cai sem voltar
    const pause2At = until + 5_000;
    act(owner, { type: "pause-room", paused: true }, pause2At);
    room.disconnect(owner, pause2At + 1_000);
    const out = room.tick(pause2At + 1_000 + RECONNECT_GRACE);
    expect(out.some((o) => o.msg.type === "room")).toBe(true);
    expect(room.state().playback?.paused).toBeUndefined();
  });
});
