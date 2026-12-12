import { RoomConnection, randomColor } from "../shared/client/connection.ts";
import { Recorder, percentile } from "../shared/client/recorder.ts";
import { expectedPosition, type PlaybackState } from "../shared/room.ts";
import { decideCorrection } from "../shared/sync.ts";
import type { Member } from "../shared/protocol.ts";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const audio = $<HTMLAudioElement>("audio");
const recorder = new Recorder();
const params = new URLSearchParams(location.search);
$("net").textContent = `Rede simulada: atraso ${params.get("delay") ?? 0} ms, jitter ${params.get("jitter") ?? 0} ms`;

const name = params.get("name") ?? `ouvinte-${Math.floor(Math.random() * 1000)}`;
const room = new RoomConnection({ name, color: randomColor() }, {
  onState: renderState,
  onMembers: renderMembers,
  onConnection: (ok) => recorder.mark(room.serverNow(), ok ? "connected" : "disconnected"),
});

function fmt(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function renderState(s: PlaybackState): void {
  $("now").textContent = s.current ? s.current.title + (s.paused ? " (pausado)" : "") : "Nada tocando";
  const q = $("queue");
  q.replaceChildren(
    ...s.queue.map((t) => {
      const li = document.createElement("li");
      const who = room.members.get(t.addedBy)?.name ?? t.addedBy;
      li.textContent = `${t.title} · por ${who}`;
      return li;
    }),
  );
  const sel = $<HTMLSelectElement>("track");
  if (sel.options.length === 0) {
    for (const t of room.catalog) sel.add(new Option(t.title, t.id));
  }
}

function renderMembers(ms: Map<string, Member>): void {
  const labels: Record<Member["status"], string> = { listening: "ouvindo", away: "caiu, voltando…", "cant-play": "não consegue tocar" };
  $("members").replaceChildren(
    ...[...ms.values()].map((m) => {
      const li = document.createElement("li");
      const dot = document.createElement("span");
      dot.className = "dot";
      dot.style.background = m.color;
      li.append(dot, `${m.name}${m.id === room.memberId ? " (você)" : ""} · ${labels[m.status]}`);
      return li;
    }),
  );
}

// Laço de sincronização: compara a posição real com a esperada e corrige.
let loadedTrack: string | null = null;
function tick(): void {
  const s = room.state;
  const now = room.serverNow();
  const cur = s.current;
  if (!cur || cur.provider !== "local") {
    if (!audio.paused) audio.pause();
    $("pos").textContent = "";
    return;
  }
  if (loadedTrack !== cur.id + s.startedAt) {
    if (audio.getAttribute("src") !== cur.source) audio.src = cur.source;
    loadedTrack = cur.id + s.startedAt;
  }
  const expected = Math.min(expectedPosition(s, now), cur.duration);
  $("pos").textContent = `${fmt(expected)} / ${fmt(cur.duration)}`;
  if (s.paused) {
    if (!audio.paused) audio.pause();
    if (Math.abs(audio.currentTime * 1000 - expected) > 50) audio.currentTime = expected / 1000;
    return;
  }
  if (audio.paused) {
    audio.currentTime = expected / 1000;
    void audio.play().catch(() => recorder.mark(now, "play-blocked"));
    return;
  }
  if (audio.readyState < 3 || audio.seeking) return;
  const actual = audio.currentTime * 1000;
  const c = decideCorrection(actual, expected);
  if (c.kind === "seek") audio.currentTime = c.to / 1000;
  audio.playbackRate = c.rate;
  recorder.add({ serverNow: now, trackId: cur.id, expected, actual, drift: actual - expected, action: c.kind, rate: c.rate });
  renderDrift(actual - expected);
}

let lastStats = 0;
function renderDrift(drift: number): void {
  const el = $("drift");
  el.textContent = `${drift >= 0 ? "+" : ""}${drift.toFixed(0)} ms`;
  el.className = "big " + (Math.abs(drift) <= 50 ? "ok" : "bad");
  if (performance.now() - lastStats < 1000) return;
  lastStats = performance.now();
  const recent = recorder.samples.slice(-300).map((x) => Math.abs(x.drift));
  $("stats").textContent = `Últimas ${recent.length} amostras: p50 ${percentile(recent, 50).toFixed(0)} ms · p95 ${percentile(recent, 95).toFixed(0)} ms`;
}

$("enter").onclick = () => {
  // O toque do usuário destrava o áudio; tocamos e pausamos um instante para "aquecer".
  audio.muted = true;
  void audio.play().catch(() => undefined).finally(() => {
    audio.pause();
    audio.muted = false;
  });
  $("gate").hidden = true;
  $("room").hidden = false;
  $("metrics").hidden = false;
  room.connect();
  setInterval(tick, 200);
};
$("play").onclick = () => room.send({ type: "play" });
$("pause").onclick = () => room.send({ type: "pause" });
$("skip").onclick = () => room.send({ type: "skip" });
$("back").onclick = () => room.send({ type: "seek", position: expectedPosition(room.state, room.serverNow()) - 10_000 });
$("fwd").onclick = () => room.send({ type: "seek", position: expectedPosition(room.state, room.serverNow()) + 10_000 });
$("add").onclick = () => {
  const t = room.catalog.find((x) => x.id === $<HTMLSelectElement>("track").value);
  if (t) room.send({ type: "enqueue", track: { ...t } });
};
$("drop").onclick = () => {
  recorder.mark(room.serverNow(), "drop-start");
  room.simulateDrop(10_000);
};
$("csv").onclick = () => recorder.download(`vhub-sync-${name}.csv`);

// Para os scripts de medição.
(window as unknown as { __room: RoomConnection }).__room = room;
